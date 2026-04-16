import { AuctionPlatform } from '@prisma/client';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';

import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class AuctionAccountQueryDto extends PaginationQueryDto {
  @IsUUID()
  @IsOptional()
  dealerId?: string;

  @IsEnum(AuctionPlatform)
  @IsOptional()
  platform?: AuctionPlatform;
}
