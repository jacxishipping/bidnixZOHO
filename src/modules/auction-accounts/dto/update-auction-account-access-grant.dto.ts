import { IsDateString, IsEnum, IsOptional } from 'class-validator';
import { AccessGrantStatus } from '@prisma/client';

export class UpdateAuctionAccountAccessGrantDto {
  @IsOptional()
  @IsEnum(AccessGrantStatus)
  status?: AccessGrantStatus;

  @IsOptional()
  @IsDateString()
  endsAt?: string;
}
