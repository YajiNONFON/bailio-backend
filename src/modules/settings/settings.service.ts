import type { Actor, Ctx } from '../../shared/context.js';
import type { Prisma } from '../../shared/db.js';
import { assertOwner } from '../../shared/policy.js';
import { audit } from '../../shared/audit.js';
import { SettingsRepository } from './settings.repository.js';
import type { PlatformSettings } from './settings.types.js';

export const DEFAULTS: PlatformSettings = {
  platformName: 'Immo Gestion', primaryColor: '#0F9D68', currency: 'FCFA', vocabulary: 'Locataire',
  periodicities: { MENSUELLE: true, TRIMESTRIELLE: true, SEMESTRIELLE: true, ANNUELLE: true }, modules: { announcements: true, expenses: true, deposit: true, reports: true },
  noticeDays: 30, toleranceDays: 5, advanceMonths: 3, dueDay: null, notifications: { app: true, email: true, whatsapp: false }, feeCatalog: ['Poubelle', 'Entretien', 'Eau', 'Électricité'],
};
/** Paramètres de personnalisation : lisibles par tous les utilisateurs connectés, modifiables par le propriétaire. */
export class SettingsService {
  private repo: SettingsRepository;
  constructor(private ctx: Ctx) { this.repo = new SettingsRepository(ctx.db); }
  async get(): Promise<PlatformSettings> { const s = await this.repo.get('platform'); return { ...DEFAULTS, ...((s?.value as object) ?? {}) }; }
  async update(a: Actor, v: PlatformSettings, req: Parameters<typeof audit>[1]) { assertOwner(a); await this.repo.set('platform', v as unknown as Prisma.InputJsonValue); await audit(this.ctx, req, { action: 'settings_updated', entity: 'Setting', entityId: 'platform' }); return v; }
}
