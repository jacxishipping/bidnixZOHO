import { Type } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID } from 'class-validator';

import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class PurchaseQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  dealerId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeSummary?: boolean;

  @IsOptional()
  @IsString()
  search?: string;
}
