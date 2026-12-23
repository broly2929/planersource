#!/usr/bin/env bash
# Service ponctuel `role` de docker-compose.yml (D-506, SEC-5, SEC-96) : lancé avant chaque démarrage de
# l'application, dans le réseau du conteneur db.
# Prépare le compte de base limité (role-application.sh), puis écrit /acces/base, lu par l'application seule :
# nom du compte sur la 1re ligne, mot de passe sur la 2e. Relancé, ne change rien.
# - POSTGRES_APP_USER et POSTGRES_APP_PASSWORD fournis : gardés tels quels.
# - Sinon : compte planersource_app, mot de passe généré, repris du fichier aux démarrages suivants.
# - Compte impossible à préparer : avertissement, et l'application garde la connexion d'avant : celle du fichier si
#   le compte limité est déjà en service (jamais de retour au superutilisateur, SEC-183), sinon celle du .env.
# Aucun mot de passe n'est affiché ni passé en argument.
set -uo pipefail

ACCES=/acces/base
UTILISATEUR_APP=1000 # utilisateur node de l'image de l'application

: "${POSTGRES_USER:?}" "${POSTGRES_PASSWORD:?}" "${POSTGRES_DB:?}"
export PGHOST=127.0.0.1 PGUSER="$POSTGRES_USER" PGPASSWORD="$POSTGRES_PASSWORD" PGDATABASE="$POSTGRES_DB"
# Mêmes options que role-application.sh, pour poser_mot_de_passe (SEC-182, SEC-184, SEC-187).
export PGOPTIONS="-c search_path=pg_catalog -c default_transaction_read_only=off -c lock_timeout=10s -c log_statement=none -c log_min_error_statement=panic -c log_min_duration_statement=-1"
dossier="$(dirname "${BASH_SOURCE[0]}")"

# Accès déjà en place et identique : rien à écrire.
# Enchaînement par && : une écriture incomplète ne remplace jamais le fichier en place (SEC-185).
ecrire_acces() {
  if [ -s "$ACCES" ] && [ "$(sed -n 1p "$ACCES")" = "$1" ] && [ "$(sed -n 2p "$ACCES")" = "$2" ]; then
    return 0
  fi
  (umask 077 && printf '%s\n%s\n' "$1" "$2" > "$ACCES.tmp") &&
    chmod 400 "$ACCES.tmp" &&
    chown "$UTILISATEUR_APP" "$ACCES.tmp" &&
    mv -f "$ACCES.tmp" "$ACCES"
}

# Mot de passe généré : posé à chaque passage, il suit le fichier même si le volume a été perdu.
poser_mot_de_passe() {
  psql --no-psqlrc --quiet <<'SQL'
\set ON_ERROR_STOP on
\getenv role_app POSTGRES_APP_USER
\getenv mdp_app POSTGRES_APP_PASSWORD
ALTER ROLE :"role_app" PASSWORD :'mdp_app';
SQL
}

# Connexion réelle du compte limité, par l'adresse réseau : 127.0.0.1 accepte tout mot de passe (SEC-186).
verifier_connexion() {
  local adresse
  adresse="$(hostname -I | awk '{print $1}')"
  [ -n "$adresse" ] || return 0
  PGHOST="$adresse" PGUSER="$POSTGRES_APP_USER" PGPASSWORD="$POSTGRES_APP_PASSWORD" PGOPTIONS='' \
    psql --no-psqlrc --no-password --quiet --tuples-only --command 'SELECT 1' > /dev/null
}

compte_existe() {
  local trouve
  trouve="$(printf '%s\n' '\getenv role_app POSTGRES_APP_USER' "SELECT 1 FROM pg_roles WHERE rolname = :'role_app';" |
    psql --no-psqlrc --quiet --tuples-only --no-align)"
  [ "$trouve" = 1 ]
}

preparer() {
  # Mot de passe fourni pour un compte existant : vérifié avant de lui transférer la base.
  if [ -z "$genere" ] && compte_existe; then
    verifier_connexion || return 1
  fi
  bash "$dossier/role-application.sh" || return 1
  if [ -n "$genere" ]; then poser_mot_de_passe || return 1; fi
  verifier_connexion
}

if [ "$POSTGRES_PASSWORD" = changezmoi ]; then
  echo "AVERTISSEMENT : POSTGRES_PASSWORD a la valeur du modèle .env.production.example : le remplacer par un mot de passe propre."
fi

# Connexion d'avant ce service, gardée en repli.
compte_avant="${POSTGRES_APP_USER:-$POSTGRES_USER}"
mdp_avant="${POSTGRES_APP_PASSWORD:-$POSTGRES_PASSWORD}"

if [ -z "${POSTGRES_APP_USER:-}" ]; then
  POSTGRES_APP_USER=planersource_app
  [ "$POSTGRES_USER" = planersource_app ] && POSTGRES_APP_USER=planersource_appli
fi
genere=""
if [ -z "${POSTGRES_APP_PASSWORD:-}" ]; then
  genere=1
  if [ -s "$ACCES" ] && [ "$(sed -n 1p "$ACCES")" = "$POSTGRES_APP_USER" ]; then
    POSTGRES_APP_PASSWORD="$(sed -n 2p "$ACCES")"
  fi
  if [ -z "${POSTGRES_APP_PASSWORD:-}" ]; then
    POSTGRES_APP_PASSWORD="$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n')"
  fi
fi
export POSTGRES_APP_USER POSTGRES_APP_PASSWORD

# Trois essais : l'ancienne application peut encore tenir des verrous pendant une mise à jour.
for essai in 1 2 3; do
  if preparer; then
    ecrire_acces "$POSTGRES_APP_USER" "$POSTGRES_APP_PASSWORD" || exit 1
    echo "Compte de base de l'application : $POSTGRES_APP_USER (droits limités)."
    exit 0
  fi
  [ "$essai" = 3 ] || sleep 2
done

if [ -s "$ACCES" ] && [ "$(sed -n 1p "$ACCES")" != "$POSTGRES_USER" ]; then
  compte_avant="$(sed -n 1p "$ACCES")"
else
  ecrire_acces "$compte_avant" "$mdp_avant" || exit 1
fi
echo "AVERTISSEMENT : compte de base limité non préparé (cause ci-dessus) ; l'application garde la connexion d'avant, compte $compte_avant. Voir docs/installation.md, section 11."
