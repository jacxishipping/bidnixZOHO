import { Type } from 'class-transformer';
import { AuctionPlatform } from '@prisma/client';
import { IsArray, IsEnum, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';

export class SaveLotWatchlistItemDto {
  @IsString()
  @MaxLength(64)
  lotNumber!: string;

  @IsOptional()
  @IsEnum(AuctionPlatform)
  platform?: AuctionPlatform;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  sourceUrl?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  year?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  make?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  model?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  vin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  titleCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  damage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  odometer?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  estimatedValue?: number;

  @IsOptional()
  @IsString()
  auctionDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  imageUrl?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  imageUrls?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(240)
  sellerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  saleTitle?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  sellerHighlights?: string[];
}
