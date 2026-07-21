import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ImportCopartLotDto {
  @IsString()
  @MaxLength(500)
  lotInput!: string;

  @IsOptional()
  @IsUUID()
  dealerId?: string;

  @IsOptional()
  @IsUUID()
  brokerId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  auctionAccountId?: string;
}
