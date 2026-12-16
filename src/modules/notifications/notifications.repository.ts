import type { DbLike } from '../../shared/db.js';
export class NotificationsRepository {
  constructor(private db: DbLike) {}
  list = (userId: string) => this.db.notification.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 50 });
  unread = (userId: string) => this.db.notification.count({ where: { userId, readAt: null } });
  markRead = (id: string, userId: string) => this.db.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  markAll = (userId: string) => this.db.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}
