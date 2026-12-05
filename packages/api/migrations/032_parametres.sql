-- Paramètres de l'instance (lot param-1, D-376 ; SPEC §8 « Paramètres (param, D-374) » points 2 à 5). Migration non
-- destructive : création d'une table et d'une colonne ; aucune donnée existante lue ni réécrite.
-- Table à une seule ligne (`id` = 1, CHECK), créée avec les valeurs par défaut = comportement actuel : aucun nom,
-- logo PlanerSource (colonnes de logo nulles), EUR, aucun bandeau. Les couleurs (param-2) viendront par une migration.
CREATE TABLE parametres (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  nom_organisation text CHECK (
    nom_organisation IS NULL OR (nom_organisation = btrim(nom_organisation) AND char_length(nom_organisation) BETWEEN 1 AND 80)
  ),
  monnaie char(3) NOT NULL DEFAULT 'EUR' CHECK (monnaie IN ('EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'SEK', 'NOK', 'DKK', 'PLN')),
  bandeau_texte text CHECK (
    bandeau_texte IS NULL OR (bandeau_texte = btrim(bandeau_texte) AND char_length(bandeau_texte) BETWEEN 1 AND 150
                              AND bandeau_texte !~ '[\r\n]')
  ),
  bandeau_fin date,
  logo_clair bytea,
  logo_clair_type text,
  logo_clair_version text,
  logo_sombre bytea,
  logo_sombre_type text,
  logo_sombre_version text,
  -- Une variante sombre n'existe jamais sans la claire ; octets, type et version vont ensemble.
  CONSTRAINT parametres_logo_clair_coherent CHECK (
    (logo_clair IS NULL) = (logo_clair_type IS NULL) AND (logo_clair IS NULL) = (logo_clair_version IS NULL)
  ),
  CONSTRAINT parametres_logo_sombre_coherent CHECK (
    (logo_sombre IS NULL) = (logo_sombre_type IS NULL) AND (logo_sombre IS NULL) = (logo_sombre_version IS NULL)
  ),
  CONSTRAINT parametres_sombre_sans_clair CHECK (logo_sombre IS NULL OR logo_clair IS NOT NULL)
);
INSERT INTO parametres (id) VALUES (1);

-- Monnaie d'un bilan (SPEC §8 point 4) : écrite à l'enregistrement ; `EUR` pour les bilans existants.
ALTER TABLE arrete ADD COLUMN monnaie char(3) NOT NULL DEFAULT 'EUR';

-- Historique : nouvelle entité `parametres`, sans projet.
ALTER TABLE historique DROP CONSTRAINT historique_entite_check;
ALTER TABLE historique ADD CONSTRAINT historique_entite_check CHECK (
  entite IN ('projet', 'affectation', 'activite', 'jalon', 'dependance', 'assignation', 'calendrier', 'taux',
             'taux_equipe', 'absence', 'utilisateur', 'parametres')
);
