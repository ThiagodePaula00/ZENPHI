import type { UserRole } from '../database/enums.js';

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  emailVerified: boolean;
  pendingEmail: string | null;
  deletionScheduledFor: string | null;
};

export type AuthPayload = {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: string;
  user: PublicUser;
};

export type UserProfileRow = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  emailVerifiedAt: Date | string | null;
  pendingEmail: string | null;
};

export function toPublicUser(
  user: UserProfileRow,
  deletionScheduledFor: Date | string | null,
): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt),
    pendingEmail: user.pendingEmail ?? null,
    deletionScheduledFor: deletionScheduledFor
      ? new Date(deletionScheduledFor).toISOString()
      : null,
  };
}
