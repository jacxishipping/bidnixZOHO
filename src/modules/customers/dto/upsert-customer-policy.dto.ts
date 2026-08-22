import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export class UpsertCustomerPolicyDto {
  @IsUUID()
  customerId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  maxBidAmount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxActiveVehicles?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxDailyBids?: number;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  allowLiveBidding?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  allowPreBidding?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  requireBrokerApproval?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canSeeAuctionName?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canSeeSellerName?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canSeeExactFees?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canSeeMaxBid?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canSeeUnscheduledVehicles?: boolean;

  @IsOptional()
  @IsString()
  notes?: string;
}
