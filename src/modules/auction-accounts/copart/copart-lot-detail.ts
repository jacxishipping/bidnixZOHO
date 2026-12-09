import type { Page } from 'puppeteer';

export type CopartLotDetail = {
  lotNumber: string;
  sourceUrl: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  vin: string | null;
  location: string | null;
  titleCode: string | null;
  damage: string | null;
  odometer: string | null;
  estimatedValue: number | null;
  auctionDate: string | null;
  description: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  sellerName: string | null;
  saleTitle: string | null;
  sellerHighlights: string[];
  specifications?: Record<string, string>;
};

export async function extractCopartLotDetail(
  page: Page,
  _lotNumber: string,
): Promise<CopartLotDetail> {
  // Puppeteer calls this without arguments, so the lot number is only a typed fallback here.
  return page.evaluate(async (currentLotNumber?: string) => {
    const normalize = (value: unknown) =>
      String(value ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    const parseCurrencyValue = (value: string | null) => {
      if (!value) {
        return null;
      }

      const match = value.replace(/,/g, '').match(/\$?\s*([0-9]+(?:\.[0-9]+)?)/);

      return match ? Number(match[1]) : null;
    };
    const parseSaleDate = (value: string | null) => {
      if (!value) {
        return null;
      }

      const normalizedValue = value.replace(/\b([A-Za-z]{3})\./g, '$1');
      const parsed = Date.parse(normalizedValue);

      return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
    };
    const isLikelyPhotoUrl = (value: string) => {
      const normalizedValue = value.toLowerCase();

      if (!normalizedValue || normalizedValue.endsWith('.svg')) {
        return false;
      }

      if (normalizedValue.includes('/images/lot-details/')) {
        return false;
      }

      if (normalizedValue.includes('copart-logo') || normalizedValue.includes('cookielaw')) {
        return false;
      }

      if (/_v(?:thb|ful|hrs|big)(?=\.[a-z]+(?:\?|$))/i.test(normalizedValue)) {
        return false;
      }

      return (
        normalizedValue.includes('copart') &&
        (normalizedValue.includes('/lotimages/') ||
          normalizedValue.includes('/lpp/') ||
          normalizedValue.includes('-lpp/') ||
          normalizedValue.includes('pdoc')) &&
        /\.(jpg|jpeg|png|webp)(\?|$)/i.test(normalizedValue)
      );
    };

    const isMeaningfulHighlight = (value: string) => {
      const normalizedValue = value.toLowerCase();

      if (!value || value.length < 3 || value.length > 80) {
        return false;
      }

      if (
        normalizedValue.includes('{{') ||
        normalizedValue.includes('app.label') ||
        normalizedValue.includes('locale.messages')
      ) {
        return false;
      }

      return !['help center', 'watchlist', 'remove'].includes(normalizedValue);
    };

    const toAbsoluteUrl = (value: string | null) => {
      if (!value) {
        return null;
      }

      try {
        return new URL(value, location.href).toString();
      } catch {
        return value;
      }
    };

    const bodyLines = Array.from(
      new Set(
        document.body.innerText
          .split('\n')
          .map((line) => normalize(line))
          .filter(Boolean),
      ),
    );
    const metadataLabels = [
      'VIN',
      'Lot number',
      'Lane/Item',
      'Sale name',
      'Location',
      'Title code',
      'Odometer',
      'Primary damage',
      'Secondary damage',
      'Cylinders',
      'Color',
      'Has key',
      'Engine type',
      'Transmission',
      'Vehicle type',
      'Drivetrain',
      'Fuel',
      'Sale date',
      'Est. Retail value',
      'Actual cash value',
      'Highlights',
      'Notes',
    ];
    const isMetadataLabel = (value: string) => {
      const normalizedValue = value.toLowerCase();

      return metadataLabels.some((label) => {
        const normalizedLabel = label.toLowerCase();
        return normalizedValue === normalizedLabel || normalizedValue === `${normalizedLabel}:`;
      });
    };
    const extractLabelValue = (
      labels: string[],
      options?: { includeContinuations?: boolean; maxContinuations?: number },
    ) => {
      const includeContinuations = options?.includeContinuations ?? true;
      const maxContinuations = options?.maxContinuations ?? 2;

      for (let index = 0; index < bodyLines.length; index += 1) {
        const line = bodyLines[index];
        const matchingLabel = labels.find((label) => {
          const normalizedLabel = label.toLowerCase();
          const normalizedLine = line.toLowerCase();

          return (
            normalizedLine === normalizedLabel ||
            normalizedLine === `${normalizedLabel}:` ||
            normalizedLine.startsWith(`${normalizedLabel}:`)
          );
        });

        if (!matchingLabel) {
          continue;
        }

        const values: string[] = [];
        const inlineValue = normalize(line.slice(matchingLabel.length + 1));

        if (inlineValue) {
          values.push(inlineValue);
        }

        if (includeContinuations) {
          for (
            let nextIndex = index + 1;
            nextIndex < bodyLines.length &&
            values.length < maxContinuations + (inlineValue ? 1 : 0);
            nextIndex += 1
          ) {
            const nextLine = bodyLines[nextIndex];

            if (!nextLine || isMetadataLabel(nextLine)) {
              break;
            }

            values.push(nextLine);
          }
        }

        return values.length > 0 ? values.join(' ') : null;
      }

      return null;
    };

    const collectStructuredImages = async () => {
      try {
        const angularRef = (window as any).angular;
        if (!angularRef?.element) {
          return [] as Array<{
            imageTypeCode: string | null;
            fullUrl: string | null;
            highResUrl: string | null;
            image360Url: string | null;
          }>;
        }

        const candidates = [
          document.body,
          document.documentElement,
          document.querySelector('[ng-app]'),
          document.querySelector('[data-ng-app]'),
        ].filter(Boolean);

        let startupRestService: any = null;

        for (const candidate of candidates) {
          const injector = angularRef.element(candidate).injector?.();
          if (injector?.get) {
            try {
              startupRestService = injector.get('startupRestService');
            } catch {
              startupRestService = null;
            }
          }

          if (startupRestService?.getLotImages) {
            break;
          }
        }

        if (!startupRestService?.getLotImages) {
          return [] as Array<{
            imageTypeCode: string | null;
            fullUrl: string | null;
            highResUrl: string | null;
            image360Url: string | null;
          }>;
        }

        const payload = await new Promise<any>((resolve) => {
          let settled = false;
          const finish = (value: any) => {
            if (settled) {
              return;
            }

            settled = true;
            resolve(value);
          };

          window.setTimeout(() => finish(null), 8000);

          try {
            startupRestService.getLotImages(currentLotNumber!, (response: any) => finish(response));
          } catch {
            finish(null);
          }
        });

        const content =
          payload?.data?.imagesList?.content ?? payload?.data?.data?.imagesList?.content;

        if (!Array.isArray(content)) {
          return [] as Array<{
            imageTypeCode: string | null;
            fullUrl: string | null;
            highResUrl: string | null;
            image360Url: string | null;
          }>;
        }

        return content.map((entry) => ({
          imageTypeCode: normalize(entry?.imageTypeCode) || null,
          fullUrl: toAbsoluteUrl(normalize(entry?.fullUrl)) ?? null,
          highResUrl: toAbsoluteUrl(normalize(entry?.highResUrl)) ?? null,
          image360Url: toAbsoluteUrl(normalize(entry?.image360Url)) ?? null,
        }));
      } catch {
        return [] as Array<{
          imageTypeCode: string | null;
          fullUrl: string | null;
          highResUrl: string | null;
          image360Url: string | null;
        }>;
      }
    };

    const structuredImagesList = await collectStructuredImages();
    const structuredPrimaryImage =
      structuredImagesList.find((entry) => entry.imageTypeCode === 'IMG' && entry.fullUrl)
        ?.fullUrl ??
      structuredImagesList.find((entry) => entry.imageTypeCode === 'IMG' && entry.highResUrl)
        ?.highResUrl ??
      structuredImagesList.find((entry) => entry.fullUrl)?.fullUrl ??
      structuredImagesList.find((entry) => entry.highResUrl)?.highResUrl ??
      structuredImagesList.find((entry) => entry.image360Url)?.image360Url ??
      null;
    const structuredImageUrls = structuredImagesList
      .map((entry) => entry.fullUrl ?? entry.highResUrl ?? entry.image360Url)
      .filter((value): value is string => Boolean(value));

    const candidateImages = Array.from(document.querySelectorAll('img'))
      .flatMap((image) => {
        const src = image.getAttribute('src');
        const dataSrc = image.getAttribute('data-src');
        const dataLazy = image.getAttribute('data-lazy');
        const dataZoom = image.getAttribute('data-zoom-image');
        const srcSet = image.getAttribute('srcset');
        const srcSetEntries = srcSet
          ? srcSet
              .split(',')
              .map((entry) => entry.trim().split(' ')[0])
              .filter(Boolean)
          : [];

        return [src, dataSrc, dataLazy, dataZoom, ...srcSetEntries]
          .map((value) => normalize(value))
          .filter(Boolean)
          .map((value) => toAbsoluteUrl(value));
      })
      .filter((value): value is string => Boolean(value))
      .filter((value) => isLikelyPhotoUrl(value));

    const extractUrlMatches = (value: string) => {
      const decoded = value.replace(/\\u002F/g, '/').replace(/\\\//g, '/');
      const matches = decoded.match(
        /https?:\/\/[^"'\s]+?(?:lotimages|\/lpp\/)[^"'\s]+?\.(?:jpg|jpeg|png|webp)(?:\?[^"'\s]*)?/gi,
      );

      return matches ?? [];
    };

    const scriptImages = Array.from(document.scripts)
      .flatMap((script) => extractUrlMatches(script.textContent ?? ''))
      .map((value) => normalize(value))
      .filter(Boolean)
      .map((value) => toAbsoluteUrl(value))
      .filter((value): value is string => Boolean(value))
      .filter((value) => isLikelyPhotoUrl(value));

    const metaImages = [
      document.querySelector('meta[property="og:image"]')?.getAttribute('content'),
      document.querySelector('meta[name="twitter:image"]')?.getAttribute('content'),
    ]
      .map((value) => normalize(value))
      .filter(Boolean)
      .map((value) => toAbsoluteUrl(value))
      .filter((value): value is string => Boolean(value))
      .filter((value) => isLikelyPhotoUrl(value));

    const backgroundImages = Array.from(document.querySelectorAll('[style*="background-image"]'))
      .map((node) => node.getAttribute('style') ?? '')
      .map((style) => style.match(/url\(["']?(.*?)["']?\)/)?.[1] ?? '')
      .map((value) => normalize(value))
      .filter(Boolean)
      .map((value) => toAbsoluteUrl(value))
      .filter((value): value is string => Boolean(value))
      .filter((value) => isLikelyPhotoUrl(value));

    const attributeImages = Array.from(document.querySelectorAll('*'))
      .flatMap((node) => node.getAttributeNames().map((name) => node.getAttribute(name)))
      .map((value) => normalize(value))
      .filter(Boolean)
      .flatMap((value) => (value.includes('http') ? [value] : extractUrlMatches(value)))
      .map((value) => normalize(value))
      .filter(Boolean)
      .map((value) => toAbsoluteUrl(value))
      .filter((value): value is string => Boolean(value))
      .filter((value) => isLikelyPhotoUrl(value));

    const htmlImages = extractUrlMatches(document.documentElement.innerHTML)
      .map((value) => normalize(value))
      .filter(Boolean)
      .map((value) => toAbsoluteUrl(value))
      .filter((value): value is string => Boolean(value))
      .filter((value) => isLikelyPhotoUrl(value));

    const imageUrls = Array.from(
      new Set(
        structuredImageUrls.length > 0
          ? structuredImageUrls
          : [
              ...candidateImages,
              ...metaImages,
              ...backgroundImages,
              ...scriptImages,
              ...attributeImages,
              ...htmlImages,
            ],
      ),
    ).slice(0, 24);
    const displayTitle = normalize(document.querySelector('h1')?.textContent);
    const titleCandidates = [
      displayTitle,
      normalize(document.querySelector('meta[property="og:title"]')?.getAttribute('content')),
      normalize(document.title),
    ].filter(Boolean);
    const title = titleCandidates.find((value) => !value.startsWith('Online Car Auctions')) ?? null;
    const sellerIndex = bodyLines.findIndex(
      (line) => /^seller$/i.test(line) || /^seller:/i.test(line),
    );
    const sellerName =
      sellerIndex >= 0
        ? (bodyLines
            .slice(sellerIndex + 1)
            .find((line) => line && !/^seller$/i.test(line) && !/^lot #/i.test(line)) ?? null)
        : null;
    const titleMatch = (displayTitle || title || '').match(/^(\d{4})\s+([^\s]+)\s*(.*)$/i);
    const year = titleMatch ? Number(titleMatch[1]) : null;
    const make = titleMatch ? normalize(titleMatch[2]) || null : null;
    const model = titleMatch ? normalize(titleMatch[3]) || null : null;
    const vin = extractLabelValue(['VIN'], { includeContinuations: false, maxContinuations: 0 });
    const extractedLotNumber =
      extractLabelValue(['Lot number'], {
        includeContinuations: false,
        maxContinuations: 0,
      })?.replace(/\D/g, '') || currentLotNumber!;
    const saleLocation = extractLabelValue(['Location'], {
      includeContinuations: false,
      maxContinuations: 0,
    });
    const titleCode = extractLabelValue(['Title code']);
    const damage =
      extractLabelValue(['Primary damage'], {
        includeContinuations: false,
        maxContinuations: 0,
      }) ?? extractLabelValue(['Damage'], { includeContinuations: false, maxContinuations: 0 });
    const odometer = extractLabelValue(['Odometer']);
    const estimatedValueText = extractLabelValue(['Est. Retail value', 'Actual cash value']);
    const saleDateText = extractLabelValue(['Sale date', 'Sale Date']);
    const specificationLabels = [
      ['Title Code', ['Title code']],
      ['Odometer', ['Odometer']],
      ['Primary Damage', ['Primary damage', 'Damage']],
      ['Estimated Retail Value', ['Est. Retail value', 'Actual cash value']],
      ['Cylinders', ['Cylinders']],
      ['Color', ['Color']],
      ['Has Key', ['Has key', 'Keys']],
      ['Engine Type', ['Engine type', 'Engine']],
      ['Transmission', ['Transmission']],
      ['Vehicle Type', ['Vehicle type']],
      ['Drivetrain', ['Drivetrain']],
      ['Fuel', ['Fuel']],
      ['Sale Date', ['Sale date']],
      ['Highlights', ['Highlights']],
      ['Notes', ['Notes']],
    ] as const;
    const specifications = Object.fromEntries(
      specificationLabels.flatMap(([label, labels]) => {
        const value = extractLabelValue([...labels], {
          includeContinuations: true,
          maxContinuations: label === 'Title Code' || label === 'Odometer' ? 2 : 1,
        });
        return value ? [[label, value]] : [];
      }),
    );
    const descriptionParts = [
      saleLocation ? `Location: ${saleLocation}` : null,
      titleCode ? `Title: ${titleCode}` : null,
      damage ? `Damage: ${damage}` : null,
    ].filter((value): value is string => Boolean(value));

    const knownHighlights = [
      'Run and Drive',
      'Engine Starts',
      'Keys Available',
      'Enhanced Vehicles',
      'Pure Sale Item',
      'Buy It Now',
      'No License Required',
      'Offsite Sale',
      'Rental Vehicle',
      'Fleet/Lease',
      'Salvage Title',
      'Clean Title',
      'Bill of Sale',
      'Repo',
    ];

    const selectorHighlights = Array.from(
      document.querySelectorAll(
        '[class*="highlight"], [class*="badge"], [class*="chip"], [class*="flag"], [data-uname*="highlight"]',
      ),
    )
      .map((node) => normalize(node.textContent))
      .filter((value) => isMeaningfulHighlight(value));

    const keywordHighlights = knownHighlights.filter((highlight) =>
      bodyLines.some((line) => line.toLowerCase().includes(highlight.toLowerCase())),
    );

    const sellerHighlights = Array.from(new Set([...selectorHighlights, ...keywordHighlights]))
      .filter((value) => isMeaningfulHighlight(value))
      .slice(0, 8);

    return {
      lotNumber: extractedLotNumber,
      sourceUrl: `https://www.copart.com/lot/${extractedLotNumber}`,
      year,
      make,
      model,
      vin,
      location: saleLocation,
      titleCode,
      damage,
      odometer,
      estimatedValue: parseCurrencyValue(estimatedValueText),
      auctionDate: parseSaleDate(saleDateText),
      description: descriptionParts.length > 0 ? descriptionParts.join(' | ') : null,
      imageUrl: structuredPrimaryImage ?? imageUrls[0] ?? null,
      imageUrls,
      sellerName,
      saleTitle: displayTitle || title,
      sellerHighlights,
      specifications,
    };
  });
}
