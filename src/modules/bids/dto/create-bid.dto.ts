import { BidSource, BidStatus } from '@prisma/client';
import { IsEnum, IsNumber, IsOptional, IsPositive, IsUUID } from 'class-validator';

export class CreateBidDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @IsUUID()
  vehicleId!: string;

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
  @IsEnum(BidStatus)
  status?: BidStatus;

  @IsOptional()
  @IsEnum(BidSource)
  source?: BidSource;
}
