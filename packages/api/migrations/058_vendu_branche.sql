-- Lot vendu-branche (D-523 ; SPEC §3 « Vente d'une activité détaillée ») : une activité vendue peut avoir des
-- sous-activités, une seule vente par branche. Contrôles remplacés, aucune donnée modifiée : avant, seules les feuilles
-- étaient vendues. Les écritures d'un projet se suivent (verrou de son projet racine, `verrouillerRacines`).

-- 014 : refusait une vente sur une activité parente.
CREATE OR REPLACE FUNCTION activite_controle_vendue() RETURNS trigger AS $$
BEGIN
  IF NEW.charge_vendue IS NULL OR (TG_OP = 'UPDATE' AND OLD.charge_vendue IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    WITH RECURSIVE dessus (id, parent_id) AS (
      SELECT e.id, e.parent_id FROM element e WHERE e.id = NEW.id
      UNION
      SELECT e.id, e.parent_id FROM element e JOIN dessus d ON e.id = d.parent_id
    ), dessous (id) AS (
      SELECT NEW.id
      UNION
      SELECT e.id FROM element e JOIN dessous d ON e.parent_id = d.id
    )
    SELECT 1 FROM activite a
     WHERE a.charge_vendue IS NOT NULL AND a.id <> NEW.id
       AND a.id IN (SELECT id FROM dessus UNION SELECT id FROM dessous)
  ) THEN
    RAISE EXCEPTION 'une seule charge vendue par branche'
      USING ERRCODE = '23514', CONSTRAINT = 'vendu_branche';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Déplacement : une vente dans l'élément déplacé ou sous lui, une autre au-dessus de sa nouvelle place. Une création n'a
-- encore ni vente ni descendance : sa vente est contrôlée ci-dessus.
CREATE FUNCTION element_controle_vendu() RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    WITH RECURSIVE dessus (id, parent_id) AS (
      SELECT e.id, e.parent_id FROM element e WHERE e.id = NEW.parent_id
      UNION
      SELECT e.id, e.parent_id FROM element e JOIN dessus d ON e.id = d.parent_id
    )
    SELECT 1 FROM dessus d JOIN activite a ON a.id = d.id WHERE a.charge_vendue IS NOT NULL
  ) AND EXISTS (
    WITH RECURSIVE dessous (id) AS (
      SELECT NEW.id
      UNION
      SELECT e.id FROM element e JOIN dessous d ON e.parent_id = d.id
    )
    SELECT 1 FROM dessous d JOIN activite a ON a.id = d.id WHERE a.charge_vendue IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'une seule charge vendue par branche'
      USING ERRCODE = '23514', CONSTRAINT = 'vendu_branche';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER element_controle_vendu AFTER UPDATE OF parent_id ON element
  FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL AND NEW.parent_id IS DISTINCT FROM OLD.parent_id)
  EXECUTE FUNCTION element_controle_vendu();

-- 056 : sans le refus d'un enfant sous une activité vendue.
CREATE OR REPLACE FUNCTION element_controles() RETURNS trigger AS $$
DECLARE
  mode_parent text;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('planning_graphe'));
  IF EXISTS (
    WITH RECURSIVE ancetres (id) AS (
      SELECT NEW.parent_id
      UNION
      SELECT e.parent_id FROM element e JOIN ancetres a ON e.id = a.id WHERE e.parent_id IS NOT NULL
    )
    SELECT 1 FROM ancetres WHERE id = NEW.id
  ) THEN
    RAISE EXCEPTION 'cycle dans l''arborescence des éléments'
      USING ERRCODE = '23514', CONSTRAINT = 'element_sans_cycle';
  END IF;
  SELECT mode INTO mode_parent FROM activite WHERE id = NEW.parent_id FOR NO KEY UPDATE;
  IF mode_parent <> 'EQUIPE' AND EXISTS (
    SELECT 1 FROM assignation WHERE activite_id = NEW.parent_id
  ) THEN
    RAISE EXCEPTION 'une activité assignée ne peut pas avoir d''enfant'
      USING ERRCODE = '23514', CONSTRAINT = 'element_parent_sans_assignation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
