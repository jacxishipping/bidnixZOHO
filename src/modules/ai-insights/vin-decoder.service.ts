import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';

import { RedisCacheService } from '../../common/redis/redis-cache.service';

const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;
const VIN_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
const RECALL_CACHE_TTL_SECONDS = 24 * 60 * 60;
const NHTSA_TIMEOUT_MS = 6000;

export interface NhtsaRecallItem {
  campaignNumber: string;
  component: string | null;
  summary: string | null;
  consequence: string | null;
  remedy: string | null;
  reportReceivedDate: string | null;
  parkIt: boolean;
  parkOutSide: boolean;
}

export interface SafetyRecallsResult {
  source: 'nhtsa-recalls';
  cached: boolean;
  year: number;
  make: string;
  model: string;
  recallCount: number;
  hasDoNotDrive: boolean;
  hasParkOutside: boolean;
  recalls: NhtsaRecallItem[];
}

export interface DecodedVinResult {
  vin: string;
  source: 'nhtsa-vpic';
  cached: boolean;
  year: number | null;
  make: string | null;
  model: string | null;
  trim: string | null;
  series: string | null;
  bodyClass: string | null;
  vehicleType: string | null;
  driveType: string | null;
  fuelType: string | null;
  engineCylinders: string | null;
  engineDisplacementL: string | null;
  engineHp: string | null;
  transmissionStyle: string | null;
  doors: string | null;
  plantCountry: string | null;
  plantCity: string | null;
  manufacturer: string | null;
  abs: string | null;
  gvwr: string | null;
  errorCode: string | null;
  errorText: string | null;
}

const cleanValue = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || /^not applicable$/i.test(trimmed)) return null;
  return trimmed;
};

@Injectable()
export class VinDecoderService {
  private readonly logger = new Logger(VinDecoderService.name);

  constructor(@Optional() private readonly redisCache?: RedisCacheService) {}

  normalizeVin(rawVin: string): string {
    const normalized = rawVin.trim().toUpperCase();
    if (!VIN_PATTERN.test(normalized)) {
      throw new BadRequestException(
        'VIN must be 17 alphanumeric characters (excluding I, O, and Q)',
      );
    }
    return normalized;
  }

  async decodeVin(rawVin: string): Promise<DecodedVinResult> {
    const vin = this.normalizeVin(rawVin);
    const cacheKey = `nhtsa:vin:${vin}`;

    if (this.redisCache) {
      const cached = await this.redisCache.get(cacheKey);
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as DecodedVinResult;
          return { ...parsed, cached: true };
        } catch {
          // Ignore malformed cache entries and refetch.
        }
      }
    }

    const endpoint = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/${encodeURIComponent(vin)}?format=json`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), NHTSA_TIMEOUT_MS);

    try {
      const response = await fetch(endpoint, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`NHTSA vPIC returned HTTP ${response.status}`);
      }

      const body = (await response.json()) as {
        Results?: Array<Record<string, unknown>>;
      };
      const row = body.Results?.[0] ?? {};
      const parsedYear = Number.parseInt(String(row.ModelYear ?? ''), 10);

      const decoded: DecodedVinResult = {
        vin,
        source: 'nhtsa-vpic',
        cached: false,
        year: Number.isFinite(parsedYear) && parsedYear > 1900 ? parsedYear : null,
        make: cleanValue(row.Make),
        model: cleanValue(row.Model),
        trim: cleanValue(row.Trim),
        series: cleanValue(row.Series),
        bodyClass: cleanValue(row.BodyClass),
        vehicleType: cleanValue(row.VehicleType),
        driveType: cleanValue(row.DriveType),
        fuelType: cleanValue(row.FuelTypePrimary),
        engineCylinders: cleanValue(row.EngineCylinders),
        engineDisplacementL: cleanValue(row.DisplacementL),
        engineHp: cleanValue(row.EngineHP),
        transmissionStyle: cleanValue(row.TransmissionStyle),
        doors: cleanValue(row.Doors),
        plantCountry: cleanValue(row.PlantCountry),
        plantCity: cleanValue(row.PlantCity),
        manufacturer: cleanValue(row.Manufacturer),
        abs: cleanValue(row.ABS),
        gvwr: cleanValue(row.GVWR),
        errorCode: cleanValue(row.ErrorCode),
        errorText: cleanValue(row.ErrorText),
      };

      if (this.redisCache && (decoded.make || decoded.model || decoded.year)) {
        await this.redisCache.set(cacheKey, JSON.stringify(decoded), VIN_CACHE_TTL_SECONDS);
      }

      return decoded;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`NHTSA VIN decode failed for ${vin}: ${message}`);
      throw new BadRequestException(`Unable to decode VIN ${vin} right now`);
    } finally {
      clearTimeout(timeout);
    }
  }

  async getSafetyRecalls(params: {
    make: string;
    model: string;
    year: number;
  }): Promise<SafetyRecallsResult> {
    const make = params.make.trim();
    const model = params.model.trim();
    const year = Math.trunc(params.year);

    if (!make || !model || !Number.isFinite(year) || year < 1940 || year > 2100) {
      throw new BadRequestException('Valid make, model, and year are required to check recalls');
    }

    const cacheKey = `nhtsa:recalls:${year}:${make.toUpperCase()}:${model.toUpperCase()}`;

    if (this.redisCache) {
      const cached = await this.redisCache.get(cacheKey);
      if (cached) {
        try {
          const parsed = JSON.parse(cached) as SafetyRecallsResult;
          return { ...parsed, cached: true };
        } catch {
          // Ignore malformed cache entries and refetch.
        }
      }
    }

    const endpoint = `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${year}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), NHTSA_TIMEOUT_MS);

    try {
      const response = await fetch(endpoint, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`NHTSA Recalls API returned HTTP ${response.status}`);
      }

      const body = (await response.json()) as {
        results?: Array<Record<string, unknown>>;
        Results?: Array<Record<string, unknown>>;
      };
      const rows = Array.isArray(body.results)
        ? body.results
        : Array.isArray(body.Results)
          ? body.Results
          : [];

      const recalls: NhtsaRecallItem[] = rows.map((row) => ({
        campaignNumber: String(row.NHTSACampaignNumber ?? row.CampaignNumber ?? 'UNKNOWN'),
        component: cleanValue(row.Component),
        summary: cleanValue(row.Summary),
        consequence: cleanValue(row.Consequence ?? row.Conequence),
        remedy: cleanValue(row.Remedy),
        reportReceivedDate: cleanValue(row.ReportReceivedDate),
        parkIt: Boolean(row.parkIt),
        parkOutSide: Boolean(row.parkOutSide),
      }));

      const result: SafetyRecallsResult = {
        source: 'nhtsa-recalls',
        cached: false,
        year,
        make,
        model,
        recallCount: recalls.length,
        hasDoNotDrive: recalls.some((item) => item.parkIt),
        hasParkOutside: recalls.some((item) => item.parkOutSide),
        recalls,
      };

      if (this.redisCache) {
        await this.redisCache.set(cacheKey, JSON.stringify(result), RECALL_CACHE_TTL_SECONDS);
      }

      return result;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`NHTSA recalls lookup failed for ${year} ${make} ${model}: ${message}`);
      return {
        source: 'nhtsa-recalls',
        cached: false,
        year,
        make,
        model,
        recallCount: 0,
        hasDoNotDrive: false,
        hasParkOutside: false,
        recalls: [],
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  async getSafetyRecallsByVin(
    rawVin: string,
  ): Promise<{ decoded: DecodedVinResult; recalls: SafetyRecallsResult | null }> {
    const decoded = await this.decodeVin(rawVin);
    if (!decoded.make || !decoded.model || !decoded.year) {
      return { decoded, recalls: null };
    }

    const recalls = await this.getSafetyRecalls({
      make: decoded.make,
      model: decoded.model,
      year: decoded.year,
    });

    return { decoded, recalls };
  }
}
