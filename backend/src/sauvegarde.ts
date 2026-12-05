// Sauvegarde de la base principale : npm run sauvegarde (à lancer chaque nuit, ex. cron).
// API de sauvegarde en ligne de SQLite (cohérente même pendant que l'API écrit), vers
// BACKUP_DIR, en gardant les 14 dernières. La date et la taille sont mémorisées pour le
// tableau de bord ; BACKUP_PING_URL (facultatif) est appelé en cas de succès, et
// BACKUP_PING_URL/fail en cas d'échec (ex. healthchecks.io).
import { mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Même défaut que db.ts (DB_PATH) ; la base est ouverte dans le try : un échec d'ouverture
// est signalé au ping de surveillance comme les autres.
const CHEMIN_BASE = process.env.DB_PATH || join(import.meta.dirname, '..', 'gmq.db');
const BACKUP_DIR = process.env.BACKUP_DIR || join(dirname(CHEMIN_BASE), 'sauvegardes');
const BACKUP_PING_URL = (process.env.BACKUP_PING_URL || '').replace(/\/$/, '');
const A_GARDER = 14;
const PREFIXE = 'gmq-';

async function ping(suffixe: string): Promise<void> {
  if (!BACKUP_PING_URL) return;
  try {
    await fetch(BACKUP_PING_URL + suffixe, { signal: AbortSignal.timeout(10_000) });
  } catch (err) {
    console.error(`Ping de surveillance impossible : ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function sauvegarder(): Promise<void> {
  const { default: db } = await import('./db.js');
  const { ecrireReglage } = await import('./abonnements.js');
  mkdirSync(BACKUP_DIR, { recursive: true });
  const horodatage = new Date().toISOString().replace(/[:.]/g, '-');
  const fichier = join(BACKUP_DIR, `${PREFIXE}${horodatage}.db`);
  await db.backup(fichier);
  const taille = statSync(fichier).size;

  // Rotation : on garde les A_GARDER plus récentes (le nom est horodaté, l'ordre alphabétique suffit)
  const anciennes = readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith(PREFIXE) && f.endsWith('.db'))
    .sort()
    .reverse()
    .slice(A_GARDER);
  for (const f of anciennes) unlinkSync(join(BACKUP_DIR, f));

  ecrireReglage('derniere_sauvegarde', { date: new Date().toISOString(), taille_octets: taille, fichier: fichier.split('/').pop() });
  console.log(`Sauvegarde faite : ${fichier} (${taille} octets) ; ${anciennes.length} ancienne(s) supprimée(s).`);
}

try {
  await sauvegarder();
  await ping('');
} catch (err) {
  console.error(`Échec de la sauvegarde : ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
  await ping('/fail');
  process.exitCode = 1;
}
