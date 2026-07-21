import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class CustomerQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID()
  dealerId?: string;

  @IsOptional()
  @IsString()
  search?: string;
}
