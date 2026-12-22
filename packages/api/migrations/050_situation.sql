-- Lot situation (D-495 ; SPEC §3 « Situation datée d'une personne »).
-- Interne ou externe, poste et équipe d'une ressource par périodes ; non-chevauchement contrôlé par l'API dans la
-- transaction, sous verrou de la ligne utilisateur (comme les taux) ; entité d'historique `situation`. Aucune donnée
-- existante modifiée ni supprimée. L'application ne supprime jamais une ligne `utilisateur` (D-326) : la cascade ne sert
-- qu'aux remises à zéro.
CREATE TABLE situation (
  id serial PRIMARY KEY,
  utilisateur_id integer NOT NULL REFERENCES utilisateur (id) ON DELETE CASCADE,
  debut date NOT NULL,
  fin date,
  statut text CONSTRAINT situation_statut_connu CHECK (statut IN ('interne', 'externe')),
  poste text CONSTRAINT situation_poste_longueur CHECK (char_length(poste) BETWEEN 1 AND 100),
  equipe_id integer REFERENCES equipe (id) ON DELETE RESTRICT,
  CONSTRAINT situation_fin_apres_debut CHECK (fin IS NULL OR fin >= debut)
);

CREATE INDEX situation_utilisateur ON situation (utilisateur_id, debut);
CREATE INDEX situation_equipe ON situation (equipe_id) WHERE equipe_id IS NOT NULL;

ALTER TABLE historique DROP CONSTRAINT historique_entite_check;
ALTER TABLE historique ADD CONSTRAINT historique_entite_check CHECK (
  entite IN ('projet', 'affectation', 'activite', 'jalon', 'dependance', 'assignation', 'calendrier', 'taux',
             'taux_equipe', 'absence', 'utilisateur', 'parametres', 'efficacite', 'situation')
);
