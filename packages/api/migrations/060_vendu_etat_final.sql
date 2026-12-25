-- Lot relecture-backlog (D-528 ; SPEC §6 « Saisie des activités » point 1) : la règle « une seule vente par branche » peut
-- être contrôlée en fin d'enregistrement quand le parent et les champs changent ensemble. Déclencheur recréé, contrôlé
-- aussitôt par défaut ; aucune donnée modifiée.
DROP TRIGGER element_controle_vendu ON element;

CREATE CONSTRAINT TRIGGER element_controle_vendu AFTER UPDATE OF parent_id ON element
  DEFERRABLE INITIALLY IMMEDIATE
  FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL AND NEW.parent_id IS DISTINCT FROM OLD.parent_id)
  EXECUTE FUNCTION element_controle_vendu();
