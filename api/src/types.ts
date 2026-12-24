export type Role = 'admin' | 'agent' | 'viewer';

export interface AuthContext {
  userId: string;
  orgId: string;
  role: Role;
  email: string;
  name: string;
}

export interface OrganizationRow {
  id: string;
  name: string;
  createdAt: Date;
}

export interface UserRow {
  id: string;
  orgId: string;
  email: string;
  name: string;
  role: Role;
  deactivatedAt: Date | null;
  createdAt: Date;
}

export interface UserLoginRow extends UserRow {
  passwordHash: string;
}

export interface SessionWithUserRow {
  tokenHash: string;
  expiresAt: Date;
  userId: string;
  orgId: string;
  email: string;
  name: string;
  role: Role;
  deactivatedAt: Date | null;
}

export interface PublicUser {
  id: string;
  orgId: string;
  email: string;
  name: string;
  role: Role;
}

export function toPublicUser(
  user: Pick<UserRow, 'id' | 'orgId' | 'email' | 'name' | 'role'>,
): PublicUser {
  return {
    id: user.id,
    orgId: user.orgId,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}
