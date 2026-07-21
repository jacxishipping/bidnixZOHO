import { AccessGrantStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';

import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class AuctionAccountAccessGrantQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  dealerId?: string;

  @IsOptional()
  @IsUUID()
  auctionAccountId?: string;

  @IsOptional()
  @IsUUID()
  brokerId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsEnum(AccessGrantStatus)
  status?: AccessGrantStatus;
}
