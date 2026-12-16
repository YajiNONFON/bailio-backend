// Génère docs/API.md depuis le code des routes : la documentation ne peut pas diverger de ce qui est réellement exposé.
import { readFileSync, writeFileSync } from 'node:fs';

const app = readFileSync('src/shared/app.ts', 'utf8');
const dir = Object.fromEntries([...app.matchAll(/import \{ (create\w+Module) \} from '\.\.\/modules\/([\w-]+)\//g)].map((m) => [m[1], m[2]]));
const rows: string[] = [];
for (const [, mount, fn] of app.matchAll(/m\('([\w-]+)', (create\w+Module)\(ctx\)\)/g)) {
  const src = readFileSync(`src/modules/${dir[fn]}/${dir[fn]}.routes.ts`, 'utf8');
  const routerRoles = src.match(/r\.use\(([^;]*)\);/)?.[1].match(/requireRole\(([^)]*)\)/)?.[1];
  const routerAuth = /r\.use\([^;]*authenticate/.test(src);
  for (const [, method, body] of src.matchAll(/r\.(get|post|put|patch|delete)\(([^;]*?)\);/g)) {
    const path = body.match(/^'([^']*)'/)![1];
    const roles = body.match(/requireRole\(([^)]*)\)/)?.[1] ?? routerRoles;
    const auth = routerAuth || /authenticate/.test(body);
    const limited = /loginLimit|strict/.test(body);
    const who = !auth ? `**Public**${limited ? ' (limité en débit)' : ''}` : roles ? roles.replace(/'/g, '').replace(/OWNER/g, 'Propriétaire').replace(/AGENCY/g, 'Agence').replace(/TENANT/g, 'Locataire') : 'Tout utilisateur connecté (périmètre appliqué)';
    rows.push(`| \`${method.toUpperCase()}\` | \`/api/${mount}${path === '/' ? '' : path}\` | ${who} | ${dir[fn]} |`);
  }
}
const md = `# Référence des routes de l'API

*Fichier généré par \`npm run docs:api\` à partir du code des routes (ne pas modifier à la main).*

Toutes les routes (sauf celles marquées « Public ») exigent le cookie de session. Toute requête d'écriture (POST, PUT, PATCH, DELETE) d'un client connecté doit envoyer l'en-tête \`X-CSRF-Token\`. Les réponses d'erreur ont la forme \`{ "error": { "code", "message", "details?" } }\`.

La colonne « Accès » indique le rôle minimal exigé **au niveau de la route**. Le périmètre (quelles maisons, quels contrats) est ensuite appliqué par le service : un utilisateur qui demande une ressource hors de son périmètre reçoit **404** (on ne révèle pas son existence).

| Méthode | Chemin | Accès | Module |
|---|---|---|---|
${rows.join('\n')}

Santé : \`GET /health\` (public, exécute \`SELECT 1\`).
`;
writeFileSync('docs/API.md', md);
console.log(`${rows.length} routes documentées`);
