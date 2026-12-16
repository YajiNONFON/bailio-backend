import type { Actor } from './context.js';
import { forbidden, notFound } from './errors.js';

export const isManager = (a: Actor) => a.role === 'OWNER' || a.role === 'AGENCY';
export const canManageProperty = (a: Actor, propertyId: string) => a.role === 'OWNER' || (a.role === 'AGENCY' && !!a.propertyIds?.includes(propertyId));
/** 404 (et non 403) quand la ressource est hors périmètre : on ne révèle pas son existence. */
export function assertProperty(a: Actor, propertyId: string) { if (!canManageProperty(a, propertyId)) throw notFound(); }
export function assertOwner(a: Actor) { if (a.role !== 'OWNER') throw forbidden('Réservé au propriétaire'); }
export function assertManager(a: Actor) { if (!isManager(a)) throw forbidden(); }
/** Filtre Prisma sur les maisons visibles par l'acteur. */
export const propertyScope = (a: Actor) => (a.propertyIds === null ? {} : { id: { in: a.propertyIds } });
export const unitScope = (a: Actor) => (a.propertyIds === null ? {} : { propertyId: { in: a.propertyIds } });
export function assertLeaseAccess(a: Actor, lease: { tenantId: string; unit: { propertyId: string } }) {
  if (a.role === 'TENANT' ? lease.tenantId !== a.id : !canManageProperty(a, lease.unit.propertyId)) throw notFound();
}
/** Filtre Prisma sur les contrats visibles par l'acteur. */
export const leaseScope = (a: Actor) => a.role === 'TENANT' ? { tenantId: a.id } : a.propertyIds === null ? {} : { unit: { propertyId: { in: a.propertyIds } } };
