// Base de logs séparée (logs.db) : écriture groupée, jamais bloquante pour les requêtes,
// purge quotidienne selon la durée de conservation.
import Database from 'better-sqlite3';
import { dirname, join } from 'node:path';
import { statSync } from 'node:fs';
import { CHEMIN_BASE } from '../db.js';
import { logger } from '../logger.js';
import type { EntreeLog, NiveauLog, TypeLog } from '../types.js';

export const CHEMIN_LOGS = process.env.LOGS_DB_PATH || join(dirname(CHEMIN_BASE), 'logs.db');

/** Conservation (jours) par niveau ; le journal admin (base principale) est gardé 1 an. */
export const CONSERVATION_JOURS: Readonly<Record<NiveauLog, number>> = { info: 30, alerte: 90, erreur: 90 };

const logsDb: Database.Database = new Database(CHEMIN_LOGS);
logsDb.pragma('journal_mode = WAL');
logsDb.pragma('synchronous = NORMAL');
logsDb.exec(`
  CREATE TABLE IF NOT EXISTS logs (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    ts             TEXT NOT NULL,                 -- ISO 8601 en millisecondes
    niveau         TEXT NOT NULL CHECK (niveau IN ('info', 'alerte', 'erreur')),
    type           TEXT NOT NULL CHECK (type IN ('requete', 'serveur', 'evenement', 'navigateur')),
    code           TEXT,                          -- code d'incident de la requête (XXXX-XX)
    exploitant_id  INTEGER,
    methode        TEXT,
    route          TEXT,                          -- gabarit : /api/broutards/:numero/pesees
    statut         INTEGER,
    duree_ms       INTEGER,
    titre          TEXT,
    message        TEXT,
    trace          TEXT,
    details        TEXT                           -- JSON
  );
  CREATE INDEX IF NOT EXISTS idx_logs_ts ON logs(ts);
  CREATE INDEX IF NOT EXISTS idx_logs_code ON logs(code);
  CREATE INDEX IF NOT EXISTS idx_logs_exploitant ON logs(exploitant_id, ts);
  CREATE INDEX IF NOT EXISTS idx_logs_type_ts ON logs(type, ts);
  CREATE INDEX IF NOT EXISTS idx_logs_niveau_ts ON logs(niveau, ts);
`);

export default logsDb;

/** Entrée à écrire (id et ts attribués automatiquement). */
export interface NouvelleEntree {
  niveau: NiveauLog;
  type: TypeLog;
  code?: string | null;
  exploitant_id?: number | null;
  methode?: string | null;
  route?: string | null;
  statut?: number | null;
  duree_ms?: number | null;
  titre?: string | null;
  message?: string | null;
  trace?: string | null;
  details?: Record<string, unknown> | null;
  ts?: string;
}

const LIMITE_FILE = 10_000; // au-delà, les plus anciennes entrées en attente sont abandonnées
const DELAI_ECRITURE_MS = 250;
const file: Omit<EntreeLog, 'id'>[] = [];
let minuterie: NodeJS.Timeout | null = null;

const inserer = logsDb.prepare(
  `INSERT INTO logs (ts, niveau, type, code, exploitant_id, methode, route, statut, duree_ms, titre, message, trace, details)
   VALUES (@ts, @niveau, @type, @code, @exploitant_id, @methode, @route, @statut, @duree_ms, @titre, @message, @trace, @details)`
);
const insererTout = logsDb.transaction((entrees: Omit<EntreeLog, 'id'>[]) => {
  for (const e of entrees) inserer.run(e);
});

const tronquer = (v: string | null | undefined, max: number): string | null =>
  v == null ? null : v.length > max ? `${v.slice(0, max)}…` : v;

/** Ajoute une entrée à la file d'écriture (et la reproduit sur stdout). Ne lève jamais. */
export function ecrireLog(e: NouvelleEntree): void {
  try {
    const entree: Omit<EntreeLog, 'id'> = {
      ts: e.ts || new Date().toISOString(),
      niveau: e.niveau,
      type: e.type,
      code: e.code ?? null,
      exploitant_id: e.exploitant_id ?? null,
      methode: e.methode ?? null,
      route: e.route ?? null,
      statut: e.statut ?? null,
      duree_ms: e.duree_ms ?? null,
      titre: tronquer(e.titre, 300),
      message: tronquer(e.message, 4000),
      trace: tronquer(e.trace, 16000),
      details: e.details ? tronquer(JSON.stringify(e.details), 8000) : null,
    };
    const niveauPino = e.niveau === 'erreur' ? 'error' : e.niveau === 'alerte' ? 'warn' : 'info';
    logger[niveauPino](
      { ...entree, details: e.details ?? undefined, trace: e.niveau === 'erreur' ? (entree.trace ?? undefined) : undefined },
      entree.titre || entree.type
    );
    if (file.length >= LIMITE_FILE) file.shift();
    file.push(entree);
    if (!minuterie) {
      minuterie = setTimeout(viderFile, DELAI_ECRITURE_MS);
      minuterie.unref();
    }
  } catch (err) {
    logger.error({ err }, 'Écriture de log impossible');
  }
}

/** Écrit les entrées en attente (appelé par la minuterie, avant une lecture et à l'arrêt). */
export function viderFile(): void {
  if (minuterie) {
    clearTimeout(minuterie);
    minuterie = null;
  }
  if (!file.length) return;
  const lot = file.splice(0, file.length);
  try {
    insererTout(lot);
  } catch (err) {
    logger.error({ err, perdues: lot.length }, 'Écriture du lot de logs impossible');
  }
}

/** Supprime les entrées plus anciennes que la durée de conservation. */
export function purgerLogs(maintenant: Date = new Date()): number {
  let total = 0;
  for (const [niveau, jours] of Object.entries(CONSERVATION_JOURS)) {
    const limite = new Date(maintenant.getTime() - jours * 24 * 3600 * 1000).toISOString();
    total += logsDb.prepare('DELETE FROM logs WHERE niveau = ? AND ts < ?').run(niveau, limite).changes;
  }
  return total;
}

/** Taille de logs.db (fichier principal + WAL), en octets. */
export function tailleLogs(): number {
  let taille = 0;
  for (const suffixe of ['', '-wal']) {
    try {
      taille += statSync(CHEMIN_LOGS + suffixe).size;
    } catch {
      /* fichier absent */
    }
  }
  return taille;
}

// Écrit ce qui reste à l'arrêt du processus
process.on('exit', viderFile);
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    viderFile();
    process.exit(0);
  });
}
