import { Type } from 'class-transformer';
import { AccessGrantStatus } from '@prisma/client';
import { IsBoolean, IsDateString, IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateAuctionAccountAccessGrantDto {
  @IsOptional()
  @IsUUID()
  dealerId?: string;

  @IsUUID()
  auctionAccountId!: string;

  @IsOptional()
  @IsUUID()
  brokerId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsEnum(AccessGrantStatus)
  status?: AccessGrantStatus;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canViewLiveBids?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canPlacePreBids?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canPlaceLiveBids?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canViewInvoices?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  canViewPayments?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  hideAuctionCredentials?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  hideMaxBidFromCustomer?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  requireLogoutCode?: boolean;

  @IsOptional()
  @IsString()
  logoutCode?: string;

  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @IsOptional()
  @IsDateString()
  endsAt?: string;
}
