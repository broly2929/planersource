-- Rôle contrôleur de gestion (lot controleur-1, D-433 ; SPEC §2 « Rôle contrôleur de gestion, API (controleur-1,
-- D-433) », points 1 et 2). Migration non destructive : la contrainte du rôle s'élargit, deux tables vides s'ajoutent.
ALTER TABLE utilisateur DROP CONSTRAINT utilisateur_role_check;
ALTER TABLE utilisateur ADD CONSTRAINT utilisateur_role_check CHECK (
  role IN ('administrateur', 'chef_de_projet', 'leader_metier', 'ressource', 'controleur_gestion')
);

-- Projets racines du périmètre d'un contrôleur ; leurs sous-projets en font partie (calculé à la lecture).
CREATE TABLE controleur_perimetre (
  utilisateur_id integer NOT NULL REFERENCES utilisateur (id) ON DELETE CASCADE,
  projet_id integer NOT NULL REFERENCES projet (id) ON DELETE CASCADE,
  PRIMARY KEY (utilisateur_id, projet_id)
);
CREATE INDEX controleur_perimetre_projet ON controleur_perimetre (projet_id);

-- Droit d'enregistrer un arrêté, donné par l'administrateur (faux par défaut, D-433 (ii)).
CREATE TABLE controleur_reglage (
  utilisateur_id integer PRIMARY KEY REFERENCES utilisateur (id) ON DELETE CASCADE,
  peut_enregistrer_arretes boolean NOT NULL DEFAULT false
);
