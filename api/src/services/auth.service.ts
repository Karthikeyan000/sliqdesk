import type pg from 'pg';
import { hashPassword, verifyPassword } from '../auth/passwords.js';
import { generateSessionToken, hashSessionToken } from '../auth/tokens.js';
import { AppError } from '../errors.js';
import { publishEvent } from '../events/events.js';
import { seedDefaultLookupsForOrg } from '../repositories/lookups.repo.js';
import { createOrganization } from '../repositories/orgs.repo.js';
import {
  createSession,
  deleteSessionByTokenHash,
  findSessionWithUser,
} from '../repositories/sessions.repo.js';
import { createUser, findUserByEmailForLogin } from '../repositories/users.repo.js';
import type { AuthContext, PublicUser } from '../types.js';
import { toPublicUser } from '../types.js';

export interface SignupInput {
  orgName: string;
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthResult {
  user: PublicUser;
  sessionToken: string;
  expiresAt: Date;
}

export interface AuthService {
  signup(input: SignupInput): Promise<AuthResult>;
  login(input: LoginInput): Promise<AuthResult>;
  logout(rawToken: string | undefined): Promise<void>;
  authenticate(rawToken: string | undefined): Promise<AuthContext | null>;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

export function createAuthService(pool: pg.Pool, sessionTtlHours: number): AuthService {
  const sessionTtlMs = sessionTtlHours * 60 * 60 * 1000;

  return {
    async signup(input: SignupInput): Promise<AuthResult> {
      const passwordHash = await hashPassword(input.password);
      const sessionToken = generateSessionToken();
      const tokenHash = hashSessionToken(sessionToken);
      const expiresAt = new Date(Date.now() + sessionTtlMs);

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const org = await createOrganization(client, input.orgName);
        await seedDefaultLookupsForOrg(org.id, client);
        const user = await createUser(
          org.id,
          {
            email: input.email,
            name: input.name,
            passwordHash,
            role: 'admin',
          },
          client,
        );
        await createSession(tokenHash, user.id, expiresAt, client);
        await client.query('COMMIT');

        return {
          user: { ...toPublicUser(user), orgName: org.name },
          sessionToken,
          expiresAt,
        };
      } catch (err) {
        await client.query('ROLLBACK');
        if (isUniqueViolation(err)) {
          throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
        }
        throw err;
      } finally {
        client.release();
      }
    },

    async login(input: LoginInput): Promise<AuthResult> {
      const user = await findUserByEmailForLogin(input.email, pool);
      if (!user || user.deactivatedAt !== null) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const valid = await verifyPassword(user.passwordHash, input.password);
      if (!valid) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }

      const sessionToken = generateSessionToken();
      const tokenHash = hashSessionToken(sessionToken);
      const expiresAt = new Date(Date.now() + sessionTtlMs);

      await createSession(tokenHash, user.id, expiresAt, pool);

      return {
        user: { ...toPublicUser(user), orgName: user.orgName },
        sessionToken,
        expiresAt,
      };
    },

    async logout(rawToken: string | undefined): Promise<void> {
      if (!rawToken) {
        return;
      }
      const tokenHash = hashSessionToken(rawToken);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const session = await findSessionWithUser(tokenHash, client);
        await deleteSessionByTokenHash(tokenHash, client);
        if (session) {
          await publishEvent(client, {
            type: 'session.revoked',
            orgId: session.orgId,
            userId: session.userId,
          });
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async authenticate(rawToken: string | undefined): Promise<AuthContext | null> {
      if (!rawToken) {
        return null;
      }
      const tokenHash = hashSessionToken(rawToken);
      const session = await findSessionWithUser(tokenHash, pool);
      if (!session || session.deactivatedAt !== null) {
        return null;
      }
      return {
        userId: session.userId,
        orgId: session.orgId,
        orgName: session.orgName,
        role: session.role,
        email: session.email,
        name: session.name,
      };
    },
  };
}
