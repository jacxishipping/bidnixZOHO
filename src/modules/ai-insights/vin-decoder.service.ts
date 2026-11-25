import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';

import { RedisCacheService } from '../../common/redis/redis-cache.service';

const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;
const VIN_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
const NHTSA_TIMEOUT_MS = 6000;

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
}

