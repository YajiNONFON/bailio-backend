# Utiliser Supabase comme base de données

**Rôle de chacun** (pour lever toute ambiguïté) :
- **Supabase** = le serveur PostgreSQL hébergé : c'est là que les données sont stockées.
- **Prisma** = une bibliothèque *dans le backend* qui envoie les requêtes à cette base.
- Le backend se connecte à Supabase par **une seule adresse : `DATABASE_URL`** (dans le fichier `.env`). Il n'y a donc pas de « paquet Supabase » dans le code, et c'est voulu : on n'utilise de Supabase que la base de données (pas son système de comptes, pas son stockage, pas son API). Le seul fichier qui ouvre la connexion est `src/shared/db.ts`.

Conséquence : changer d'hébergeur plus tard (Render, etc.) = changer cette adresse, sans toucher au code.

## Étapes (une seule fois)

### 1. Créer le projet
Sur supabase.com : *New project*. Choisir une région proche de vos utilisateurs. **Notez le « Database password »** (choisissez-en un sans caractères spéciaux comme `@ : / # ?`, sinon il faudra les encoder dans l'adresse).

### 2. Récupérer l'adresse de connexion
Bouton **Connect** (en haut du tableau de bord Supabase) → choisir **Session pooler** → copier l'adresse. Elle ressemble à :
```
postgresql://postgres.xxxxxxxx:[YOUR-PASSWORD]@aws-0-eu-west-3.pooler.supabase.com:5432/postgres
```
Remplacez `[YOUR-PASSWORD]` par votre mot de passe. Pourquoi le *Session pooler* : la « connexion directe » de Supabase n'est souvent accessible qu'en IPv6 (beaucoup de réseaux ne l'ont pas) ; le *Transaction pooler* (port 6543) n'a pas été éprouvé avec ce projet. *(Les intitulés de l'interface Supabase évoluent : cherchez « connection string » si besoin.)*

### 3. Renseigner `backend/.env`
```
DATABASE_URL=postgresql://postgres.xxxxxxxx:VotreMotDePasse@aws-0-eu-west-3.pooler.supabase.com:5432/postgres
DATABASE_SSL=no-verify
JWT_SECRET=...(valeur aléatoire de 32+ caractères)
```
`DATABASE_SSL=no-verify` : la connexion est chiffrée mais le certificat du serveur n'est pas vérifié. Suffisant pour une démo. Pour une installation client, faites mieux : *Project Settings → Database → SSL Configuration → Download certificate*, enregistrez le fichier dans `backend/` (ex. `supabase-ca.crt`) et mettez `DATABASE_CA_FILE=./supabase-ca.crt` à la place de la ligne `DATABASE_SSL`.

### 4. Créer les tables
```bash
cd backend
npx prisma migrate deploy
```
Attendu : *« All migrations have been successfully applied »*. Si une erreur de certificat s'affiche à cette étape, ajoutez temporairement `?sslmode=require&sslaccept=accept_invalid_certs` à la fin de `DATABASE_URL` pour cette seule commande (option de l'outil Prisma, non testée ici avec Supabase).

### 5. Créer le compte propriétaire
Ajoutez à `.env` (avec vos valeurs) :
```
OWNER_IDENTIFIER=mamadou
OWNER_NAME=Mamadou Diallo
OWNER_EMAIL=vous@exemple.com
OWNER_PASSWORD=UnMotDePasse2026
```
puis `npm run db:seed`. **Notez les 8 codes de secours** (affichés une seule fois), puis **supprimez la ligne `OWNER_PASSWORD`** de `.env`.

### 6. Verrouiller la base (important pour la sécurité)
Par défaut, Supabase expose une API publique sur vos tables. Ici, la base ne doit être atteignable **que par le backend**.
1. Dans Supabase : **SQL Editor** → *New query*.
2. Collez le contenu de `backend/prisma/supabase-lockdown.sql` → **Run**.
3. Vérifiez : *Table Editor* → chaque table affiche « RLS enabled » ; les rôles publics (`anon`, `authenticated`) n'ont plus aucun droit.
Le script est sans danger à relancer, et le backend n'est pas affecté (il se connecte avec le rôle propriétaire de la base). Vous pouvez aussi désactiver l'API de données dans les réglages du projet.

### 7. Vérifier
```bash
npm run dev                                    # → http://localhost:4000/health  doit répondre {"status":"ok"}
OWNER_IDENTIFIER=mamadou OWNER_PASSWORD='UnMotDePasse2026' npm run smoke -- --yes
```
Le deuxième ordre déroule un scénario complet et crée des données de test : voir `TESTER.md`. Vous verrez ensuite les tables remplies dans Supabase → *Table Editor*.

## À savoir
- **Offre gratuite** : le projet est mis en pause après environ une semaine d'inactivité, et il n'y a pas de sauvegardes téléchargeables. Pour une démo : faire appeler `GET /health` régulièrement (il exécute une vraie requête). Pour un client : offre payante.
- **Jamais** `DATABASE_URL` ni `JWT_SECRET` dans GitHub, dans le front ou dans une capture d'écran. Le fichier `.env` est déjà ignoré par Git (vérifier : `git check-ignore -v .env`).
- Les tests automatiques (`npm test`) **détruisent et recréent leur propre base** : ne les pointez jamais vers Supabase (ils utilisent une base locale séparée, voir `TESTER.md`).
