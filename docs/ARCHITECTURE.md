# Architecture

## Principe : monolithe modulaire
Un seul serveur, un seul déploiement, découpé en **modules métier** isolés. Chaque module a la même forme, rien d'autre :

```
src/modules/<module>/
  <module>.routes.ts       routes, gardes de rôle, limitation de débit
  <module>.controller.ts   HTTP uniquement : lit la requête, valide (DTO), répond
  <module>.service.ts      règles d'orchestration, transactions, appels aux autres services
  <module>.repository.ts   SEUL fichier qui parle à Prisma
  <module>.types.ts        types du module
  <module>.dto.ts          schémas de validation Zod (entrées)
  domain/                  règles métier pures (aucun Prisma, aucun HTTP) — testables seules
  tests/                   tous les tests du module
```

### Règles de dépendance (respectées dans tout le code)
- `routes → controller → service → repository`, et `service → domain`.
- `domain` n'importe rien d'externe : fonctions pures (échéancier, répartition des paiements, projection d'avance, décompte de sortie, soldes, lignes du bilan).
- Un module n'utilise jamais le repository d'un autre : il passe par son **service** (ex. paiements → `LeasesService.ensureInstallments`, `LedgerService.snapshot`).
- Seul le service ouvre une transaction.
- `src/shared/` : configuration, client de base, erreurs, sécurité (jetons, cookies, CSRF, limitation), politiques d'accès, audit/notifications, e-mail, stockage, application Express.

### Les 18 modules
`auth` · `users` · `properties` · `agency-assignments` · `units` · `leases` · `occupancies` · `ledger` · `payments` · `incidents` · `announcements` · `expenses` · `reports` · `notifications` · `dashboards` · `settings` · `audit` · `uploads`.

## Vie d'une requête
1. `helmet` (en-têtes), CORS (origines autorisées seulement), corps JSON limité à 100 Ko, `cookie-parser`, limitation de débit globale.
2. `csrfGuard` : contrôle de l'origine ; jeton CSRF obligatoire pour toute écriture authentifiée par cookie.
3. `authenticate` : vérifie le JWT, **recharge l'utilisateur et son périmètre depuis la base** (agence : maisons à affectation active ; locataire : aucun périmètre de gestion).
4. `requireRole` (garde de route) → le contrôleur valide l'entrée avec Zod (`parse`) → le service applique les règles et le périmètre → le repository interroge la base.
5. Gestionnaire d'erreurs : réponse normalisée, aucune trace ni message SQL ; 500 générique avec un identifiant de requête.

## Données
Schéma : `prisma/schema.prisma` (25 tables). Montants : **entiers** en FCFA. Dates calendaires en UTC (jour sans heure).

| Décision | Pourquoi |
|---|---|
| Aucun solde stocké | Le reste dû de chaque ligne = montant de la ligne − somme des affectations. Tout est recalculé, rien ne peut dériver. |
| `LedgerEntry`, `PaymentAllocation`, `AuditLog`, `IncidentComment` en **ajout seul** | Triggers PostgreSQL : même un `UPDATE`/`DELETE` en SQL direct est refusé. Une correction est une écriture inverse. |
| `LeaseTerm` (conditions historisées) | Un changement de loyer ou un renouvellement ajoute une ligne ; l'ancien état n'est jamais écrasé. |
| Index uniques partiels | Un seul contrat non clôturé par unité ; une seule agence active par maison — garantis par la base, pas seulement par le code. |
| `Occupancy`, `AgencyAssignment` datés | Historique d'occupation et d'affectation conservé, jamais supprimé. |
| Séquence `receipt_seq` | Numéros de reçus séquentiels (`R-2026-00001`) sans collision, même en concurrence. |
| Aucune fonctionnalité Supabase | Postgres standard : changer d'hébergeur = changer `DATABASE_URL`. |

### Migrations
`prisma/migrations/` : `…_init` (tables, énumérations, index, clés étrangères) puis `…_integrity` (triggers, index partiels, séquence, contraintes `CHECK`). Prisma ignore ces objets lors de la détection de dérive, ce qui est voulu.

Le premier fichier a été généré par `scripts/gen-migration.ts` à partir de `schema.prisma` (le moteur de migration de Prisma n'a pas pu être téléchargé dans l'environnement de développement). Un test (`schema.test.ts`) vérifie que chaque table et chaque colonne du schéma existe bien dans la base migrée, avec la bonne nullabilité. **À faire une fois sur votre machine** : `npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --shadow-database-url <URL d’une base vide jetable> --exit-code` doit répondre « aucune différence ».

## Concurrence
- Création de contrat : verrou de ligne sur l'unité (`FOR UPDATE`) + index unique partiel → deux créations simultanées : une seule réussit.
- Confirmation / annulation d'un paiement : verrou de ligne sur le contrat, **revalidation du plan** contre les soldes actuels → deux confirmations simultanées ou deux paiements sur la même ligne ne peuvent pas payer deux fois.
- Création de paiement : clé d'idempotence (`Idempotency-Key`) → un double clic ou un rejeu réseau ne crée pas deux paiements.
- Génération des échéances : contrainte unique `(contrat, début de période)` ; un conflit concurrent est ignoré.

## Ce qui est volontairement simple
- Limitation de débit en mémoire du processus (une seule instance). Pour plusieurs instances : un magasin partagé (Redis).
- Les échéances sont créées à la demande (à la lecture d'un contrat), pas par une tâche planifiée.
- Les listes de contrats et tableaux de bord calculent un solde par contrat (une série de requêtes par contrat) : adapté à quelques centaines de contrats ; à optimiser au-delà.
