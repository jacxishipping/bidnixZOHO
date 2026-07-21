import { IsBoolean, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { AccessGrantStatus } from '@prisma/client';

export class CreateAccessGrantDto {
  @IsOptional()
  @IsUUID('4')
  brokerId?: string;

  @IsOptional()
  @IsUUID('4')
  customerId?: string;

  @IsOptional()
  @IsEnum(AccessGrantStatus)
  status?: AccessGrantStatus;

  @IsOptional()
  @IsBoolean()
  canViewLiveBids?: boolean;

  @IsOptional()
  @IsBoolean()
  canPlacePreBids?: boolean;

  @IsOptional()
  @IsBoolean()
  canPlaceLiveBids?: boolean;

  @IsOptional()
  @IsBoolean()
  canViewInvoices?: boolean;

  @IsOptional()
  @IsBoolean()
  canViewPayments?: boolean;

  @IsOptional()
  @IsBoolean()
  hideAuctionCredentials?: boolean;

  @IsOptional()
  @IsBoolean()
  hideMaxBidFromCustomer?: boolean;

  @IsOptional()
  @IsBoolean()
  requireLogoutCode?: boolean;
}
