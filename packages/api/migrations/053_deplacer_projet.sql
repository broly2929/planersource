-- Lot deplacer-projet (D-503 ; SPEC §6 « Déplacer vers un autre projet »).
-- Un élément peut changer de projet : `projet_id` de ses assignations et des dépendances dont il est le successeur suit
-- celui de l'élément (ON UPDATE CASCADE). Les clés étrangères composites restent les mêmes, en cascade à la suppression.
-- Aucune donnée existante modifiée ni supprimée : toute ligne qui respectait l'ancienne clé respecte la nouvelle.
ALTER TABLE assignation DROP CONSTRAINT assignation_element_fk;
ALTER TABLE assignation
  ADD CONSTRAINT assignation_element_fk FOREIGN KEY (activite_id, projet_id)
    REFERENCES element (id, projet_id) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE dependance DROP CONSTRAINT dependance_successeur_fk;
ALTER TABLE dependance
  ADD CONSTRAINT dependance_successeur_fk FOREIGN KEY (successeur_id, projet_id)
    REFERENCES element (id, projet_id) ON DELETE CASCADE ON UPDATE CASCADE;
