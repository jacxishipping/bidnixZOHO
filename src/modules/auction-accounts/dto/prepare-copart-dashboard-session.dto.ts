import { IsOptional, IsString, IsUrl, IsUUID } from 'class-validator';

export class PrepareCopartDashboardSessionDto {
  @IsUUID()
  accountId!: string;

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
