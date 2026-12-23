-- Vues de l'onglet « Sur mesure » de Pilotage (SPEC §12.8 point 9, D-508) : propres à chaque compte. Création de table
-- seulement, aucune donnée existante modifiée. La définition est validée par l'API à l'écriture.
CREATE TABLE vue_sur_mesure (
  id serial PRIMARY KEY,
  compte integer NOT NULL REFERENCES utilisateur (id),
  nom text NOT NULL,
  definition jsonb NOT NULL CONSTRAINT vue_sur_mesure_definition_objet CHECK (jsonb_typeof(definition) = 'object'),
  cree_le timestamptz NOT NULL DEFAULT now(),
  modifie_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX vue_sur_mesure_compte_nom_unique ON vue_sur_mesure (compte, lower(nom));
