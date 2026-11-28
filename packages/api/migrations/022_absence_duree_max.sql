-- Lot corrections-1 (D-283, SEC-24 ; SPEC §4 « Absences et charge depuis le taux », point 1).
-- Durée maximale d'une absence (366 jours, bornes comprises) aussi dans la base : fin - debut <= 365.
-- NOT VALID : la contrainte ne s'applique qu'aux écritures ; les lignes existantes ne sont ni contrôlées, ni
-- modifiées, ni supprimées (VALIDATE CONSTRAINT : décision ultérieure).
ALTER TABLE absence ADD CONSTRAINT absence_duree_max CHECK (fin - debut <= 365) NOT VALID;
