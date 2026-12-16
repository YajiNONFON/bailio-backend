# Brancher le front sur l'API

Le front est livré avec des données fictives (`NEXT_PUBLIC_API_MODE=mock`). Le branchement se fait écran par écran, en remplaçant les mocks par les appels ci-dessous (étape 5 du plan de livraison). **Il n'est pas encore fait.**

## Règles de communication
- Toujours `fetch(url, { credentials: 'include' })`. Aucun jeton n'est stocké côté front (cookies `httpOnly`).
- `POST /api/auth/login` renvoie `{ user, csrfToken }`. Garder le `csrfToken` **en mémoire** et l'envoyer dans l'en-tête `X-CSRF-Token` sur toute écriture (POST, PUT, PATCH, DELETE), y compris `POST /api/auth/refresh`.
- Sur `401` : appeler `POST /api/auth/refresh` (une seule fois), puis rejouer la requête ; si le rafraîchissement échoue → page de connexion. Le rafraîchissement renvoie un nouveau `csrfToken`.
- Sur `403` avec le message « Vous devez d'abord choisir un nouveau mot de passe » : rediriger vers `/premiere-connexion` (utiliser `user.mustChangePassword` renvoyé par le login).
- Paiements : envoyer un en-tête `Idempotency-Key` (UUID généré à l'ouverture de l'assistant) pour éviter les doublons.
- Erreurs : `{ error: { code, message, details? } }`. Codes utiles : `UNIT_NOT_AVAILABLE`, `OVERPAYMENT`, `PLAN_OUTDATED`, `AMOUNT_EXCEEDS_SCHEDULE`, `RENT_CHANGE_AT_RENEWAL`, `IDENTIFIER_TAKEN`.
- Montants en entiers FCFA ; dates `AAAA-MM-JJ` à l'envoi, ISO complet en réponse.
- Les modes de paiement de l'API sont `CASH`, `TRANSFER`, `MOBILE_MONEY` (le front affiche Espèces / Virement / Mobile money).

## Déploiement : même site
Les cookies sont `SameSite=Strict`. En développement, `localhost:3000` (front) et `localhost:4000` (API) sont du même site : cela fonctionne. En production, utiliser deux sous-domaines d'un même domaine (`app.exemple.com`, `api.exemple.com`), `COOKIE_DOMAIN=.exemple.com`, `CORS_ORIGINS=https://app.exemple.com`.

## Correspondance écrans ↔ routes

| Écran du front | Routes |
|---|---|
| Connexion, première connexion | `POST /auth/login`, `POST /auth/change-password` |
| Mot de passe oublié / réinitialiser | `POST /auth/forgot`, `POST /auth/reset` ; codes de secours : `POST /auth/recover` |
| Mon compte | `GET /auth/me`, `POST /auth/change-password`, `POST /auth/backup-codes` |
| Tableau de bord (3 rôles) | `GET /dashboard` |
| Maisons / détail | `GET/POST /properties`, `GET/PATCH /properties/:id` |
| Unités, lot | `GET /units?propertyId=`, `POST /units`, `POST /units/bulk`, `PATCH /units/bulk`, `PATCH /units/:id` |
| Affectation d'agence, historique | `GET/POST /assignments`, `POST /assignments/:id/end` |
| Locataires (liste) | `GET /users?role=TENANT` + `GET /leases` |
| Ajouter un locataire (5 étapes) | `POST /leases` (nouveau locataire → renvoie `oneTimePassword` à afficher une fois) |
| Bilan d'un locataire (accordéons) | `GET /reports/tenant-ledger?tenantId=` (`&format=csv`) |
| Contrats, détail, échéancier, avance | `GET /leases`, `GET /leases/:id`, `GET /ledger/:leaseId` |
| Préavis, renouvellement, changement de loyer | `POST /leases/:id/notice`, `/renew`, `/rent-change` |
| Sortie, décompte, départ effectif | `GET /leases/:id/exit-preview?repairs=`, `POST /leases/:id/confirm-departure` |
| Historique d'un logement | `GET /occupancies?unitId=` |
| Assistant de paiement | `POST /payments` (`lines` ou `amount`, `record: true` pour l'agence) |
| Paiements (colonnes), confirmer / rejeter / annuler | `GET /payments?status=`, `POST /payments/:id/confirm`, `/reject`, `/reverse` |
| Signalements de paiement | `GET/POST /payments/reports`, `POST /payments/reports/:id/resolve` |
| Bilan mensuel d'une maison | `GET /reports/property-monthly?propertyId=` (`&format=csv`) |
| Rapports | `GET /reports/summary?from=&to=&propertyId=` (`&format=csv`) |
| Dépenses | `GET/POST /expenses`, `POST /expenses/:id/cancel` |
| Incidents, commentaires | `GET/POST /incidents`, `GET /incidents/:id`, `POST /incidents/:id/comments`, `PATCH /incidents/:id/status` |
| Annonces | `GET/POST /announcements` |
| Accès (agences, locataires), mots de passe | `GET/POST /users`, `POST /users/:id/reset-password`, `PATCH /users/:id/active` |
| Journal | `GET /audit` |
| Paramètres | `GET/PUT /settings` |
| Notifications | `GET /notifications`, `POST /notifications/read-all`, `POST /notifications/:id/read` |
| Envoi de fichiers | `POST /uploads/sign` puis envoi direct à Cloudinary |

## Ajustements attendus côté front
- Remplacer `src/lib/session.ts` (cookie de démonstration) par un client d'API qui suit les règles ci-dessus ; `middleware.ts` ne peut plus lire un cookie de rôle fictif : protéger les pages par `GET /auth/me` (ou par la présence du cookie `at` en déploiement même-site).
- Adapter les types : le front mock utilise `monthsLate`/`paidUntil` sous forme de texte ; l'API renvoie `overduePeriods` et des dates ISO. Les écrans « bouton de démonstration » sont à retirer.
- Les actions qui ne modifient aujourd'hui que l'état local (créer, confirmer, rejeter…) deviennent de vrais appels.
- Le front affiche des boutons pour des actions que l'API réserve au propriétaire (renouvellement, changement de loyer, départ effectif) : pour l'agence, masquer ou obtenir un 403 géré proprement.
