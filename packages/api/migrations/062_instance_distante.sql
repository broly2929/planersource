-- Lot interco-2 (D-534 ; SPEC §14 points 3 et 4) : instances lues et dernière copie. Le jeton est chiffré par
-- l'application. Aucune donnée existante modifiée ni supprimée.
CREATE TABLE instance_distante (
  id serial PRIMARY KEY,
  nom text NOT NULL CONSTRAINT instance_distante_nom_longueur CHECK (char_length(nom) BETWEEN 1 AND 100),
  adresse text NOT NULL CONSTRAINT instance_distante_adresse_https CHECK (adresse LIKE 'https://%'),
  jeton_chiffre text NOT NULL,
  copie jsonb,
  lue_le timestamptz,
  tentee_le timestamptz,
  erreur text
);

CREATE UNIQUE INDEX instance_distante_nom_unique ON instance_distante (lower(nom));

ALTER TABLE historique DROP CONSTRAINT historique_entite_check;
ALTER TABLE historique ADD CONSTRAINT historique_entite_check CHECK (
  entite IN ('projet', 'affectation', 'activite', 'jalon', 'dependance', 'assignation', 'calendrier', 'taux',
             'taux_equipe', 'absence', 'utilisateur', 'parametres', 'efficacite', 'situation', 'champ_libre',
             'jeton_instance', 'instance_distante')
);
