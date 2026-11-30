-- Lot etale-2 (D-296, D-297 ; SPEC §3 « Activité étalée », §5.6 « ETAL »).
-- Mode ETAL accepté par la contrainte de mode ; bornes « Après » et « Avant » nullables, vers un
-- élément (jalon ou activité). ON DELETE RESTRICT : filet sous le refus 422 `borne_etalee` de l'API.
-- Aucune donnée existante modifiée ni supprimée : les colonnes nouvelles valent null.
ALTER TABLE activite DROP CONSTRAINT activite_mode_check;
ALTER TABLE activite ADD CONSTRAINT activite_mode_check
  CHECK (mode IN ('ASAP', 'START', 'STARR', 'ALAP', 'FDUR', 'DDUR', 'REGUL', 'MAN', 'ETAL'));

ALTER TABLE activite
  ADD COLUMN borne_apres_id integer
    CONSTRAINT activite_borne_apres_fk REFERENCES element (id) ON DELETE RESTRICT,
  ADD COLUMN borne_avant_id integer
    CONSTRAINT activite_borne_avant_fk REFERENCES element (id) ON DELETE RESTRICT;

CREATE INDEX activite_borne_apres ON activite (borne_apres_id) WHERE borne_apres_id IS NOT NULL;
CREATE INDEX activite_borne_avant ON activite (borne_avant_id) WHERE borne_avant_id IS NOT NULL;
