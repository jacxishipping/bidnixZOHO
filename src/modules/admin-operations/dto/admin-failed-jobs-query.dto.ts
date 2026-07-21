import { IsIn, IsOptional } from 'class-validator';

import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class AdminFailedJobsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['bid', 'sync'])
  type?: 'bid' | 'sync';
}
