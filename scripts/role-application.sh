#!/usr/bin/env bash
# Rôle PostgreSQL de l'application, non superutilisateur (SEC-5, D-371).
# Crée le rôle POSTGRES_APP_USER (LOGIN, NOSUPERUSER, NOCREATEDB, NOCREATEROLE) s'il n'existe pas, puis le
# rend propriétaire de la base PGDATABASE et de tous les objets de son schéma public (tables, dont
# schema_version, séquences, vues, fonctions, types). Ne supprime rien, ne modifie aucune donnée ; relancé, ne
# change rien (le mot de passe d'un rôle existant n'est pas touché).
# Connexion en superutilisateur par les variables libpq : PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE.
# Rôle : POSTGRES_APP_USER et POSTGRES_APP_PASSWORD, lus dans l'environnement (jamais en argument).
# Refus, sans rien changer : variable absente, rôle de connexion, rôle existant superutilisateur, avec CREATEDB,
# CREATEROLE, REPLICATION ou BYPASSRLS, ou sans LOGIN.
set -euo pipefail

: "${POSTGRES_APP_USER:?POSTGRES_APP_USER est requis (nom du rôle de l’application)}"
: "${POSTGRES_APP_PASSWORD:?POSTGRES_APP_PASSWORD est requis (mot de passe du rôle de l’application)}"
: "${PGDATABASE:?PGDATABASE est requis (base de l’application)}"

# Session du superutilisateur dans une base qui appartient au compte limité (D-506) : seules les fonctions de
# pg_catalog sont résolues (SEC-182), aucun mot de passe dans le journal du serveur (SEC-184), aucune attente de
# verrou sans fin (SEC-187). Ces options passent avant celles posées par ALTER DATABASE.
export PGOPTIONS="-c search_path=pg_catalog -c default_transaction_read_only=off -c lock_timeout=10s -c log_statement=none -c log_min_error_statement=panic -c log_min_duration_statement=-1"

psql --no-psqlrc --quiet <<'SQL'
\set ON_ERROR_STOP on
\getenv role_app POSTGRES_APP_USER
\getenv mdp_app POSTGRES_APP_PASSWORD
SELECT set_config('planersource.role_app', :'role_app', false) \gset

DO $$
DECLARE
  r text := current_setting('planersource.role_app');
  e record;
BEGIN
  IF r = current_user THEN
    RAISE EXCEPTION 'Refus : % est le rôle de connexion (superutilisateur) ; choisir un autre nom', r;
  END IF;
  SELECT * INTO e FROM pg_roles WHERE rolname = r;
  IF FOUND AND (e.rolsuper OR e.rolcreatedb OR e.rolcreaterole OR e.rolreplication OR e.rolbypassrls) THEN
    RAISE EXCEPTION 'Refus : le rôle % existe avec des droits étendus (SUPERUSER, CREATEDB, CREATEROLE, REPLICATION ou BYPASSRLS) ; rien n''est changé', r;
  END IF;
  IF FOUND AND NOT e.rolcanlogin THEN
    RAISE EXCEPTION 'Refus : le rôle % existe sans LOGIN ; rien n''est changé', r;
  END IF;
END
$$;

SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'role_app') AS creer \gset
\if :creer
CREATE ROLE :"role_app" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'mdp_app';
\echo Rôle :role_app créé.
\else
\echo Rôle :role_app déjà présent, mot de passe inchangé.
\endif

DO $$
DECLARE
  r text := current_setting('planersource.role_app');
  o record;
  n integer := 0;
BEGIN
  IF (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()) <> r THEN
    EXECUTE format('ALTER DATABASE %I OWNER TO %I', current_database(), r);
  END IF;
  -- Schéma public : à pg_database_owner (défaut de PostgreSQL 15 et suivants), il suit déjà la base.
  IF (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = 'public')
     NOT IN ('pg_database_owner', r) THEN
    EXECUTE format('ALTER SCHEMA public OWNER TO %I', r);
  END IF;
  -- Tables, vues, tables étrangères : leurs index et les séquences qui leur sont liées suivent.
  FOR o IN SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
            WHERE s.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'c')
              AND pg_get_userbyid(c.relowner) <> r LOOP
    EXECUTE format('ALTER %s public.%I OWNER TO %I',
      CASE o.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW'
        WHEN 'f' THEN 'FOREIGN TABLE' WHEN 'c' THEN 'TYPE' ELSE 'TABLE' END, o.relname, r);
    n := n + 1;
  END LOOP;
  -- Séquences indépendantes (après les tables, qui emportent les leurs).
  FOR o IN SELECT c.relname FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
            WHERE s.nspname = 'public' AND c.relkind = 'S' AND pg_get_userbyid(c.relowner) <> r LOOP
    EXECUTE format('ALTER SEQUENCE public.%I OWNER TO %I', o.relname, r);
    n := n + 1;
  END LOOP;
  FOR o IN SELECT p.oid::regprocedure AS signature, p.prokind FROM pg_proc p
             JOIN pg_namespace s ON s.oid = p.pronamespace
            WHERE s.nspname = 'public' AND pg_get_userbyid(p.proowner) <> r LOOP
    EXECUTE format('ALTER %s %s OWNER TO %I',
      CASE o.prokind WHEN 'p' THEN 'PROCEDURE' WHEN 'a' THEN 'AGGREGATE' ELSE 'FUNCTION' END,
      o.signature, r);
    n := n + 1;
  END LOOP;
  -- Types énumérés, domaines et intervalles (les types de lignes suivent leurs tables).
  FOR o IN SELECT t.typname, t.typtype FROM pg_type t JOIN pg_namespace s ON s.oid = t.typnamespace
            WHERE s.nspname = 'public' AND t.typtype IN ('e', 'd', 'r')
              AND pg_get_userbyid(t.typowner) <> r LOOP
    EXECUTE format('ALTER %s public.%I OWNER TO %I',
      CASE o.typtype WHEN 'd' THEN 'DOMAIN' ELSE 'TYPE' END, o.typname, r);
    n := n + 1;
  END LOOP;
  RAISE NOTICE 'Base % : propriétaire %, % objet(s) transféré(s).', current_database(), r, n;
END
$$;
SQL
