import { IsBoolean, IsOptional } from 'class-validator';

export class UpdateNotificationPreferencesDto {
  @IsOptional()
  @IsBoolean()
  bidEvents?: boolean;

  @IsOptional()
  @IsBoolean()
  saleChanges?: boolean;

  @IsOptional()
  @IsBoolean()
  approvalRequests?: boolean;

  @IsOptional()
  @IsBoolean()
  paymentDue?: boolean;

  @IsOptional()
  @IsBoolean()
  syncFailures?: boolean;
}
