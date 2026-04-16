import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export class PlaceCopartBidDto {
  @IsUUID()
  accountId!: string;

  @IsUUID()
  vehicleId!: string;

  @IsString()
  @IsOptional()
  lotNumber?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  amount!: number;
}
