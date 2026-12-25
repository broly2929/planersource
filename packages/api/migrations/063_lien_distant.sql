-- Lots interco-3 et interco-4 (D-535, D-536 ; SPEC §14 points 5 et 6) : liens d'un élément vers un jalon ou un projet
-- d'une autre instance. Aucune donnée existante modifiée ni supprimée.
CREATE TABLE lien_distant (
  id serial PRIMARY KEY,
  element_id integer NOT NULL REFERENCES element (id) ON DELETE CASCADE,
  nature text NOT NULL CONSTRAINT lien_distant_nature CHECK (nature IN ('jalon', 'projet')),
  instance_id integer NOT NULL REFERENCES instance_distante (id) ON DELETE RESTRICT,
  distant_id integer NOT NULL CONSTRAINT lien_distant_identifiant CHECK (distant_id > 0),
  delai integer NOT NULL DEFAULT 0 CONSTRAINT lien_distant_delai CHECK (delai BETWEEN -3650 AND 3650),
  drapeaux text[] NOT NULL DEFAULT '{}',
  CONSTRAINT lien_distant_unique UNIQUE (element_id, nature, instance_id, distant_id),
  CONSTRAINT lien_distant_delai_projet CHECK (nature = 'jalon' OR delai = 0)
);

CREATE INDEX lien_distant_instance ON lien_distant (instance_id);
-- un seul projet distant par activité, un projet distant relié une seule fois
CREATE UNIQUE INDEX lien_distant_projet_par_element ON lien_distant (element_id) WHERE nature = 'projet';
CREATE UNIQUE INDEX lien_distant_projet_unique ON lien_distant (instance_id, distant_id) WHERE nature = 'projet';

ALTER TABLE historique DROP CONSTRAINT historique_entite_check;
ALTER TABLE historique ADD CONSTRAINT historique_entite_check CHECK (
  entite IN ('projet', 'affectation', 'activite', 'jalon', 'dependance', 'assignation', 'calendrier', 'taux',
             'taux_equipe', 'absence', 'utilisateur', 'parametres', 'efficacite', 'situation', 'champ_libre',
             'jeton_instance', 'instance_distante', 'lien_distant')
);
