-- Arrêtés (lot arretes-3, D-341 ; SPEC §12.7 point 11). Migration non destructive : création de tables seulement,
-- aucune donnée existante lue ni réécrite. Un arrêté est une photo figée : toutes les valeurs sont des copies, sans
-- clé étrangère vers projet, activité, utilisateur ou équipe (un projet, un utilisateur ou une équipe supprimé ensuite
-- reste dans l'arrêté). Seule la clé étrangère vers `arrete` existe, en ON DELETE CASCADE.
CREATE TABLE arrete (
  id serial PRIMARY KEY,
  nom text NOT NULL CHECK (nom = btrim(nom) AND char_length(nom) BETWEEN 1 AND 100),
  date_arrete date NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  auteur_id integer NOT NULL,
  auteur_nom text NOT NULL
);
CREATE UNIQUE INDEX arrete_auteur_nom_unique ON arrete (auteur_id, lower(nom));

CREATE TABLE arrete_projet (
  arrete_id integer NOT NULL REFERENCES arrete (id) ON DELETE CASCADE,
  projet_id integer NOT NULL,
  parent_id integer,
  code text NOT NULL,
  nom text NOT NULL,
  otp_effectif text,
  chef text,
  debut_planifie date,
  fin_planifiee date,
  clos boolean NOT NULL,
  non_recalcule boolean NOT NULL,
  PRIMARY KEY (arrete_id, projet_id)
);

CREATE TABLE arrete_activite (
  arrete_id integer NOT NULL REFERENCES arrete (id) ON DELETE CASCADE,
  element_id integer NOT NULL,
  projet_id integer NOT NULL,
  wbs text NOT NULL,
  nom text NOT NULL,
  otp_effectif text,
  debut_planifie date,
  fin_planifiee date,
  charge_vendue numeric(10, 2),
  PRIMARY KEY (arrete_id, element_id)
);

CREATE TABLE arrete_ressource (
  arrete_id integer NOT NULL REFERENCES arrete (id) ON DELETE CASCADE,
  ressource_id integer NOT NULL,
  nom text NOT NULL,
  actif boolean NOT NULL,
  equipe_id integer,
  equipe_nom text,
  taux numeric(12, 2),
  taux_source text CHECK (taux_source IN ('propre', 'equipe')),
  PRIMARY KEY (arrete_id, ressource_id)
);

CREATE TABLE arrete_disponible (
  arrete_id integer NOT NULL REFERENCES arrete (id) ON DELETE CASCADE,
  ressource_id integer NOT NULL,
  mois date NOT NULL,
  disponible numeric(8, 2) NOT NULL,
  PRIMARY KEY (arrete_id, ressource_id, mois)
);

CREATE TABLE arrete_ligne (
  arrete_id integer NOT NULL REFERENCES arrete (id) ON DELETE CASCADE,
  ressource_id integer NOT NULL,
  projet_id integer NOT NULL,
  element_id integer NOT NULL,
  mois date NOT NULL,
  realise numeric(8, 2) NOT NULL,
  realise_non_valide numeric(8, 2) NOT NULL,
  reste numeric(8, 2) NOT NULL,
  realise_cout numeric(12, 2) NOT NULL,
  realise_non_valide_cout numeric(12, 2) NOT NULL,
  reste_cout numeric(12, 2) NOT NULL,
  cout numeric(12, 2) NOT NULL,
  taux_manquant boolean NOT NULL,
  PRIMARY KEY (arrete_id, ressource_id, element_id, mois)
);
