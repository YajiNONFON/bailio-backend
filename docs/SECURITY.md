# Bilan de sécurité

Pour chaque risque : la mesure, et le test qui la prouve. « Limite » = ce qui n'est pas couvert (voir aussi la fin du document).

## 1. Exposition de la base de données
| Risque | Mesure | Preuve |
|---|---|---|
| Le front ou un tiers atteint la base | Seul le backend détient `DATABASE_URL` ; aucun client de base côté front ; aucune fonctionnalité Supabase utilisée | Architecture ; README (désactiver l'API REST publique de Supabase, RLS sans politique) |
| Injection SQL | Requêtes paramétrées (Prisma) ; seules requêtes brutes : verrous `FOR UPDATE` et `nextval`, avec paramètres liés | `security.test.ts` « résiste aux tentatives d'injection SQL » |
| Falsification de l'historique financier | Triggers PostgreSQL : registre, affectations, journal d'audit, commentaires d'incidents en ajout seul | `payments-flow.test.ts` « la base refuse toute modification ou suppression… » (en SQL direct) |
| Données incohérentes | Contraintes `CHECK`, clés étrangères `RESTRICT`, index uniques partiels (1 contrat ouvert/unité, 1 agence active/maison) | `payments-flow.test.ts`, `schema.test.ts` |

**À faire côté hébergeur** (non vérifiable depuis le code) : sur Supabase, désactiver l'API REST publique et conserver la RLS activée ; exiger SSL ; sauvegardes (plan payant) ; ne jamais exposer la `service_role key` (elle n'est pas utilisée).

## 2. Authentification et sessions
| Risque | Mesure | Preuve |
|---|---|---|
| Vol de jeton par script (XSS) | Jetons en cookies `httpOnly`, `SameSite=Strict`, `Secure` en production ; jeton d'accès 15 min ; rafraîchissement limité au chemin `/api/auth` | `auth.test.ts` « pose des cookies httpOnly… » |
| Vol du jeton de rafraîchissement | Rotation à chaque usage ; **réutilisation détectée → toute la famille de sessions révoquée** | `auth.test.ts` « fait tourner… et détecte sa réutilisation » |
| Mots de passe en clair | argon2id (paramètres OWASP) ; jamais journalisés (masquage des logs) ; jamais renvoyés | `auth.test.ts`, test des logs d'audit |
| Force brute | Verrouillage après 5 échecs (15 min) + limitation de débit par IP ; messages identiques (compte inexistant / mauvais mot de passe / verrouillé) ; hash factice pour égaliser le temps de réponse | `auth.test.ts` « verrouille… », « répond de la même façon… » |
| Compte désactivé encore utilisé | Utilisateur rechargé à chaque requête ; sessions révoquées à la désactivation | `auth.test.ts` « un jeton valide d'un utilisateur désactivé est refusé aussitôt » |
| Mot de passe temporaire laissé en place | Expire à 72 h ; seules « changer le mot de passe / moi / déconnexion » sont accessibles tant qu'il n'est pas remplacé | `auth.test.ts` « première connexion » |
| Détournement de la réinitialisation | Lien aléatoire haché en base, 30 min, usage unique, réponse identique que l'adresse existe ou non, réservé au propriétaire, sessions révoquées après usage | `auth.test.ts` « mot de passe oublié » |
| Perte d'accès du propriétaire | 8 codes de secours hachés, usage unique, régénération avec mot de passe | `auth.test.ts` « codes de secours » |

## 3. Requêtes intersites (CSRF) et navigateur
| Risque | Mesure | Preuve |
|---|---|---|
| CSRF | `SameSite=Strict` + contrôle de l'en-tête `Origin` + **jeton en double soumission** exigé sur toute écriture authentifiée (y compris le rafraîchissement) | `auth.test.ts` « protection CSRF et origine », « le rafraîchissement exige aussi le jeton CSRF » |
| Origines étrangères | CORS : liste blanche exacte, `credentials` seulement pour elle | `security.test.ts` « CORS… » |
| Clickjacking, MIME sniffing, fuite d'information | `helmet` : CSP `default-src 'none'`, `frame-ancestors 'none'`, `nosniff`, HSTS en production ; `X-Powered-By` retiré | `security.test.ts` « envoie les en-têtes de sécurité… » |

## 4. Autorisation
| Risque | Mesure | Preuve |
|---|---|---|
| Route oubliée sans garde | Test qui **relit le code de toutes les routes** et exige un 401 sans session sur chacune (hors liste blanche d'authentification) | `security.test.ts` « aucune route sans garde » (67 routes) |
| Élévation de privilège | Garde de rôle **sur la route** (avant la validation du corps) **et** dans le service | `security.test.ts` « matrice des rôles » |
| Accès à la ressource d'un autre (IDOR) | Périmètre appliqué à chaque requête ; hors périmètre → **404** (n'indique pas l'existence) | `security.test.ts` « IDOR » ; `leases-flow`, `payments-flow`, `structure`, `incidents-flow` |
| Agence retirée qui garde l'accès | Périmètre relu en base à chaque requête | `payments-flow.test.ts`, `leases-flow.test.ts`, `structure.test.ts` (retrait immédiat) |
| Attribution de masse (champs en trop) | Tous les schémas Zod sont `.strict()` | `security.test.ts`, `leases-flow.test.ts` |

## 5. Intégrité financière
| Risque | Mesure | Preuve |
|---|---|---|
| Double paiement (double clic, rejeu) | Clé d'idempotence ; verrou du contrat et revalidation du plan à la confirmation | `payments-flow.test.ts` (idempotence, confirmations simultanées, deux paiements sur une ligne) |
| Paiement d'une ligne d'un autre contrat | Les lignes sont vérifiées contre les lignes dues **de ce contrat** | `payments-flow.test.ts` « ligne d'un autre contrat » |
| Surpaiement, montants négatifs, dates futures | Validation du plan et du DTO | `payments-flow.test.ts` |
| Le locataire s'auto-confirme | Rôle exigé sur la route + dans le service | `payments-flow.test.ts` « droits sur les paiements » |
| Solde modifié à la main | Aucun solde stocké ; tout est recalculé des affectations | `snapshot.test.ts` |

## 6. Entrées, sorties, exploitation
| Risque | Mesure | Preuve |
|---|---|---|
| Entrées malformées | Validation Zod de toute entrée ; une règle de validation qui lève une exception devient un 400, jamais un 500 | tests de validation de chaque module |
| Corps volumineux / JSON invalide | Limite 100 Ko ; 413 / 400 propres | `security.test.ts` |
| Fuite d'informations dans les erreurs | 500 générique + identifiant de requête ; aucun SQL ni trace | `security.test.ts` « les erreurs serveur ne divulguent rien » |
| Injection de formules dans Excel | Cellules commençant par `= + - @` neutralisées dans les exports CSV | `ledger-rows.test.ts`, `reports-flow.test.ts` |
| Pièces jointes dangereuses | Le serveur ne reçoit aucun fichier ; envoi direct signé ; URL de justificatif en `https` obligatoire ; dossiers de stockage en liste fermée | `security.test.ts` « envois de fichiers », `incidents-flow.test.ts` |
| Traçabilité | Journal d'audit en ajout seul (connexions, échecs, paiements, retraits d'agence…), sans secret | `incidents-flow.test.ts`, `auth.test.ts` |
| Dépendances vulnérables | `npm audit` dans la CI (`scripts/audit-gate.mjs`) ; Dependabot | voir ci-dessous |

## 7. Limites connues (à connaître, pas à cacher)
1. **Limitation de débit en mémoire** : correcte pour un seul processus ; plusieurs instances demandent un magasin partagé (Redis).
2. **Pas de double authentification (2FA)**, pas de journal des sessions actives consultable.
3. **E-mails** : seul le flux de mot de passe envoie des e-mails ; le fournisseur Resend est écrit mais **n'a pas été éprouvé avec un vrai compte** (le mode console est le défaut).
4. **Une vulnérabilité connue et acceptée** : `effect` (ReDoS) tiré par l'outil en ligne de commande de Prisma ; il n'est jamais chargé par le serveur. Documentée dans `scripts/audit-gate.mjs`, à supprimer dès qu'une version corrigée de Prisma sort. Une seconde (Zod, consommation mémoire) a été corrigée en passant à Zod 4.
5. **Cloudinary** : la signature est testée, mais **aucun envoi réel** n'a été fait ; aucune analyse antivirus ni vérification du contenu des fichiers.
6. **Connexion Supabase réelle non testée** (aucun accès depuis l'environnement de développement) : tout a été testé sur PostgreSQL 16.
7. **Réseau** : le déploiement doit placer l'API derrière HTTPS ; front et API doivent partager le même domaine parent (cookies `SameSite=Strict`).
8. Pas de pagination sur la plupart des listes (plafonds : 500 paiements, 300 incidents…).
9. Revue par un expert en sécurité et test d'intrusion **recommandés avant la mise en production chez un client** ; ce document n'en tient pas lieu.
