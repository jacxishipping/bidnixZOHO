import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString, IsUrl, IsUUID, Min } from 'class-validator';

export class ValidateCopartWebviewBidDto {
  @IsUUID()
  accountId!: string;

  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsString()
  lotNumber!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount!: number;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  targetUrl?: string;
}
