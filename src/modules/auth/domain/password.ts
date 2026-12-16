import { passwordPolicy } from '../../../shared/crypto.js';
export function checkNewPassword(p: string, identifier: string, current?: string): string | null {
  if (!passwordPolicy(p)) return 'Le mot de passe doit contenir 8 à 128 caractères, avec au moins une lettre et un chiffre';
  if (p.toLowerCase() === identifier.toLowerCase()) return 'Le mot de passe ne peut pas être votre identifiant';
  if (current !== undefined && p === current) return 'Le nouveau mot de passe doit être différent de l’actuel';
  return null;
}
