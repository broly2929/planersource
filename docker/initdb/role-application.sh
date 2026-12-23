#!/usr/bin/env bash
# Conteneur db neuf (SEC-5, D-371) : lancé une seule fois par l'image postgres, à la création de la base.
# Avec POSTGRES_APP_USER et POSTGRES_APP_PASSWORD : crée le rôle de l'application par scripts/role-application.sh
# (monté en /opt/planersource/role-application.sh). Sans eux : rien ici, le service role s'en charge (D-506).
# L'image peut lire ce fichier par « . » : ni exit, ni set -e.
if [ -n "${POSTGRES_APP_USER:-}" ] || [ -n "${POSTGRES_APP_PASSWORD:-}" ]; then
  PGUSER="$POSTGRES_USER" PGDATABASE="$POSTGRES_DB" bash /opt/planersource/role-application.sh
else
  echo "POSTGRES_APP_USER absent : le compte de l'application est préparé par le service role."
fi
