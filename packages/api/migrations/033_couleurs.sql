-- Couleurs par zone (lot param-2, D-378 ; SPEC §8 « Paramètres (param, D-374) » points 2 et 6). Migration non
-- destructive : ajout d'une colonne nullable ; aucune donnée existante lue ni réécrite. null = couleurs par défaut
-- (rendu actuel). Renseignée : objet des six zones `#RRGGBB` en majuscules, jamais les valeurs du thème « PlanerSource »
-- (enregistré comme null par l'API).
ALTER TABLE parametres ADD COLUMN couleurs jsonb;
ALTER TABLE parametres ADD CONSTRAINT parametres_couleurs_forme CHECK (
  couleurs IS NULL OR (
    jsonb_typeof(couleurs) = 'object'
    AND couleurs ?& ARRAY['barre_laterale', 'barre_active', 'bandeau_titre', 'accent', 'barres_gantt', 'lignes_groupe']
    AND couleurs - ARRAY['barre_laterale', 'barre_active', 'bandeau_titre', 'accent', 'barres_gantt', 'lignes_groupe'] = '{}'::jsonb
  )
);
