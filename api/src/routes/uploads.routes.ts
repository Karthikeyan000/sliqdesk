import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { createRequireAuth, getAuthContext } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorize.js';
import { canCreateTicket } from '../permissions.js';
import type { AuthService } from '../services/auth.service.js';

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const uuidSchema = z.string().uuid();

const uploadSchema = z.object({
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  dataBase64: z.string().min(1),
});

export interface UploadRecord {
  id: string;
  mimeType: string;
  data: Buffer;
}

export interface UploadsRouterOptions {
  authService: AuthService;
  saveUpload: (orgId: string, userId: string, mimeType: string, data: Buffer) => Promise<string>;
  getUpload: (orgId: string, uploadId: string) => Promise<UploadRecord | null>;
}

export function createPoolUploadHandlers(pool: pg.Pool) {
  return {
    async saveUpload(
      orgId: string,
      userId: string,
      mimeType: string,
      data: Buffer,
    ): Promise<string> {
      const result = await pool.query<{ id: string }>(
        `INSERT INTO uploads (org_id, uploaded_by, mime_type, data, size_bytes)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [orgId, userId, mimeType, data, data.length],
      );
      const id = result.rows[0]?.id;
      if (!id) {
        throw new Error('Failed to store upload');
      }
      return id;
    },

    async getUpload(orgId: string, uploadId: string): Promise<UploadRecord | null> {
      const result = await pool.query<{ id: string; mime_type: string; data: Buffer }>(
        `SELECT id, mime_type, data
         FROM uploads
         WHERE org_id = $1 AND id = $2`,
        [orgId, uploadId],
      );
      const row = result.rows[0];
      if (!row) {
        return null;
      }
      return {
        id: row.id,
        mimeType: row.mime_type,
        data: row.data,
      };
    },
  };
}

export function createUploadsRouter(options: UploadsRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authService);

  router.use(requireAuth);

  router.post('/', requirePermission(canCreateTicket), async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = uploadSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid image upload', parsed.error.flatten());
      }

      const data = Buffer.from(parsed.data.dataBase64, 'base64');
      if (data.length === 0 || data.length > MAX_UPLOAD_BYTES) {
        throw new AppError(400, 'INVALID_IMAGE_SIZE', 'Image must be between 1 byte and 2 MB');
      }

      const id = await options.saveUpload(auth.orgId, auth.userId, parsed.data.mimeType, data);
      res.status(201).json({ id, url: `/api/uploads/${id}` });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsedId = uuidSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid upload ID');
      }

      const record = await options.getUpload(auth.orgId, parsedId.data);
      if (!record) {
        throw new AppError(404, 'UPLOAD_NOT_FOUND', 'Image not found');
      }

      res.setHeader('Content-Type', record.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.status(200).send(record.data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
