import type { Actor, Ctx } from '../../shared/context.js';
import { NotificationsRepository } from './notifications.repository.js';
import type { NotificationView } from './notifications.types.js';
/** Chaque utilisateur ne voit et ne modifie que ses propres notifications. */
export class NotificationsService {
  private repo: NotificationsRepository;
  constructor(ctx: Ctx) { this.repo = new NotificationsRepository(ctx.db); }
  async list(a: Actor): Promise<{ notifications: NotificationView[]; unread: number }> {
    const [rows, unread] = await Promise.all([this.repo.list(a.id), this.repo.unread(a.id)]);
    return { notifications: rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, read: !!n.readAt, createdAt: n.createdAt })), unread };
  }
  read = (a: Actor, id: string) => this.repo.markRead(id, a.id);
  readAll = (a: Actor) => this.repo.markAll(a.id);
}
