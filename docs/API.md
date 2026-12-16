# Référence des routes de l'API

*Fichier généré par `npm run docs:api` à partir du code des routes (ne pas modifier à la main).*

Toutes les routes (sauf celles marquées « Public ») exigent le cookie de session. Toute requête d'écriture (POST, PUT, PATCH, DELETE) d'un client connecté doit envoyer l'en-tête `X-CSRF-Token`. Les réponses d'erreur ont la forme `{ "error": { "code", "message", "details?" } }`.

La colonne « Accès » indique le rôle minimal exigé **au niveau de la route**. Le périmètre (quelles maisons, quels contrats) est ensuite appliqué par le service : un utilisateur qui demande une ressource hors de son périmètre reçoit **404** (on ne révèle pas son existence).

| Méthode | Chemin | Accès | Module |
|---|---|---|---|
| `GET` | `/api/auth/csrf` | **Public** | auth |
| `POST` | `/api/auth/login` | **Public** (limité en débit) | auth |
| `POST` | `/api/auth/refresh` | **Public** (limité en débit) | auth |
| `POST` | `/api/auth/logout` | **Public** | auth |
| `GET` | `/api/auth/me` | Tout utilisateur connecté (périmètre appliqué) | auth |
| `POST` | `/api/auth/change-password` | Tout utilisateur connecté (périmètre appliqué) | auth |
| `POST` | `/api/auth/forgot` | **Public** (limité en débit) | auth |
| `POST` | `/api/auth/reset` | **Public** (limité en débit) | auth |
| `POST` | `/api/auth/recover` | **Public** (limité en débit) | auth |
| `POST` | `/api/auth/backup-codes` | Propriétaire | auth |
| `GET` | `/api/users` | Propriétaire, Agence | users |
| `POST` | `/api/users` | Propriétaire | users |
| `POST` | `/api/users/:id/reset-password` | Propriétaire | users |
| `PATCH` | `/api/users/:id/active` | Propriétaire | users |
| `GET` | `/api/properties` | Tout utilisateur connecté (périmètre appliqué) | properties |
| `POST` | `/api/properties` | Propriétaire | properties |
| `GET` | `/api/properties/:id` | Tout utilisateur connecté (périmètre appliqué) | properties |
| `PATCH` | `/api/properties/:id` | Propriétaire | properties |
| `GET` | `/api/assignments` | Propriétaire, Agence | agency-assignments |
| `POST` | `/api/assignments` | Propriétaire | agency-assignments |
| `POST` | `/api/assignments/:id/end` | Propriétaire | agency-assignments |
| `GET` | `/api/units` | Tout utilisateur connecté (périmètre appliqué) | units |
| `POST` | `/api/units` | Propriétaire | units |
| `POST` | `/api/units/bulk` | Propriétaire | units |
| `PATCH` | `/api/units/bulk` | Propriétaire | units |
| `GET` | `/api/units/:id` | Tout utilisateur connecté (périmètre appliqué) | units |
| `PATCH` | `/api/units/:id` | Propriétaire | units |
| `GET` | `/api/leases` | Tout utilisateur connecté (périmètre appliqué) | leases |
| `POST` | `/api/leases` | Propriétaire, Agence | leases |
| `GET` | `/api/leases/:id` | Tout utilisateur connecté (périmètre appliqué) | leases |
| `POST` | `/api/leases/:id/notice` | Propriétaire, Agence | leases |
| `POST` | `/api/leases/:id/renew` | Propriétaire | leases |
| `POST` | `/api/leases/:id/rent-change` | Propriétaire | leases |
| `GET` | `/api/leases/:id/exit-preview` | Propriétaire, Agence | leases |
| `POST` | `/api/leases/:id/confirm-departure` | Propriétaire | leases |
| `GET` | `/api/occupancies` | Propriétaire, Agence | occupancies |
| `GET` | `/api/ledger/:leaseId` | Tout utilisateur connecté (périmètre appliqué) | ledger |
| `GET` | `/api/payments` | Tout utilisateur connecté (périmètre appliqué) | payments |
| `POST` | `/api/payments` | Tout utilisateur connecté (périmètre appliqué) | payments |
| `GET` | `/api/payments/reports` | Tout utilisateur connecté (périmètre appliqué) | payments |
| `POST` | `/api/payments/reports` | Locataire | payments |
| `POST` | `/api/payments/reports/:id/resolve` | Propriétaire, Agence | payments |
| `GET` | `/api/payments/:id` | Tout utilisateur connecté (périmètre appliqué) | payments |
| `POST` | `/api/payments/:id/confirm` | Propriétaire, Agence | payments |
| `POST` | `/api/payments/:id/reject` | Propriétaire, Agence | payments |
| `POST` | `/api/payments/:id/reverse` | Propriétaire | payments |
| `GET` | `/api/incidents` | Tout utilisateur connecté (périmètre appliqué) | incidents |
| `POST` | `/api/incidents` | Tout utilisateur connecté (périmètre appliqué) | incidents |
| `GET` | `/api/incidents/:id` | Tout utilisateur connecté (périmètre appliqué) | incidents |
| `POST` | `/api/incidents/:id/comments` | Tout utilisateur connecté (périmètre appliqué) | incidents |
| `PATCH` | `/api/incidents/:id/status` | Propriétaire, Agence | incidents |
| `GET` | `/api/announcements` | Tout utilisateur connecté (périmètre appliqué) | announcements |
| `POST` | `/api/announcements` | Propriétaire, Agence | announcements |
| `GET` | `/api/expenses` | Propriétaire | expenses |
| `POST` | `/api/expenses` | Propriétaire | expenses |
| `POST` | `/api/expenses/:id/cancel` | Propriétaire | expenses |
| `GET` | `/api/reports/tenant-ledger` | Tout utilisateur connecté (périmètre appliqué) | reports |
| `GET` | `/api/reports/property-monthly` | Propriétaire, Agence | reports |
| `GET` | `/api/reports/summary` | Propriétaire, Agence | reports |
| `GET` | `/api/notifications` | Tout utilisateur connecté (périmètre appliqué) | notifications |
| `POST` | `/api/notifications/read-all` | Tout utilisateur connecté (périmètre appliqué) | notifications |
| `POST` | `/api/notifications/:id/read` | Tout utilisateur connecté (périmètre appliqué) | notifications |
| `GET` | `/api/dashboard` | Tout utilisateur connecté (périmètre appliqué) | dashboards |
| `GET` | `/api/settings` | Tout utilisateur connecté (périmètre appliqué) | settings |
| `PUT` | `/api/settings` | Propriétaire | settings |
| `GET` | `/api/audit` | Propriétaire | audit |
| `POST` | `/api/uploads/sign` | Tout utilisateur connecté (périmètre appliqué) | uploads |

Santé : `GET /health` (public, exécute `SELECT 1`).
