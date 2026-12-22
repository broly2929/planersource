-- Langue de l'application (lot langue-1, D-470 ; SPEC §8 « Paramètres (param, D-374) » point 12 a). Migration non
-- destructive : ajout de deux colonnes ; l'instance prend 'fr', les comptes null (langue de l'instance) ; aucune donnée
-- existante n'est réécrite.
ALTER TABLE parametres ADD COLUMN langue text NOT NULL DEFAULT 'fr'
  CONSTRAINT parametres_langue CHECK (langue IN ('fr', 'en'));
ALTER TABLE utilisateur ADD COLUMN langue text
  CONSTRAINT utilisateur_langue CHECK (langue IN ('fr', 'en'));
