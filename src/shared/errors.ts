import type { ZodTypeAny, z } from 'zod';

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
export const badRequest = (m: string, d?: unknown) => new AppError(400, 'BAD_REQUEST', m, d);
export const unauthorized = (m = 'Authentification requise') => new AppError(401, 'UNAUTHORIZED', m);
export const forbidden = (m = 'Accès refusé') => new AppError(403, 'FORBIDDEN', m);
export const notFound = (m = 'Ressource introuvable') => new AppError(404, 'NOT_FOUND', m);
export const conflict = (m: string, code = 'CONFLICT') => new AppError(409, code, m);
export const unprocessable = (m: string, code = 'RULE_VIOLATION') => new AppError(422, code, m);
export const tooMany = (m = 'Trop de requêtes') => new AppError(429, 'TOO_MANY_REQUESTS', m);

/** Valide une entrée avec Zod. Le message d'erreur liste les champs fautifs, jamais les valeurs reçues. */
export function parse<S extends ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  let issues: { path: PropertyKey[]; message: string }[];
  try {
    const r = schema.safeParse(data);
    if (r.success) return r.data as z.infer<S>;
    issues = r.error.issues;
  } catch {
    throw badRequest('Données invalides'); // une règle de validation qui lève une exception ne doit jamais devenir une erreur 500
  }
  throw badRequest('Données invalides', issues.map((i) => ({ field: i.path.map(String).join('.'), message: i.message })));
}
