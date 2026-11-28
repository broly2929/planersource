-- Lot ordre-projets-1 (D-287 ; SPEC §3 « Rang d'un projet », §5.10).
-- Rang d'un projet dans sa fratrie (même parent, même est_modele). Rang initial : dans chaque
-- fratrie, priorité croissante, puis code croissant (puis identifiant). Aucune autre donnée
-- modifiée ni supprimée.
ALTER TABLE projet ADD COLUMN rang integer;

UPDATE projet p
   SET rang = r.rang
  FROM (
    SELECT id,
           row_number() OVER (PARTITION BY parent_id, est_modele ORDER BY priorite, code, id) AS rang
      FROM projet
  ) r
 WHERE r.id = p.id;

ALTER TABLE projet ALTER COLUMN rang SET NOT NULL;
ALTER TABLE projet ADD CONSTRAINT projet_rang_positif CHECK (rang >= 1);

-- Projet créé sans rang, ou déplacé vers un autre parent sans rang explicite : fin de sa fratrie
-- d'arrivée. Le verrou consultatif sérialise les poses de rang (créations, déplacements,
-- PUT /api/projets/ordre) ; il est pris après les verrous de ligne des projets concernés.
CREATE FUNCTION projet_rang_fin() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.rang IS NOT NULL THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.parent_id IS NOT DISTINCT FROM OLD.parent_id
     OR NEW.est_modele IS DISTINCT FROM OLD.est_modele
     OR NEW.rang IS DISTINCT FROM OLD.rang THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('projet_rang'));
  SELECT coalesce(max(rang), 0) + 1 INTO NEW.rang
    FROM projet
   WHERE parent_id IS NOT DISTINCT FROM NEW.parent_id
     AND est_modele = NEW.est_modele
     AND id <> NEW.id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER projet_rang_fin BEFORE INSERT OR UPDATE OF parent_id ON projet
  FOR EACH ROW EXECUTE FUNCTION projet_rang_fin();
