import { IsEnum, IsOptional } from 'class-validator';

import { Role } from '../../../common/enums/role.enum';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class UserQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(Role)
  role?: Role;
}