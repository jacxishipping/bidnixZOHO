import { Role } from '../../common/enums/role.enum';

export class AuthUserDto {
  id!: string;
  name!: string;
  email!: string;
  role!: Role;
  createdAt!: Date;
}

export class AuthResponseDto {
  accessToken!: string;
  refreshToken!: string;
  user!: AuthUserDto;
}
