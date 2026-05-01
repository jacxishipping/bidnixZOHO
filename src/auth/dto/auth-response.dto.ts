import { Role } from '../../common/enums/role.enum';

export class SupportSessionActorDto {
  id!: string;
  name!: string;
  email!: string;
}

export class AuthUserDto {
  id!: string;
  name!: string;
  email!: string;
  role!: Role;
  emailVerifiedAt!: Date | null;
  createdAt!: Date;
  impersonatedBy!: SupportSessionActorDto | null;
  supportReason!: string | null;
  /** True when at least one active grant for this customer requires a logout code. */
  requiresLogoutCode!: boolean;
}

export class AuthSessionDto {
  id!: string;
  createdAt!: Date;
  expiresAt!: Date;
  revokedAt!: Date | null;
  lastUsedAt!: Date;
  ipAddress!: string | null;
  userAgent!: string | null;
  impersonatedByUserId!: string | null;
  supportReason!: string | null;
}

export class AuthResponseDto {
  accessToken!: string;
  refreshToken!: string;
  session!: AuthSessionDto;
  user!: AuthUserDto;
}
