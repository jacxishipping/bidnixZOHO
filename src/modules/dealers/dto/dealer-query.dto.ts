import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';
import { IsOptional, IsString } from 'class-validator';

export class DealerQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsString()
  ownerId?: string;
}
