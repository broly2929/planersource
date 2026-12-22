-- Lot profil-conges (D-496 ; SPEC §4 « Profil de congés ») : périodes de congés récurrentes d'un calendrier, prises sur le
-- forfait annuel (047). Liste JSON de { du, au, jours }, « MM-JJ », contrôlée par l'API ; vide : rien ne change.
ALTER TABLE calendrier
  ADD COLUMN profil_conges jsonb NOT NULL DEFAULT '[]'
    CONSTRAINT calendrier_profil_conges_liste CHECK (jsonb_typeof(profil_conges) = 'array');
