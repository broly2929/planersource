-- Unicité du rang dans une fratrie (lot actions-simultanees, D-420 ; SEC-29). Ajout d'une contrainte seulement : aucune
-- donnée réécrite ni détruite. Fratrie : même parent (racines comprises, nulls non distincts) et même `est_modele`.
-- Contrainte différée : `ordonnerFratrie` et les échanges de rangs passent par des états intermédiaires dans une
-- transaction. Données existantes contrôlées avant l'ajout : un doublon arrête la migration (transaction annulée).
DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n
    FROM (SELECT 1 FROM projet GROUP BY parent_id, est_modele, rang HAVING count(*) > 1) d;
  IF n > 0 THEN
    RAISE EXCEPTION 'Migration 044 : % groupe(s) de rangs en double dans une fratrie ; rien n''est modifié. Les voir : SELECT parent_id, est_modele, rang, array_agg(id ORDER BY id) FROM projet GROUP BY parent_id, est_modele, rang HAVING count(*) > 1; corriger les rangs (docs/installation.md), puis relancer', n;
  END IF;
END $$;
ALTER TABLE projet ADD CONSTRAINT projet_rang_unique UNIQUE NULLS NOT DISTINCT (parent_id, est_modele, rang)
  DEFERRABLE INITIALLY DEFERRED;
