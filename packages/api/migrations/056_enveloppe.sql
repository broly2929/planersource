-- Lot imbrication-2 (D-517 ; SPEC §5.6 « Enveloppe, API et stockage ») : une activité parente en mode EQUIPE peut porter
-- des assignations (enveloppe). Contrôles remplacés, aucune donnée modifiée : aucune activité parente n'est assignée avant.

-- Une seule enveloppe par branche : une activité parente assignée n'a au-dessus d'elle aucune activité EQUIPE qui porte
-- une charge commune ou des assignations. `element_id` : l'élément qui vient de changer ; seules sa lignée et sa
-- descendance peuvent être touchées.
CREATE FUNCTION controler_enveloppe(element_id integer) RETURNS void AS $$
DECLARE
  plus_haute integer;
BEGIN
  -- rang de la plus haute activité EQUIPE garnie de la lignée (0 : l'élément lui-même)
  WITH RECURSIVE lignee (id, parent_id, niveau) AS (
    SELECT e.id, e.parent_id, 0 FROM element e WHERE e.id = element_id
    UNION ALL
    SELECT e.id, e.parent_id, l.niveau + 1 FROM element e JOIN lignee l ON e.id = l.parent_id
  )
  SELECT max(l.niveau) INTO plus_haute
    FROM lignee l JOIN activite a ON a.id = l.id
   WHERE a.mode = 'EQUIPE'
     AND (a.charge_commune IS NOT NULL OR EXISTS (SELECT 1 FROM assignation s WHERE s.activite_id = a.id));
  IF plus_haute IS NULL THEN
    RETURN;
  END IF;
  IF EXISTS (
    WITH RECURSIVE lignee (id, parent_id, niveau) AS (
      SELECT e.id, e.parent_id, 0 FROM element e WHERE e.id = element_id
      UNION ALL
      SELECT e.id, e.parent_id, l.niveau + 1 FROM element e JOIN lignee l ON e.id = l.parent_id
    ), sous (id) AS (
      SELECT e.id FROM element e WHERE e.parent_id = element_id
      UNION ALL
      SELECT e.id FROM element e JOIN sous s ON e.parent_id = s.id
    ), dessous (id) AS (
      SELECT id FROM lignee WHERE niveau < plus_haute
      UNION ALL
      SELECT id FROM sous
    )
    SELECT 1 FROM dessous d
     WHERE EXISTS (SELECT 1 FROM assignation s WHERE s.activite_id = d.id)
       AND EXISTS (SELECT 1 FROM element e WHERE e.parent_id = d.id)
  ) THEN
    RAISE EXCEPTION 'une seule enveloppe par branche'
      USING ERRCODE = '23514', CONSTRAINT = 'enveloppe_imbriquee';
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION element_controle_enveloppe() RETURNS trigger AS $$
BEGIN
  PERFORM controler_enveloppe(NEW.id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER element_controle_enveloppe AFTER INSERT OR UPDATE OF parent_id ON element
  FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL) EXECUTE FUNCTION element_controle_enveloppe();

CREATE FUNCTION assignation_controle_enveloppe() RETURNS trigger AS $$
BEGIN
  -- Seule la première assignation change l'état de l'activité (SEC-200). « Première » : plus petit identifiant, car une
  -- insertion de plusieurs lignes d'un coup les montre toutes à chaque appel.
  IF NOT EXISTS (SELECT 1 FROM assignation WHERE activite_id = NEW.activite_id AND id < NEW.id) THEN
    PERFORM controler_enveloppe(NEW.activite_id);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER assignation_controle_enveloppe AFTER INSERT ON assignation
  FOR EACH ROW EXECUTE FUNCTION assignation_controle_enveloppe();

-- La ligne de l'activité est verrouillée par sa modification : l'ajout d'un enfant ou d'une assignation, qui prend le même
-- verrou, passe avant ou après, jamais pendant.
CREATE FUNCTION activite_controle_enveloppe() RETURNS trigger AS $$
BEGIN
  IF NEW.mode <> 'EQUIPE' THEN
    IF OLD.mode = 'EQUIPE'
       AND EXISTS (SELECT 1 FROM element WHERE parent_id = NEW.id)
       AND EXISTS (SELECT 1 FROM assignation WHERE activite_id = NEW.id) THEN
      RAISE EXCEPTION 'une activité parente assignée reste en mode EQUIPE'
        USING ERRCODE = '23514', CONSTRAINT = 'enveloppe_mode';
    END IF;
    RETURN NULL;
  END IF;
  PERFORM controler_enveloppe(NEW.id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER activite_controle_enveloppe AFTER UPDATE OF mode, charge_commune ON activite
  FOR EACH ROW
  WHEN (OLD.mode IS DISTINCT FROM NEW.mode OR OLD.charge_commune IS DISTINCT FROM NEW.charge_commune)
  EXECUTE FUNCTION activite_controle_enveloppe();

-- 006 : une activité parente ne porte pas d'assignation, sauf en mode EQUIPE.
CREATE OR REPLACE FUNCTION assignation_controles() RETURNS trigger AS $$
DECLARE
  mode_activite text;
BEGIN
  SELECT mode INTO mode_activite FROM activite WHERE id = NEW.activite_id FOR NO KEY UPDATE;
  IF mode_activite <> 'EQUIPE' AND EXISTS (SELECT 1 FROM element WHERE parent_id = NEW.activite_id) THEN
    RAISE EXCEPTION 'une activité parente ne porte pas d''assignation'
      USING ERRCODE = '23514', CONSTRAINT = 'assignation_activite_feuille';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 014 : une activité assignée ne reçoit pas d'enfant, sauf en mode EQUIPE.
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
  IF EXISTS (
    SELECT 1 FROM activite WHERE id = NEW.parent_id AND charge_vendue IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'une activité vendue ne peut pas avoir d''enfant'
      USING ERRCODE = '23514', CONSTRAINT = 'element_parent_sans_vendu';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
