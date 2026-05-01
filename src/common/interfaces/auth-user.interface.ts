import { Role } from '../enums/role.enum';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  sessionId?: string;
  impersonatedByUserId?: string | null;
  supportReason?: string | null;
}
