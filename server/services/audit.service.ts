import { db } from '../../src/db/index.ts';
import { adminActivityLogs } from '../../src/db/schema.ts';
import { logger } from '../utils/logger.ts';

export async function recordAdminActivity(params: {
  actorUserId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeJson?: Record<string, unknown> | null;
  afterJson?: Record<string, unknown> | null;
}) {
  try {
    await db.insert(adminActivityLogs).values({
      actorUserId: params.actorUserId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      beforeJson: params.beforeJson ?? null,
      afterJson: params.afterJson ?? null,
    });
  } catch (err) {
    logger.error('Failed to record admin activity log', err, { action: params.action });
  }
}
