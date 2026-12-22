-- Lot champs-libres (D-497 ; SPEC §3 « Champs libres d'une personne »).
-- Champs définis par l'administrateur et valeur par personne (données personnelles, lues par l'administrateur seul) ;
-- entité d'historique `champ_libre` (les champs, jamais une valeur). Aucune donnée existante modifiée ni supprimée.
CREATE TABLE champ_libre (
  id serial PRIMARY KEY,
  nom text NOT NULL CONSTRAINT champ_libre_nom_longueur CHECK (char_length(nom) BETWEEN 1 AND 100)
);

CREATE UNIQUE INDEX champ_libre_nom_unique ON champ_libre (lower(nom));

CREATE TABLE valeur_champ_libre (
  champ_id integer NOT NULL REFERENCES champ_libre (id) ON DELETE CASCADE,
  utilisateur_id integer NOT NULL REFERENCES utilisateur (id) ON DELETE CASCADE,
  valeur text NOT NULL CONSTRAINT valeur_champ_libre_longueur CHECK (char_length(valeur) BETWEEN 1 AND 500),
  PRIMARY KEY (utilisateur_id, champ_id)
);

CREATE INDEX valeur_champ_libre_champ ON valeur_champ_libre (champ_id);

ALTER TABLE historique DROP CONSTRAINT historique_entite_check;
ALTER TABLE historique ADD CONSTRAINT historique_entite_check CHECK (
  entite IN ('projet', 'affectation', 'activite', 'jalon', 'dependance', 'assignation', 'calendrier', 'taux',
             'taux_equipe', 'absence', 'utilisateur', 'parametres', 'efficacite', 'situation', 'champ_libre')
);
