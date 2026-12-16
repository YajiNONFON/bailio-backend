# Comment l'application fonctionne

Ce document décrit le comportement réel du backend, flux par flux. Chaque règle citée est couverte par un test automatique (dossier `tests/` de chaque module).

## 1. Acteurs et comptes
Une installation est **dédiée à un seul propriétaire** (pas d'inscription publique).

| Rôle | Comment le compte naît | Ce qu'il voit |
|---|---|---|
| **Propriétaire** | Créé à l'installation par `npm run db:seed`, qui affiche 8 codes de secours une seule fois | Tout |
| **Agence** | Créée par le propriétaire (module `users`) | Uniquement les maisons dont l'affectation est **active** |
| **Locataire** | Créé par le propriétaire ou l'agence en créant un contrat (ou via `users`) | Uniquement ses propres contrats, paiements, incidents |

Les droits sont relus **en base à chaque requête** : désactiver un compte ou retirer une agence prend effet immédiatement, même avec un jeton encore valide.

### Mots de passe
- **Agence / locataire** : le propriétaire obtient un **mot de passe à usage unique** (10 caractères, affiché une seule fois, valable 72 h). À la première connexion, seules les routes « changer le mot de passe », « moi » et « déconnexion » sont accessibles jusqu'à ce que l'utilisateur choisisse le sien. Mot de passe oublié : le propriétaire en génère un nouveau (`POST /api/users/:id/reset-password`), ce qui déconnecte l'utilisateur.
- **Propriétaire**, sans intervention du développeur : changement depuis son compte ; « mot de passe oublié » par lien e-mail (30 min, usage unique) ; **codes de secours** (usage unique chacun) si l'e-mail est perdu ; régénération des codes (mot de passe exigé).
- Règle : 8 à 128 caractères, au moins une lettre et un chiffre, différent de l'identifiant et de l'ancien mot de passe.

## 2. Structure : maisons, unités, agences
- **Maison** : nom, type, adresse, règles par défaut (jour d'échéance, mois d'avance, tolérance de retard).
- **Unité** : numéro unique dans la maison, type, loyer, mois d'avance, caution, frais fixes (eau, électricité…). Création et modification **en lot** (tout ou rien). Le statut `OCCUPEE`/`DEPART_EN_COURS` n'est jamais posé à la main : il vient du contrat.
- **Affectation d'agence** : une agence active par maison, avec date de début et de fin. Le retrait est immédiat ; l'historique reste ; une réaffectation crée une nouvelle période.

## 3. Contrat et échéancier
**Création** (propriétaire, ou agence sur ses maisons) : choisir une unité **libre**, un locataire (existant ou nouveau), la date d'entrée, la périodicité (mensuelle, trimestrielle, semestrielle, annuelle) et, facultativement, le jour d'échéance.
- Si le jour d'échéance n'est pas indiqué dans le contrat, celui de la **maison** s'applique ; s'il est explicitement `null`, l'échéance suit la **date d'entrée** (entré le 16 → chaque 16). Avec un jour fixé (ex. le 5), l'échéance est le premier 5 qui suit le début de période.
- Loyer, frais, avance (par défaut loyer × mois d'avance) et caution viennent de l'unité, modifiables à la création. Les conditions d'entrée sont enregistrées **comme payées** au registre, sauf si `entryPaid: false`.
- Un contrat annuel a une date de fin (par défaut entrée + 12 mois − 1 jour).
- Une périodicité désactivée dans les paramètres est refusée.
- La base garantit **un seul contrat non clôturé par unité**.

**Échéancier** : une échéance par période, ancrée sur la date d'entrée (le 31 janvier donne le 28 février puis le 31 mars). Chaque échéance contient une ligne **Loyer** et **une ligne par frais**, toujours séparées : payer le loyer seul ne le rend jamais impayé à cause des frais. Pour une période de 3, 6 ou 12 mois, loyer et frais sont multipliés. Les échéances sont créées à la demande (période en cours + suivante).

**Historique des conditions** (`LeaseTerm`) : jamais écrasé.
- **Changement de loyer** (propriétaire) : jamais rétroactif. Contrat sans fin : il s'applique à la **période suivante** (le mois commencé garde l'ancien loyer). Contrat à durée déterminée : refusé, le loyer change **au renouvellement**. Les échéances futures non payées sont régénérées ; une échéance déjà (même partiellement) payée n'est jamais réécrite.
- **Renouvellement / prolongation** (propriétaire) : ajoute une période de conditions au **même** contrat (jamais deux contrats actifs), avec éventuellement un nouveau loyer.
- **Contrat échu, locataire présent** : le contrat reste actif et est signalé (`expiredStillOccupied`) ; rien n'est décidé automatiquement.

## 4. Paiements
1. **Déclaration** (locataire, agence ou propriétaire) : soit des **lignes choisies** (avec montant par ligne, pour un paiement partiel), soit un **montant seul**. Un montant seul est réparti sur les échéances les plus anciennes, le loyer avant les frais, ce qui règle plusieurs mois d'un coup (« payé jusqu'au… ») ; si le montant dépasse l'échéancier existant, les échéances suivantes sont créées (jusqu'à 24 périodes). Un paiement déclaré **ne change aucun solde**.
2. **Confirmation** (propriétaire ou agence affectée) : en une transaction, le système verrouille le contrat, **revérifie** le plan contre les soldes actuels, attribue un **reçu numéroté** (`R-2026-00001`), crée les affectations aux lignes et l'écriture `PAYMENT` au registre. Si les soldes ont changé entre-temps (autre paiement sur la même ligne), la confirmation est refusée (`PLAN_OUTDATED`) : aucun double paiement possible.
3. **Encaissement par l'agence** : l'agence peut **enregistrer et confirmer en une seule étape** (`record: true`). Le propriétaire est notifié immédiatement et voit le rôle du confirmateur ; il n'y a pas de seconde validation obligatoire. Le reversement entre l'agence et le propriétaire est **hors périmètre**.
4. **Rejet** (avec motif) d'un paiement en attente. **Annulation** d'un paiement confirmé (propriétaire, avec motif) : écritures **inverses** (affectations négatives, écriture `REVERSAL`) ; rien n'est effacé.
5. **Idempotence** : l'en-tête `Idempotency-Key` évite les doublons (même clé → même paiement renvoyé, code 200).
6. **Notifications** : tout événement financier est envoyé en même temps au locataire, au propriétaire et à l'agence concernée.
7. **Signalement du locataire** (« j'ai payé mais ce n'est pas enregistré ») : crée un signalement visible du propriétaire et de l'agence. Il n'est **jamais** converti automatiquement en paiement et ne modifie aucun solde ; un gestionnaire le clôture après vérification.

## 5. Avance, caution et sortie
- **Avance** : inscrite au registre à l'entrée (`ADVANCE_IN`), **jamais prélevée pendant le bail**. Les impayés restent des impayés.
- **Projection** (affichée au locataire) : avance reçue − impayés constatés. C'est une **estimation**, pas un solde (exemple : 150 000 reçus, 100 000 d'impayés → projection 50 000, avance enregistrée toujours 150 000).
- **Préavis** (propriétaire ou agence) : le contrat passe en « fin en cours », l'unité en « départ en cours » (elle reste occupée).
- **Décompte de sortie** (aperçu à tout moment, définitif à la confirmation) : avance − (loyers impayés + frais impayés échus à la date de départ) ; si positif, le propriétaire rend la différence, sinon le locataire doit le complément. Caution − remise en état (saisie par le propriétaire).
- **Départ effectif** (propriétaire seul) : en une transaction — décompte enregistré, écritures de sortie au registre, contrat **clôturé**, occupation datée, échéances futures annulées, unité **libérée**, compte du locataire désactivé s'il n'a pas d'autre contrat ouvert. Aucune donnée n'est supprimée ; l'unité peut être relouée.
- Fin administrative ≠ libération physique : une unité n'est « libre » qu'après la confirmation du départ.

## 6. Autres modules
- **Incidents** : le locataire signale (catégorie, description, urgence) sur son logement ; commentaires **datés et non modifiables** (verrouillés en base) de chaque côté ; seuls les gestionnaires changent le statut ; chacun est notifié des mises à jour.
- **Annonces** : un gestionnaire écrit à toutes les unités d'une maison ; les locataires concernés sont notifiés.
- **Dépenses** (propriétaire seul) : maison, unité facultative, catégorie, montant, justificatif (URL https). Une dépense erronée est **annulée avec motif**, jamais supprimée.
- **Notifications** : strictement personnelles, lisibles puis marquées lues.
- **Paramètres** : nom, couleur, devise, vocabulaire, périodicités actives (appliquées), modules, notifications… lisibles par tous, modifiables par le propriétaire.
- **Journal d'audit** : connexions (réussies et échouées), paiements, changements de loyer, retraits d'agence, etc. Jamais de mot de passe ni de jeton ; lecture réservée au propriétaire.
- **Fichiers** : le serveur ne reçoit jamais de fichier ; il signe un envoi direct vers Cloudinary (`POST /api/uploads/sign`).

## 7. Rapports et tableaux de bord
- **Bilan par locataire** : une ligne par échéance (loyer, frais, total, payé, reste, statut `PAID`/`PARTIAL`/`LATE`/`UPCOMING`, date de règlement, mode, reçu).
- **Bilan mensuel d'une maison** : pour chaque mois, chaque locataire, avec totaux.
- **Synthèse** : attendu, loyers encaissés, frais encaissés, impayés, dépenses, résultat (= loyers + frais encaissés − dépenses), par maison et par période. **Avances et cautions sont toujours présentées à part, hors revenus** ; l'agence ne voit pas les dépenses du propriétaire. Base de calcul : date d'**échéance** des périodes.
- **Exports** : CSV (compatible Excel), avec neutralisation des formules (`=`, `+`, `-`, `@`).
- **Tableaux de bord** : propriétaire et agence (indicateurs, trésorerie sur 12 mois par date d'opération, retards, échéances, avances/cautions hors revenus), locataire (ses logements, prochaine échéance, projection d'avance, derniers paiements). Chacun est calculé uniquement sur le périmètre de l'utilisateur.
