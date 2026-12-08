import { Injectable, Logger } from '@nestjs/common';

import { AppConfigService } from '../../config/app-config.service';

type ReviewableVehicle = {
  lotNumber: string;
  year?: number | null;
  make?: string | null;
  model?: string | null;
  vin?: string | null;
  location?: string | null;
  titleCode?: string | null;
  damage?: string | null;
  odometer?: string | null;
  estimatedValue?: number | null;
  auctionDate?: Date | string | null;
  description?: string | null;
  imageUrls?: string[] | null;
  purchase?: {
    finalPrice?: NumericInput;
    fees?: NumericInput;
    totalCost?: NumericInput;
  } | null;
};

type ReviewSignal = {
  severity: 'info' | 'warning' | 'high';
  title: string;
  detail: string;
  sourceFields: string[];
};

type LotReview = {
  generatedAt: string;
  mode: 'deterministic-advisory' | 'nvidia-chat-advisory';
  providerStatus: 'not-configured' | 'available' | 'fallback';
  disclaimer: string;
  vehicle: { lotNumber: string; name: string | null };
  confidence: number;
  suggestedBidCeiling: number | null;
  estimatedValue: number | null;
  acquisitionDelta: number | null;
  signals: ReviewSignal[];
  sourceFields: string[];
  narrative?: { summary: string; cautions: string[]; nextSteps: string[] };
};

type NvidiaLotNarrative = {
  summary?: unknown;
  cautions?: unknown;
  nextSteps?: unknown;
};

type ScrapeAuditIssue = {
  severity: 'info' | 'warning' | 'high';
  code: string;
  detail: string;
  sourceFields: string[];
};

type ReadinessCheck = {
  status: 'complete' | 'review' | 'required';
  title: string;
  detail: string;
  sourceFields: string[];
};

const HIGH_RISK_DAMAGE = /flood|water|fire|burn|biohazard|rollover|frame|structural/i;
const WARNING_DAMAGE = /airbag|collision|all over|side|rear|front|mechanical/i;
const SALVAGE_TITLE = /salvage|rebuilt|junk|parts|certificate/i;
const EXTRACTION_ERROR_TEXT =
  /access denied|captcha|sign in|login required|temporarily unavailable|internal server error/i;
const HTML_ARTIFACT = /<\/?[a-z][^>]*>/i;
const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/i;

// Accepts number-like values (including Prisma.Decimal) and normalizes them.
type NumericInput = number | string | { toString(): string } | null;

const asAmount = (value?: NumericInput) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

@Injectable()
export class AiInsightsService {
  private readonly logger = new Logger(AiInsightsService.name);

  constructor(private readonly configService: AppConfigService) {}

  async reviewLot(vehicle: ReviewableVehicle): Promise<LotReview> {
    const deterministicReview = AiInsightsService.createDeterministicReview(vehicle);
    const apiKey = this.configService.aiNvidiaApiKey;

    if (!apiKey) {
      return deterministicReview;
    }

    try {
      const narrative = await this.requestNvidiaNarrative(vehicle, deterministicReview);

      return {
        ...deterministicReview,
        mode: 'nvidia-chat-advisory',
        providerStatus: 'available',
        narrative,
      };
    } catch (error) {
      this.logger.warn(
        `NVIDIA lot review unavailable; returning deterministic review: ${error instanceof Error ? error.message : String(error)}`,
      );

      return { ...deterministicReview, providerStatus: 'fallback' };
    }
  }

  reviewSearchResult(vehicle: ReviewableVehicle): LotReview {
    return AiInsightsService.createDeterministicReview(vehicle);
  }

  auditScrape(vehicle: ReviewableVehicle) {
    const issues: ScrapeAuditIssue[] = [];
    const missingFields = [
      !vehicle.year ? 'year' : null,
      !vehicle.make ? 'make' : null,
      !vehicle.model ? 'model' : null,
      !vehicle.vin ? 'vin' : null,
      !vehicle.titleCode ? 'titleCode' : null,
      !vehicle.damage ? 'damage' : null,
      !vehicle.odometer ? 'odometer' : null,
      !(vehicle.imageUrls?.length ?? 0) ? 'imageUrls' : null,
    ].filter((field): field is string => Boolean(field));

    if (!/^\d{6,}$/.test(vehicle.lotNumber)) {
      issues.push({
        severity: 'high',
        code: 'invalid_lot_number',
        detail: 'The stored lot number does not match the expected Copart-style numeric format.',
        sourceFields: ['lotNumber'],
      });
    }

    if (vehicle.vin && !VIN_PATTERN.test(vehicle.vin.replace(/\s/g, ''))) {
      issues.push({
        severity: 'warning',
        code: 'invalid_vin_format',
        detail:
          'The stored VIN is not a standard 17-character VIN. Confirm it against the auction source.',
        sourceFields: ['vin'],
      });
    }

    if (vehicle.year && (vehicle.year < 1886 || vehicle.year > new Date().getFullYear() + 2)) {
      issues.push({
        severity: 'high',
        code: 'implausible_year',
        detail: 'The extracted vehicle year is outside a plausible production range.',
        sourceFields: ['year'],
      });
    }

    if (vehicle.estimatedValue != null && vehicle.estimatedValue <= 0) {
      issues.push({
        severity: 'warning',
        code: 'invalid_estimated_value',
        detail:
          'The estimated value is zero or negative, which usually indicates a missing or failed extraction.',
        sourceFields: ['estimatedValue'],
      });
    }

    const textFields = [
      ['damage', vehicle.damage],
      ['titleCode', vehicle.titleCode],
      ['description', vehicle.description],
    ] as const;
    for (const [field, value] of textFields) {
      if (!value) continue;

      if (HTML_ARTIFACT.test(value)) {
        issues.push({
          severity: 'warning',
          code: 'html_artifact',
          detail: `The ${field} field contains HTML-like markup and may need normalization.`,
          sourceFields: [field],
        });
      }

      if (EXTRACTION_ERROR_TEXT.test(value)) {
        issues.push({
          severity: 'high',
          code: 'upstream_error_text',
          detail: `The ${field} field resembles an upstream access or error page rather than lot data.`,
          sourceFields: [field],
        });
      }
    }

    const imageUrls = vehicle.imageUrls ?? [];
    if (imageUrls.length > 1 && new Set(imageUrls).size !== imageUrls.length) {
      issues.push({
        severity: 'info',
        code: 'duplicate_images',
        detail:
          'The scrape stored duplicate image URLs. This does not block review but can be normalized.',
        sourceFields: ['imageUrls'],
      });
    }

    if (missingFields.length > 0) {
      issues.push({
        severity: missingFields.length >= 4 ? 'high' : 'warning',
        code: 'incomplete_snapshot',
        detail: `The stored lot snapshot is missing ${missingFields.join(', ')}.`,
        sourceFields: missingFields,
      });
    }

    const score = Math.max(
      0,
      100 -
        missingFields.length * 9 -
        issues.filter((issue) => issue.severity === 'warning').length * 10 -
        issues.filter((issue) => issue.severity === 'high').length * 25,
    );
    const status = score >= 85 ? 'healthy' : score >= 55 ? 'needs-review' : 'unreliable';
    const recommendedAction = issues.some((issue) => issue.code === 'upstream_error_text')
      ? 'refresh-lot'
      : status === 'unreliable'
        ? 'manual-review'
        : status === 'needs-review'
          ? 'verify-fields'
          : 'none';

    return {
      generatedAt: new Date().toISOString(),
      mode: 'deterministic-scrape-audit' as const,
      score,
      status,
      recommendedAction,
      missingFields,
      issues,
      disclaimer:
        'This audit evaluates the stored scrape for consistency and completeness. It does not replace a live auction-source check.',
    };
  }

  createPreBidChecklist(vehicle: ReviewableVehicle) {
    const checks: ReadinessCheck[] = [];
    const hasPhotos = (vehicle.imageUrls?.length ?? 0) > 0;
    const titleCode = vehicle.titleCode?.trim();
    const damage = vehicle.damage?.trim();
    const estimate = asAmount(vehicle.estimatedValue);

    checks.push(
      vehicle.vin
        ? {
            status: 'complete',
            title: 'VIN recorded',
            detail: 'Match the VIN against the live auction page before placing a bid.',
            sourceFields: ['vin'],
          }
        : {
            status: 'required',
            title: 'Confirm VIN',
            detail: 'A VIN is required for identity, history, and parts compatibility checks.',
            sourceFields: ['vin'],
          },
      titleCode
        ? {
            status: SALVAGE_TITLE.test(titleCode) ? 'review' : 'complete',
            title: SALVAGE_TITLE.test(titleCode)
              ? 'Review title restrictions'
              : 'Title status recorded',
            detail: SALVAGE_TITLE.test(titleCode)
              ? `The title code "${titleCode}" may affect registration, resale, or export.`
              : 'Confirm the title code matches the auction announcement.',
            sourceFields: ['titleCode'],
          }
        : {
            status: 'required',
            title: 'Confirm title status',
            detail: 'Title status can materially change the total cost and resale path.',
            sourceFields: ['titleCode'],
          },
      damage
        ? {
            status: HIGH_RISK_DAMAGE.test(damage) ? 'review' : 'complete',
            title: HIGH_RISK_DAMAGE.test(damage)
              ? 'Review major damage'
              : 'Damage information recorded',
            detail: HIGH_RISK_DAMAGE.test(damage)
              ? 'Obtain a repair assessment before treating any ceiling as actionable.'
              : 'Compare the recorded damage with current lot photos.',
            sourceFields: ['damage', 'imageUrls'],
          }
        : {
            status: 'required',
            title: 'Confirm damage scope',
            detail: 'Damage information is missing from the stored lot snapshot.',
            sourceFields: ['damage', 'imageUrls'],
          },
      hasPhotos
        ? {
            status: 'complete',
            title: 'Lot photos available',
            detail: 'Inspect the current photo set for damage not represented in the text fields.',
            sourceFields: ['imageUrls'],
          }
        : {
            status: 'required',
            title: 'Inspect lot photos',
            detail:
              'No lot photos are stored, so visual condition cannot be independently reviewed.',
            sourceFields: ['imageUrls'],
          },
      estimate != null && estimate > 0
        ? {
            status: 'complete',
            title: 'Estimated value available',
            detail:
              'Use the estimate as a reference only after verifying condition and total costs.',
            sourceFields: ['estimatedValue'],
          }
        : {
            status: 'required',
            title: 'Set a value reference',
            detail: 'An estimated value is needed to evaluate a conservative ceiling.',
            sourceFields: ['estimatedValue'],
          },
    );

    const requiredCount = checks.filter((check) => check.status === 'required').length;
    const reviewCount = checks.filter((check) => check.status === 'review').length;

    return {
      generatedAt: new Date().toISOString(),
      mode: 'deterministic-pre-bid-checklist' as const,
      status: requiredCount > 0 ? 'not-ready' : reviewCount > 0 ? 'review-needed' : 'ready',
      summary:
        requiredCount > 0
          ? `${requiredCount} required verification ${requiredCount === 1 ? 'item remains' : 'items remain'} before bidding.`
          : reviewCount > 0
            ? `${reviewCount} risk ${reviewCount === 1 ? 'item needs' : 'items need'} human review before bidding.`
            : 'The stored lot information is ready for a final live-source verification.',
      checks,
      disclaimer:
        'This checklist is advisory. A person must verify the live auction page and explicitly authorize every bid.',
    };
  }

  static createDeterministicReview(vehicle: ReviewableVehicle): LotReview {
    const signals: ReviewSignal[] = [];
    const sourceFields = new Set<string>();
    const includeSource = (...fields: string[]) =>
      fields.forEach((field) => sourceFields.add(field));

    const damage = vehicle.damage?.trim();
    const titleCode = vehicle.titleCode?.trim();
    const hasPhotos = (vehicle.imageUrls?.length ?? 0) > 0;

    if (!vehicle.vin) {
      signals.push({
        severity: 'warning',
        title: 'VIN is missing',
        detail: 'Verify the VIN against the auction source before committing to a purchase.',
        sourceFields: ['vin'],
      });
      includeSource('vin');
    }

    if (!titleCode) {
      signals.push({
        severity: 'warning',
        title: 'Title status is not recorded',
        detail: 'Title type can materially affect registration, resale, and export costs.',
        sourceFields: ['titleCode'],
      });
      includeSource('titleCode');
    } else if (SALVAGE_TITLE.test(titleCode)) {
      signals.push({
        severity: 'high',
        title: 'Title needs specialist review',
        detail: `The recorded title code "${titleCode}" may restrict resale, registration, or export options.`,
        sourceFields: ['titleCode'],
      });
      includeSource('titleCode');
    }

    if (!damage) {
      signals.push({
        severity: 'warning',
        title: 'Damage information is missing',
        detail:
          'No damage field is available. Review photos and auction announcements before setting a bid ceiling.',
        sourceFields: ['damage', 'imageUrls'],
      });
      includeSource('damage', 'imageUrls');
    } else if (HIGH_RISK_DAMAGE.test(damage)) {
      signals.push({
        severity: 'high',
        title: 'High-risk damage indicator',
        detail: `The damage description includes "${damage}". Obtain a repair estimate before bidding.`,
        sourceFields: ['damage'],
      });
      includeSource('damage');
    } else if (WARNING_DAMAGE.test(damage)) {
      signals.push({
        severity: 'warning',
        title: 'Repair scope needs review',
        detail: `The recorded damage is "${damage}". Treat the suggested ceiling as provisional until repair costs are verified.`,
        sourceFields: ['damage'],
      });
      includeSource('damage');
    }

    if (!hasPhotos) {
      signals.push({
        severity: 'warning',
        title: 'No lot photos saved',
        detail: 'Visual condition cannot be assessed from the stored record.',
        sourceFields: ['imageUrls'],
      });
      includeSource('imageUrls');
    }

    if (!vehicle.odometer) {
      signals.push({
        severity: 'info',
        title: 'Odometer is not recorded',
        detail: 'Mileage is absent from the stored lot snapshot.',
        sourceFields: ['odometer'],
      });
      includeSource('odometer');
    }

    const estimate = asAmount(vehicle.estimatedValue);
    const damageDiscount = signals.some((signal) => signal.severity === 'high')
      ? 0.45
      : signals.some((signal) => signal.severity === 'warning')
        ? 0.32
        : 0.22;
    const suggestedBidCeiling =
      estimate == null
        ? null
        : Math.max(0, Math.round((estimate * (1 - damageDiscount)) / 25) * 25);
    const purchaseTotal = asAmount(vehicle.purchase?.totalCost);
    const acquisitionDelta =
      estimate != null && purchaseTotal != null ? estimate - purchaseTotal : null;
    const confidence = Math.max(
      20,
      Math.min(
        95,
        95 -
          signals.filter((signal) => signal.severity === 'warning').length * 12 -
          signals.filter((signal) => signal.severity === 'high').length * 20,
      ),
    );

    includeSource('estimatedValue', 'purchase.totalCost', 'auctionDate', 'location', 'description');

    return {
      generatedAt: new Date().toISOString(),
      mode: 'deterministic-advisory' as const,
      providerStatus: 'not-configured' as const,
      disclaimer:
        'This is a data-derived advisory review, not an appraisal or authorization to bid. Verify the auction source, inspection, repair costs, fees, and account policy before acting.',
      vehicle: {
        lotNumber: vehicle.lotNumber,
        name: [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || null,
      },
      confidence,
      suggestedBidCeiling,
      estimatedValue: estimate,
      acquisitionDelta,
      signals,
      sourceFields: Array.from(sourceFields),
    };
  }

  private async requestNvidiaNarrative(
    vehicle: ReviewableVehicle,
    review: LotReview,
  ): Promise<NonNullable<LotReview['narrative']>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    const prompt = {
      vehicle: {
        lotNumber: vehicle.lotNumber,
        year: vehicle.year ?? null,
        make: vehicle.make ?? null,
        model: vehicle.model ?? null,
        location: vehicle.location ?? null,
        titleCode: vehicle.titleCode ?? null,
        damage: vehicle.damage ?? null,
        odometer: vehicle.odometer ?? null,
        estimatedValue: vehicle.estimatedValue ?? null,
        auctionDate: vehicle.auctionDate ?? null,
        description: vehicle.description?.slice(0, 2_000) ?? null,
        photoCount: vehicle.imageUrls?.length ?? 0,
      },
      deterministicReview: {
        confidence: review.confidence,
        suggestedBidCeiling: review.suggestedBidCeiling,
        signals: review.signals.map(({ severity, title, detail }) => ({ severity, title, detail })),
      },
    };

    try {
      const response = await fetch(`${this.configService.aiNvidiaBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.configService.aiNvidiaApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.configService.aiNvidiaModel,
          temperature: 0.1,
          max_tokens: 700,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'You are an auction-lot research assistant. Use only the provided data. Do not invent facts, values, title status, damage, or bid authorization. Return strict JSON with summary (string), cautions (array of up to 4 strings), and nextSteps (array of up to 4 strings). Do not recommend placing a bid.',
            },
            { role: 'user', content: JSON.stringify(prompt) },
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`NVIDIA returned HTTP ${response.status}`);
      }

      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = payload.choices?.[0]?.message?.content;

      if (!content) {
        throw new Error('NVIDIA response did not contain a completion');
      }

      return this.parseNarrative(content);
    } finally {
      clearTimeout(timeout);
    }
  }

  private parseNarrative(value: string): NonNullable<LotReview['narrative']> {
    const parsed = JSON.parse(value) as NvidiaLotNarrative;
    const toStringList = (input: unknown) =>
      Array.isArray(input)
        ? input
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean)
            .slice(0, 4)
        : [];
    const summary = typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 1_500) : '';

    if (!summary) {
      throw new Error('NVIDIA response did not contain a valid summary');
    }

    return {
      summary,
      cautions: toStringList(parsed.cautions),
      nextSteps: toStringList(parsed.nextSteps),
    };
  }
}
