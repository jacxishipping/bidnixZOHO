import { BidStatus } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, Min } from 'class-validator';

export class UpdateBidStatusDto {
  @IsEnum(BidStatus)
  status!: BidStatus;

  /**
   * Last known version of the bid (from a prior GET). When supplied,
   * the update is rejected with 409 if the row was modified in the
   * meantime, preventing lost-update races.
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}
