-- Suppression d'un utilisateur (D-326 ; SPEC §2 « Suppression d'un utilisateur », points 1 et 2). Migration non
-- destructive : aucune ligne existante n'est modifiée ni supprimée. La suppression est logique : la ligne reste (nom,
-- rôle, taux, équipe), `supprime_le` est posé, l'identifiant, l'email et le hachage du mot de passe sont effacés.
ALTER TABLE utilisateur ADD COLUMN supprime_le timestamptz;
ALTER TABLE utilisateur ALTER COLUMN login DROP NOT NULL;
ALTER TABLE utilisateur ALTER COLUMN mot_de_passe_hash DROP NOT NULL;

-- Un utilisateur supprimé n'a plus ni identifiant, ni email, ni mot de passe, et n'est pas actif ; tout autre
-- utilisateur a un identifiant et un mot de passe. `utilisateur_login_unique` accepte plusieurs NULL.
ALTER TABLE utilisateur ADD CONSTRAINT utilisateur_suppression_coherente CHECK (
  (supprime_le IS NULL AND login IS NOT NULL AND mot_de_passe_hash IS NOT NULL)
  OR (supprime_le IS NOT NULL AND login IS NULL AND email IS NULL AND mot_de_passe_hash IS NULL AND NOT actif)
);

-- Historique : nouvelle entité `utilisateur`, sans projet.
ALTER TABLE historique DROP CONSTRAINT historique_entite_check;
ALTER TABLE historique ADD CONSTRAINT historique_entite_check CHECK (
  entite IN ('projet', 'affectation', 'activite', 'jalon', 'dependance', 'assignation', 'calendrier', 'taux',
             'taux_equipe', 'absence', 'utilisateur')
);
