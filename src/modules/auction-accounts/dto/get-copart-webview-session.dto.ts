import { IsOptional, IsString, IsUrl, IsUUID } from 'class-validator';

export class GetCopartWebviewSessionDto {
  @IsUUID()
  accountId!: string;

  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsOptional()
  @IsString()
  lotNumber?: string;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  targetUrl?: string;

  @IsOptional()
  @IsString()
  yardNumber?: string;

  @IsOptional()
  @IsString()
  lane?: string;
}
