import { useEffect, useState } from 'react';
import { api, type Role } from './api';
import { nomUtilisateur } from './langue';

export interface EntreeAnnuaire {
  id: number;
  nom: string;
  role: Role;
  est_ressource: boolean;
  actif: boolean;
  /** Vrai pour un utilisateur supprimé (D-326) : jamais proposé dans un choix. */
  supprime?: boolean;
}

/** Annuaire des utilisateurs (GET /api/annuaire) ; `null` tant qu'il est chargé ou en échec. */
export function useAnnuaire(): EntreeAnnuaire[] | null {
  const [annuaire, setAnnuaire] = useState<EntreeAnnuaire[] | null>(null);
  useEffect(() => {
    let annule = false;
    api<EntreeAnnuaire[]>('/api/annuaire')
      .then((donnees) => !annule && setAnnuaire(donnees))
      .catch(() => !annule && setAnnuaire(null));
    return () => {
      annule = true;
    };
  }, []);
  return annuaire;
}

/**
 * Noms des utilisateurs, supprimés compris (GET /api/annuaire?supprimes=inclus, D-326) : « <nom> (supprimé) » pour un
 * utilisateur supprimé. Sert à afficher un nom, jamais à proposer un choix. `…` tant que l'annuaire est chargé.
 */
export function useNomsUtilisateurs(): (id: number) => string {
  const [entrees, setEntrees] = useState<EntreeAnnuaire[] | null>(null);
  useEffect(() => {
    let annule = false;
    api<EntreeAnnuaire[]>('/api/annuaire?supprimes=inclus')
      .then((donnees) => !annule && setEntrees(donnees))
      .catch(() => !annule && setEntrees(null));
    return () => {
      annule = true;
    };
  }, []);
  return (id) => nomUtilisateur(entrees?.find((u) => u.id === id)?.nom ?? '…');
}
