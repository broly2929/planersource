-- Mode d'affichage suivi d'un poste à l'autre (D-524 ; SPEC §8 « Paramètres (param, D-374) » point 7). Colonne ajoutée,
-- null pour tous les comptes (choix du navigateur) ; aucune donnée existante n'est réécrite.
ALTER TABLE utilisateur ADD COLUMN mode_affichage text
  CONSTRAINT utilisateur_mode_affichage CHECK (mode_affichage IN ('origine', 'sombre', 'organisation'));
