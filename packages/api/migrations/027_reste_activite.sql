-- Reste à faire par assignation (D-324, SPEC §6 « Reste à faire par assignation » point 7) : invariant
-- charge assignée = charge réelle + reste à faire. Le reste est gardé (dernière estimation) ; la charge est
-- recalée. Sans historique.
UPDATE assignation
   SET charge_assignee = charge_reelle + reste_a_faire
 WHERE charge_assignee <> charge_reelle + reste_a_faire;
