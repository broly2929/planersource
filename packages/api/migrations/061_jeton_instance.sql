-- Lot interco-1 (D-533 ; SPEC §14 point 1) : jetons donnés à d'autres instances et projets qu'ils ouvrent.
-- Seule l'empreinte du jeton est gardée. Aucune donnée existante modifiée ni supprimée.
CREATE TABLE jeton_instance (
  id serial PRIMARY KEY,
  nom text NOT NULL CONSTRAINT jeton_instance_nom_longueur CHECK (char_length(nom) BETWEEN 1 AND 100),
  jeton_hash text NOT NULL UNIQUE,
  expire_le date NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  dernier_usage timestamptz
);

CREATE TABLE jeton_instance_projet (
  jeton_id integer NOT NULL REFERENCES jeton_instance (id) ON DELETE CASCADE,
  projet_id integer NOT NULL REFERENCES projet (id) ON DELETE CASCADE,
  PRIMARY KEY (jeton_id, projet_id)
);

CREATE INDEX jeton_instance_projet_projet ON jeton_instance_projet (projet_id);

ALTER TABLE historique DROP CONSTRAINT historique_entite_check;
ALTER TABLE historique ADD CONSTRAINT historique_entite_check CHECK (
  entite IN ('projet', 'affectation', 'activite', 'jalon', 'dependance', 'assignation', 'calendrier', 'taux',
             'taux_equipe', 'absence', 'utilisateur', 'parametres', 'efficacite', 'situation', 'champ_libre',
             'jeton_instance')
);
