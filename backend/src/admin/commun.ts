// Fonctions partagées par les routes du back-office.
import type { Request } from 'express';
import db, { EMAIL_ANCIENNES_DONNEES } from '../db.js';
import logsDb, { viderFile } from '../journalisation/stockage.js';
import { PERIODES_MS } from '../outils.js';
import type { Exploitant } from '../types.js';

/** Exploitant (hors compte provisoire des données antérieures aux comptes), ou undefined. */
export function getExploitant(id: unknown): Exploitant | undefined {
  const n = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : typeof id === 'number' ? id : NaN;
  if (!Number.isSafeInteger(n)) return undefined;
  return db
    .prepare<[number, string], Exploitant>('SELECT * FROM exploitants WHERE id = ? AND email <> ?')
    .get(n, EMAIL_ANCIENNES_DONNEES);
}

/** Nom affiché d'un exploitant : nom de l'exploitation, à défaut son email. */
export function nomAffiche(e: { nom: string | null; email: string }): string {
  return e.nom || e.email;
}

/** { id, nom } pour une liste d'ids (les comptes supprimés sont absents). */
export function nomsExploitants(ids: Iterable<number>): Map<number, { id: number; nom: string }> {
  const uniques = [...new Set(ids)];
  const resultat = new Map<number, { id: number; nom: string }>();
  if (!uniques.length) return resultat;
  const lignes = db
    .prepare<number[], { id: number; nom: string | null; email: string }>(
      `SELECT id, nom, email FROM exploitants WHERE id IN (${uniques.map(() => '?').join(', ')})`
    )
    .all(...uniques);
  for (const l of lignes) resultat.set(l.id, { id: l.id, nom: nomAffiche(l) });
  return resultat;
}

/** Période d'un paramètre ?periode= (valeurs autorisées), ou null si invalide. */
export function lirePeriode(req: Request, autorisees: readonly string[], defaut: string): { cle: string; ms: number } | null {
  const brut = req.query.periode;
  const cle = brut === undefined || brut === '' ? defaut : typeof brut === 'string' ? brut : '';
  if (!autorisees.includes(cle)) return null;
  const ms = PERIODES_MS[cle];
  return ms === undefined ? null : { cle, ms };
}

export const depuis = (ms: number, maintenant: number = Date.now()): string => new Date(maintenant - ms).toISOString();

/** Condition SQL (logs.db) des entrées qui comptent comme erreurs d'un exploitant. */
export const CONDITION_ERREUR = "(type = 'serveur' OR type = 'navigateur' OR niveau = 'erreur')";

/** Nombre d'erreurs par exploitant depuis une date ISO. */
export function erreursParExploitant(depuisIso: string): Map<number, number> {
  viderFile();
  const lignes = logsDb
    .prepare<[string], { exploitant_id: number; n: number }>(
      `SELECT exploitant_id, COUNT(*) AS n FROM logs
       WHERE ts >= ? AND exploitant_id IS NOT NULL AND ${CONDITION_ERREUR}
       GROUP BY exploitant_id`
    )
    .all(depuisIso);
  return new Map(lignes.map((l) => [l.exploitant_id, l.n]));
}

/** 95e centile des durées des requêtes /api depuis une date ISO (null sans requête). */
export function p95Requetes(depuisIso: string): number | null {
  viderFile();
  const { n } = logsDb
    .prepare<[string], { n: number }>("SELECT COUNT(*) AS n FROM logs WHERE type = 'requete' AND ts >= ? AND duree_ms IS NOT NULL")
    .get(depuisIso)!;
  if (!n) return null;
  const rang = Math.min(n - 1, Math.ceil(n * 0.95) - 1);
  const ligne = logsDb
    .prepare<[string, number], { duree_ms: number }>(
      "SELECT duree_ms FROM logs WHERE type = 'requete' AND ts >= ? AND duree_ms IS NOT NULL ORDER BY duree_ms LIMIT 1 OFFSET ?"
    )
    .get(depuisIso, rang);
  return ligne?.duree_ms ?? null;
}

/** Lit un booléen JSON optionnel. */
export function booleen(v: unknown, defaut: boolean): boolean | null {
  if (v === undefined || v === null) return defaut;
  return typeof v === 'boolean' ? v : null;
}

/** Corps JSON d'une requête (objet, sinon vide). */
export function corpsObjet(req: Request): Record<string, unknown> {
  const body: unknown = req.body;
  return typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}
