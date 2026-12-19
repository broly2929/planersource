-- Lot charge-equipe-2 (D-446 ; SPEC §5.6 « EQUIPE, API et stockage »).
-- Mode EQUIPE accepté par la contrainte de mode ; charge commune d'une activité (jours, ≥ 0, nullable) ;
-- périodes d'efficacité d'une ressource (0,01 à 10), non-chevauchement contrôlé par l'API dans la
-- transaction, sous verrou de la ligne utilisateur (comme les taux, aucune extension PostgreSQL) ;
-- entité d'historique `efficacite`. Aucune donnée existante modifiée ni supprimée.
ALTER TABLE activite DROP CONSTRAINT activite_mode_check;
ALTER TABLE activite ADD CONSTRAINT activite_mode_check
  CHECK (mode IN ('ASAP', 'START', 'STARR', 'ALAP', 'FDUR', 'DDUR', 'REGUL', 'MAN', 'ETAL', 'EQUIPE'));

ALTER TABLE activite
  ADD COLUMN charge_commune numeric(8, 2)
    CONSTRAINT activite_charge_commune_positive CHECK (charge_commune IS NULL OR charge_commune >= 0);

CREATE TABLE efficacite (
  id serial PRIMARY KEY,
  utilisateur_id integer NOT NULL REFERENCES utilisateur (id) ON DELETE RESTRICT,
  debut date NOT NULL,
  fin date,
  valeur numeric(4, 2) NOT NULL CONSTRAINT efficacite_valeur_bornee CHECK (valeur > 0 AND valeur <= 10),
  CONSTRAINT efficacite_fin_apres_debut CHECK (fin IS NULL OR fin >= debut)
);

CREATE INDEX efficacite_utilisateur ON efficacite (utilisateur_id, debut);

ALTER TABLE historique DROP CONSTRAINT historique_entite_check;
ALTER TABLE historique ADD CONSTRAINT historique_entite_check CHECK (
  entite IN ('projet', 'affectation', 'activite', 'jalon', 'dependance', 'assignation', 'calendrier', 'taux',
             'taux_equipe', 'absence', 'utilisateur', 'parametres', 'efficacite')
);
