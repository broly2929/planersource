-- Modèles de vue du Pilotage (lot vues-1, D-354 ; SPEC §12.7 points 18 à 21). Migration non destructive : création
-- de table seulement, aucune donnée existante lue ni réécrite. Un modèle est la propriété d'un seul compte.
-- `equipe` : texte (null, `aucune` ou entier positif décimal), sans clé étrangère : une équipe supprimée ne bloque rien.
CREATE TABLE modele_vue (
  id serial PRIMARY KEY,
  compte integer NOT NULL REFERENCES utilisateur (id),
  nom text NOT NULL,
  affichage text NOT NULL CHECK (affichage IN ('charge', 'cout')),
  regroupement text NOT NULL CHECK (regroupement IN ('ressource', 'projet')),
  colonnes text[] NOT NULL,
  equipe text CHECK (equipe IS NULL OR equipe = 'aucune' OR equipe ~ '^[1-9][0-9]*$'),
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX modele_vue_compte_nom_unique ON modele_vue (compte, lower(nom));
