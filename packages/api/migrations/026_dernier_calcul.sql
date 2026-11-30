-- Lot calcul-global (D-318 ; SPEC §6 « Calcul global (calcul-global, D-318) », point 4).
-- Dernier calcul réussi : une ligne au plus (clé `id` toujours vraie), remplacée dans la transaction de chaque
-- calcul réussi. Utilisateur supprimé : `utilisateur_id` mis à null. Table nouvelle, aucune donnée existante
-- modifiée ni supprimée.
CREATE TABLE dernier_calcul (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  date timestamptz NOT NULL,
  utilisateur_id integer REFERENCES utilisateur (id) ON DELETE SET NULL,
  d0 date NOT NULL
);
