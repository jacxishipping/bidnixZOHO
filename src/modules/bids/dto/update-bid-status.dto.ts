import { BidStatus } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateBidStatusDto {
  @IsEnum(BidStatus)
  status!: BidStatus;
}
