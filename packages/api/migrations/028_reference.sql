-- Lot reference (D-325 ; SPEC §7 « Planning de référence et écarts (reference, D-325) », points 1 à 3).
-- Versions de référence d'un projet, figées. Tables nouvelles, aucune donnée existante modifiée ni supprimée.
-- Suppression en cascade depuis `reference` seulement ; un projet supprimé emporte ses versions. Auteur, ressources,
-- éléments et sous-projets sont copiés (identifiant et texte), sans clé étrangère : ni la suppression d'un élément,
-- d'un sous-projet ou d'un utilisateur, ni celle d'une ressource n'est bloquée ni ne modifie une version.
CREATE TABLE reference (
  id serial PRIMARY KEY,
  projet_id integer NOT NULL REFERENCES projet (id) ON DELETE CASCADE,
  nom text NOT NULL CHECK (btrim(nom) <> '' AND char_length(nom) <= 100),
  cree_le timestamptz NOT NULL DEFAULT now(),
  auteur_id integer NOT NULL,
  auteur_nom text NOT NULL
);

CREATE UNIQUE INDEX reference_nom_unique ON reference (projet_id, lower(nom));

CREATE TABLE reference_element (
  reference_id integer NOT NULL REFERENCES reference (id) ON DELETE CASCADE,
  element_id integer NOT NULL,
  parent_id integer,
  projet_id integer NOT NULL,
  projet_code text NOT NULL,
  projet_nom text NOT NULL,
  -- rang du projet dans le parcours en profondeur de l'arborescence couverte (1 = projet de la version)
  projet_rang integer NOT NULL,
  wbs text NOT NULL,
  nom text NOT NULL,
  type text NOT NULL CHECK (type IN ('activite', 'jalon')),
  debut date,
  fin date,
  PRIMARY KEY (reference_id, element_id)
);

CREATE TABLE reference_assignation (
  reference_id integer NOT NULL REFERENCES reference (id) ON DELETE CASCADE,
  element_id integer NOT NULL,
  ressource_id integer NOT NULL,
  ressource_nom text NOT NULL,
  charge numeric(8, 2) NOT NULL,
  PRIMARY KEY (reference_id, element_id, ressource_id)
);
