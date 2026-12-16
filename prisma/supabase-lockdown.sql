-- À exécuter UNE fois dans le « SQL Editor » de Supabase, APRÈS `npx prisma migrate deploy`.
-- But : Supabase expose par défaut une API publique sur vos tables. Ici, la base ne doit être atteignable QUE par le backend.
-- Ce script active la sécurité par ligne (sans aucune politique = tout est refusé) et retire tous les droits aux rôles publics
-- de Supabase (anon, authenticated). Le backend, qui se connecte avec le rôle propriétaire, n'est pas affecté.
-- Sans danger à relancer plusieurs fois. Sans effet (et sans erreur) sur un PostgreSQL ordinaire.
DO $$
DECLARE t record; r text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
    END IF;
  END LOOP;
END $$;
