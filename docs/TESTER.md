# Comment tester

État actuel : **le front et le backend ne sont pas encore connectés.** Le front tourne seul (données fictives) ; le backend tourne seul. On les teste donc séparément, puis on les branchera (`INTEGRATION-FRONT.md`).

## Niveau 0 — Voir le front (sans rien d'autre)
```bash
cd frontend && npm install && cp .env.example .env.local && npm run dev
```
→ `http://localhost:3000`. Comptes fictifs : `proprietaire` / `agence` / `locataire`, mot de passe `Demo@2026`. Rien de ce que vous faites n'est enregistré.

## Niveau 1 — Le scénario complet du backend (le plus parlant)
Prérequis : backend démarré (`npm run dev`) sur une base où le propriétaire existe (`README.md` ou `SUPABASE.md`).
```bash
cd backend
OWNER_IDENTIFIER=mamadou OWNER_PASSWORD='VotreMotDePasse' npm run smoke -- --yes
```
(Windows PowerShell : `$env:OWNER_IDENTIFIER="mamadou"; $env:OWNER_PASSWORD="VotreMotDePasse"; npm run smoke -- --yes`)

Le script joue le rôle du propriétaire puis d'un locataire et vérifie, en 28 contrôles : accès refusé sans connexion · connexion · création d'une maison, d'unités en lot, d'un contrat avec nouveau locataire · échéancier · mot de passe à usage unique et première connexion · droits limités du locataire · déclaration puis confirmation d'un paiement (reçu numéroté) · paiement partiel (loyer payé, frais dus) · protection contre les doublons et contre l'écriture sans jeton CSRF · avance inchangée · bilan · journal d'audit · déconnexion.

Sortie attendue (extrait) :
```
3. Le propriétaire se connecte et crée sa structure
  ✓ connexion du propriétaire
  ✓ création d'une maison
  ✓ création de 2 unités en lot (T1, T2)
...
6. Le propriétaire confirme : reçu, soldes, bilan
  ✓ confirmation → reçu numéroté
      reçu : R-2026-00001
      Novembre 2026   total  167000  payé  150000  reste   17000  PARTIAL
...
✅ 28 contrôles réussis, 0 échec(s)
```
Une ligne `✗` indique le problème avec la cause probable. Le script **crée des données de test** : utilisez une base de démo.

## Niveau 2 — Les tests automatiques (pour les développeurs et la CI)
221 tests couvrent les règles métier, la sécurité, les permissions et l'intégrité de la base. Ils ont besoin d'un **PostgreSQL local** (pas Supabase : ils effacent et recréent leur base).

Le plus simple avec Docker :
```bash
docker run --name pg-test -e POSTGRES_USER=app -e POSTGRES_PASSWORD=app -p 5432:5432 -d postgres:16
cd backend && npm test
```
Sans Docker : installer PostgreSQL, créer un utilisateur `app` (mot de passe `app`, droit de créer des bases), ou fixer `TEST_DATABASE_URL=postgresql://utilisateur:motdepasse@localhost:5432/immo_test`. Résultat attendu : `Tests 221 passed`.

## Niveau 3 — À la main (Postman ou Insomnia)
1. `POST http://localhost:4000/api/auth/login`, en-tête `Origin: http://localhost:3000`, corps JSON `{"identifier":"mamadou","password":"…"}`. L'outil doit conserver les cookies. La réponse contient `csrfToken`.
2. Pour toute requête qui **écrit** (POST, PATCH…), ajouter l'en-tête `X-CSRF-Token: <csrfToken>` (et `Origin`).
3. Lectures possibles tout de suite : `GET /api/dashboard`, `GET /api/properties`, `GET /api/leases`. Toutes les routes sont dans `API.md`.

## Ce qu'il faut regarder dans la base
Dans Supabase → *Table Editor* après le scénario : `Property`, `Unit`, `Lease`, `Installment`/`InstallmentLine` (l'échéancier), `Payment`, `PaymentAllocation` et `LedgerEntry` (le registre, qui n'accepte ni modification ni suppression), `AuditLog` (le journal).
