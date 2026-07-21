import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

import { Role } from '../../../common/enums/role.enum';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class UserQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}
