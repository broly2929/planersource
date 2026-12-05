#!/usr/bin/env bash
# Conteneur db neuf (SEC-5, D-371) : lancé une seule fois par l'image postgres, à la création de la base.
# Avec POSTGRES_APP_USER et POSTGRES_APP_PASSWORD : crée le rôle de l'application par scripts/role-application.sh
# (monté en /opt/planersource/role-application.sh). Sans eux : rien, l'application utilise POSTGRES_USER.
# L'image peut lire ce fichier par « . » : ni exit, ni set -e.
if [ -n "${POSTGRES_APP_USER:-}" ] || [ -n "${POSTGRES_APP_PASSWORD:-}" ]; then
  PGUSER="$POSTGRES_USER" PGDATABASE="$POSTGRES_DB" bash /opt/planersource/role-application.sh
else
  echo "Rôle d'application non demandé (POSTGRES_APP_USER absent) : l'application utilise POSTGRES_USER."
fi
