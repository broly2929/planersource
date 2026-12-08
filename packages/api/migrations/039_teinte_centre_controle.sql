-- Teinte du centre contrôlée en base (lot securite-4, D-407 ; SEC-105 de D-388). Ajout d'une contrainte seulement :
-- `couleurs.teinte_centre`, quand elle est présente, vaut JSON null ou une chaîne `#RRGGBB` (6 chiffres
-- hexadécimaux, majuscules ou minuscules). Les données existantes sont vérifiées avant l'ajout : une valeur invalide
-- arrête la migration (transaction annulée, rien n'est réécrit ni détruit).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM parametres
    WHERE couleurs ? 'teinte_centre'
      AND jsonb_typeof(couleurs -> 'teinte_centre') <> 'null'
      AND NOT (jsonb_typeof(couleurs -> 'teinte_centre') = 'string' AND couleurs ->> 'teinte_centre' ~ '^#[0-9A-Fa-f]{6}$')
  ) THEN
    RAISE EXCEPTION 'Migration 039 : la teinte du centre enregistrée (couleurs.teinte_centre) n''est ni nulle ni de la forme #RRGGBB ; rien n''est réécrit, corriger la valeur (par exemple la retirer de couleurs) puis relancer';
  END IF;
END $$;
ALTER TABLE parametres ADD CONSTRAINT parametres_teinte_centre CHECK (
  couleurs IS NULL
  OR NOT (couleurs ? 'teinte_centre')
  OR jsonb_typeof(couleurs -> 'teinte_centre') = 'null'
  OR (jsonb_typeof(couleurs -> 'teinte_centre') = 'string' AND couleurs ->> 'teinte_centre' ~ '^#[0-9A-Fa-f]{6}$')
);
