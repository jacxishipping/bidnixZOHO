import { Role } from '../../common/enums/role.enum';

export class AuthUserDto {
  id!: string;
  name!: string;
  email!: string;
  role!: Role;
  emailVerifiedAt!: Date | null;
  createdAt!: Date;
}

export class AuthSessionDto {
  id!: string;
  createdAt!: Date;
  expiresAt!: Date;
  revokedAt!: Date | null;
  lastUsedAt!: Date;
  ipAddress!: string | null;
  userAgent!: string | null;
}

export class AuthResponseDto {
  accessToken!: string;
  refreshToken!: string;
  session!: AuthSessionDto;
  user!: AuthUserDto;
}
