-- Teinte du centre (lot param-4, D-388 ; SPEC §8 « Paramètres (param, D-374) » points 2 et 6, D-386 (5) (v)).
-- Migration de schéma non destructive : la contrainte de forme de `couleurs` (033, six clés exactement) est élargie à
-- une septième clé facultative, `teinte_centre`. Aucune donnée n'est lue ni réécrite : les enregistrements existants
-- (null, ou six clés) restent valides tels quels.
ALTER TABLE parametres DROP CONSTRAINT parametres_couleurs_forme;
ALTER TABLE parametres ADD CONSTRAINT parametres_couleurs_forme CHECK (
  couleurs IS NULL OR (
    jsonb_typeof(couleurs) = 'object'
    AND couleurs ?& ARRAY['barre_laterale', 'barre_active', 'bandeau_titre', 'accent', 'barres_gantt', 'lignes_groupe']
    AND couleurs - ARRAY['barre_laterale', 'barre_active', 'bandeau_titre', 'accent', 'barres_gantt', 'lignes_groupe', 'teinte_centre'] = '{}'::jsonb
  )
);
