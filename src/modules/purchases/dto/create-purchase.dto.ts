import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsPositive, IsUUID, Min } from 'class-validator';

export class CreatePurchaseDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  finalPrice!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  fees!: number;

  @IsUUID()
  vehicleId!: string;

  @IsUUID()
  customerId!: string;

  @IsUUID()
  dealerId!: string;

  @IsOptional()
  @IsUUID()
  auctionAccountId?: string;
}
