import type { DbLike } from '../../shared/db.js';
import type { Prisma } from '../../generated/client.js';
export class SettingsRepository {
  constructor(private db: DbLike) {}
  get = (key: string) => this.db.setting.findUnique({ where: { key } });
  set = (key: string, value: Prisma.InputJsonValue) => this.db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
