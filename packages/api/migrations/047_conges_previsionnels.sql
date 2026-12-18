-- Congés prévisionnels (lot conges-previsionnels, D-441 ; SPEC §4 « Congés prévisionnels (conges-previsionnels,
-- D-441) », point 1). Migration non destructive : deux colonnes ajoutées au calendrier, aucune ligne réécrite ;
-- défauts neutres (forfait 0, aucune date de bascule).
ALTER TABLE calendrier
  ADD COLUMN conges_annuels numeric(5, 2) NOT NULL DEFAULT 0
    CONSTRAINT calendrier_conges_annuels_bornes CHECK (conges_annuels BETWEEN 0 AND 366),
  ADD COLUMN conges_connus_jusqu_au date;
