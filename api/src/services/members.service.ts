import type pg from 'pg';
import { hashPassword } from '../auth/passwords.js';
import { AppError } from '../errors.js';
import { publishEvent } from '../events/events.js';
import { deleteSessionsByUserId } from '../repositories/sessions.repo.js';
import {
  createUser,
  deactivateMember,
  findActiveUserById,
  listMembers as listMembersRepo,
  lockActiveAdmins,
  unassignMemberOpenTickets,
  updateMemberRole,
} from '../repositories/users.repo.js';
import type { PublicUser, Role } from '../types.js';
import { toPublicUser } from '../types.js';

export interface AddMemberInput {
  name: string;
  email: string;
  role: Role;
  password: string;
}

export interface MembersService {
  listMembers(orgId: string): Promise<PublicUser[]>;
  addMember(orgId: string, input: AddMemberInput): Promise<PublicUser>;
  changeMemberRole(orgId: string, memberId: string, role: Role): Promise<PublicUser>;
  removeMember(orgId: string, memberId: string): Promise<void>;
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

export function createMembersService(pool: pg.Pool): MembersService {
  return {
    async listMembers(orgId: string): Promise<PublicUser[]> {
      const members = await listMembersRepo(orgId, pool);
      return members.map(toPublicUser);
    },

    async addMember(orgId: string, input: AddMemberInput): Promise<PublicUser> {
      const passwordHash = await hashPassword(input.password);
      try {
        const user = await createUser(
          orgId,
          {
            name: input.name,
            email: input.email,
            role: input.role,
            passwordHash,
          },
          pool,
        );
        return toPublicUser(user);
      } catch (err) {
        if (isUniqueViolation(err)) {
          throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
        }
        throw err;
      }
    },

    async changeMemberRole(orgId: string, memberId: string, role: Role): Promise<PublicUser> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const activeAdminIds = await lockActiveAdmins(orgId, client);
        const member = await findActiveUserById(orgId, memberId, client);
        if (!member) {
          throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found');
        }

        if (member.role === 'admin' && role !== 'admin' && activeAdminIds.length <= 1) {
          throw new AppError(409, 'LAST_ADMIN', 'Cannot demote the last active Admin');
        }

        const updated = await updateMemberRole(orgId, memberId, role, client);
        if (!updated) {
          throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found');
        }

        await publishEvent(client, {
          type: 'member.updated',
          orgId,
          userId: memberId,
        });
        await client.query('COMMIT');
        return toPublicUser(updated);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async removeMember(orgId: string, memberId: string): Promise<void> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const activeAdminIds = await lockActiveAdmins(orgId, client);
        const member = await findActiveUserById(orgId, memberId, client);
        if (!member) {
          throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found');
        }

        if (member.role === 'admin' && activeAdminIds.length <= 1) {
          throw new AppError(409, 'LAST_ADMIN', 'Cannot remove the last active Admin');
        }

        const removed = await deactivateMember(orgId, memberId, client);
        if (!removed) {
          throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found');
        }

        await deleteSessionsByUserId(orgId, memberId, client);
        await unassignMemberOpenTickets(orgId, memberId, client);
        await publishEvent(client, {
          type: 'member.removed',
          orgId,
          userId: memberId,
        });
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}
