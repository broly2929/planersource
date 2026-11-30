-- Lot dep-projets-2 (D-303, D-304 ; SPEC §3 « Dépendance entre projets »).
-- Le prédécesseur d'une dépendance peut être un élément d'un autre projet : la clé étrangère composite
-- (predecesseur_id, projet_id) devient une clé étrangère simple sur predecesseur_id, toujours en cascade.
-- Le successeur reste dans `projet_id` (clé composite inchangée) : la dépendance appartient au projet du
-- successeur. Le déclencheur `dependance_controles` ne lit pas `projet_id` : son contrôle de cycle et de
-- hiérarchie porte déjà sur toutes les dépendances, il est gardé tel quel.
-- Aucune donnée existante modifiée ni supprimée : toute ligne qui respectait la clé composite respecte la
-- clé simple.
ALTER TABLE dependance DROP CONSTRAINT dependance_predecesseur_fk;
ALTER TABLE dependance
  ADD CONSTRAINT dependance_predecesseur_fk FOREIGN KEY (predecesseur_id)
    REFERENCES element (id) ON DELETE CASCADE;
