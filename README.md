# Bailio Backend

API REST de la plateforme de gestion immobilière. **Monolithe modulaire** Node.js 22 · Express 5 · TypeScript strict · Prisma 7 · PostgreSQL standard (Supabase en démo, Render chez un client).

Le backend est l'unique détenteur de la chaîne de connexion à la base : le front ne parle **jamais** à la base. Toute la logique financière, les permissions et la sécurité sont ici.

## Démarrer en local (10 minutes)

Prérequis : Node.js 22+, PostgreSQL 14+ (ou un projet Supabase).

```bash
cd backend
npm install                       # installe et génère le client Prisma (postinstall)
cp .env.example .env              # puis éditer DATABASE_URL et JWT_SECRET
npx prisma migrate deploy         # applique les migrations SQL (crée les tables et les contraintes d'intégrité)
OWNER_IDENTIFIER=mamadou OWNER_NAME="Mamadou Diallo" OWNER_EMAIL=vous@exemple.com \
OWNER_PASSWORD='MotDePasse2026' DEMO_DATA=true npm run db:seed     # crée le propriétaire, affiche ses codes de secours UNE fois
npm run dev                       # http://localhost:4000  (GET /health)
```

`DEMO_DATA=true` ajoute une agence (`agence` / `Demo@2026`), une maison et six unités. **Ne jamais l'utiliser sur une installation client.**

Générer le secret : `openssl rand -base64 48` (à mettre dans `JWT_SECRET`, différent pour chaque installation).

### Avec Supabase
1. Créer un projet Supabase, récupérer la chaîne de connexion PostgreSQL (« Connect » → connexion directe, ou **Session pooler**).
2. La placer dans `DATABASE_URL` (ajouter `?sslmode=require` si elle ne l'a pas).
3. Lancer `npx prisma migrate deploy` puis `npm run db:seed`.
4. Dans Supabase, **désactiver l'API REST/PostgREST publique** et laisser la sécurité par ligne (RLS) activée sans politique : le seul chemin d'accès est ce backend. Aucune fonctionnalité Supabase n'est utilisée (ni Auth, ni Storage, ni client Supabase).

> Le mode « Transaction pooler » (port 6543) n'a pas été éprouvé avec l'adaptateur `pg` : préférer la connexion directe ou le Session pooler. Pour une démo gratuite qui s'endort, faire appeler `GET /health` régulièrement (il exécute `SELECT 1`).

### Brancher un autre hébergeur (Render, etc.)
Changer uniquement `DATABASE_URL`. Déménager un client : `pg_dump` de l'ancienne base, import dans la nouvelle, changement de la variable.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | serveur avec rechargement |
| `npm run build` / `npm start` | compilation de production / démarrage |
| `npm test` | tous les tests (domaine + intégration sur PostgreSQL réel) |
| `npm run typecheck` | vérification TypeScript stricte |
| `npm run smoke -- --yes` | scénario complet contre l'API en marche (crée des données de test) |
| `npm run db:seed` | crée le propriétaire (+ données de démo si demandé) |
| `npm run docs:api` | régénère `docs/API.md` depuis le code |
| `npm run audit:gate` | audit des dépendances de production |

Les tests ont besoin d'un PostgreSQL accessible (par défaut `postgresql://app:app@localhost:5432/immo_test`, modifiable avec `TEST_DATABASE_URL`). La base de test est recréée à chaque lancement.

## Documentation

| Document | Contenu |
|---|---|
| [`docs/TESTER.md`](docs/TESTER.md) | **comment tester** : scénario complet en une commande, tests automatiques, test manuel |
| [`docs/SUPABASE.md`](docs/SUPABASE.md) | **utiliser Supabase** pas à pas (connexion, certificat, verrouillage) |
| [`docs/FONCTIONNEMENT.md`](docs/FONCTIONNEMENT.md) | comment l'application fonctionne réellement, flux par flux |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | structure du code, règles de dépendance, données, transactions |
| [`docs/SECURITY.md`](docs/SECURITY.md) | bilan de sécurité : menaces, mesures, tests qui les prouvent, limites |
| [`docs/API.md`](docs/API.md) | toutes les routes, avec le rôle exigé (généré) |
| [`docs/INTEGRATION-FRONT.md`](docs/INTEGRATION-FRONT.md) | brancher le front : cookies, CSRF, correspondance écrans ↔ routes |
