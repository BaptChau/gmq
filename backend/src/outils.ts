// Petits utilitaires partagés : dates, limitation de débit, appareil, IP, codes.
import { randomInt } from 'node:crypto';

/** Fuseau des dates « du jour » (échéances, activation des abonnements). */
const FUSEAU = process.env.TZ_APP || 'Europe/Paris';
const FORMAT_JOUR = new Intl.DateTimeFormat('sv-SE', { timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Date du jour 'YYYY-MM-DD' (heure de Paris). */
export function aujourdhui(maintenant: Date = new Date()): string {
  return FORMAT_JOUR.format(maintenant);
}

/** Ajoute des jours à une date 'YYYY-MM-DD'. */
export function ajouterJours(date: string, jours: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

/**
 * Date SQLite `datetime('now')` ('YYYY-MM-DD HH:MM:SS', UTC) => ISO 8601.
 * Les valeurs déjà ISO (ou null) sont renvoyées telles quelles.
 */
export function isoDepuisSql(valeur: string | null | undefined): string | null {
  if (!valeur) return null;
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(valeur) ? `${valeur.replace(' ', 'T')}Z` : valeur;
}

/** Date au format SQLite `datetime('now')` (UTC), pour comparer avec les colonnes cree_le. */
export function sqlDepuisDate(d: Date): string {
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/** Date ISO 'YYYY-MM-DD' réelle (refuse '2026-02-30'). */
export function dateValide(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return false;
  const d = new Date(`${valeur}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valeur;
}

/** Durées des périodes acceptées par le back-office. */
export const PERIODES_MS: Readonly<Record<string, number>> = {
  '24h': 24 * 3600 * 1000,
  '7j': 7 * 24 * 3600 * 1000,
  '30j': 30 * 24 * 3600 * 1000,
  '1an': 365 * 24 * 3600 * 1000,
};

/**
 * Limiteur de débit en mémoire (fenêtre glissante) : `depasse(cle)` enregistre un essai
 * et indique si la limite est dépassée ; `compter(cle)` lit sans enregistrer.
 */
export function limiteur(max: number, fenetreMs: number) {
  const essais = new Map<string, number[]>();
  const recents = (cle: string, maintenant: number): number[] => {
    const liste = (essais.get(cle) || []).filter((t) => maintenant - t < fenetreMs);
    if (liste.length) essais.set(cle, liste);
    else essais.delete(cle);
    return liste;
  };
  // Nettoyage périodique pour ne pas accumuler de clés
  setInterval(() => {
    const maintenant = Date.now();
    for (const cle of essais.keys()) recents(cle, maintenant);
  }, fenetreMs).unref();
  return {
    /** Enregistre un essai ; true si la limite était déjà atteinte (essai refusé, non compté). */
    depasse(cle: string): boolean {
      const maintenant = Date.now();
      const liste = recents(cle, maintenant);
      if (liste.length >= max) return true;
      liste.push(maintenant);
      essais.set(cle, liste);
      return false;
    },
    /** Enregistre un essai sans jamais refuser ; renvoie le nombre d'essais dans la fenêtre. */
    noter(cle: string): number {
      const maintenant = Date.now();
      const liste = recents(cle, maintenant);
      liste.push(maintenant);
      essais.set(cle, liste);
      return liste.length;
    },
    compter(cle: string): number {
      return recents(cle, Date.now()).length;
    },
    effacer(cle: string): void {
      essais.delete(cle);
    },
  };
}

/** Appareil lisible à partir du User-Agent (heuristique simple), ex. « iPhone · Safari ». */
export function appareil(userAgent: string | undefined): string | null {
  if (!userAgent) return null;
  const ua = userAgent;
  const systeme = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Macintosh|Mac OS X/.test(ua)
            ? 'Mac'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  const navigateur = /Edg\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser/.test(ua)
      ? 'Samsung Internet'
      : /OPR\/|Opera/.test(ua)
        ? 'Opera'
        : /Firefox\/|FxiOS/.test(ua)
          ? 'Firefox'
          : /Chrome\/|CriOS/.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : null;
  if (!systeme && !navigateur) return 'Autre';
  return [systeme, navigateur].filter(Boolean).join(' · ');
}

/** IP tronquée pour les logs : /24 en IPv4, /48 en IPv6. */
export function ipTronquee(ip: string | undefined): string | null {
  if (!ip) return null;
  const v4 = ip.replace(/^::ffff:/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v4)) return v4.split('.').slice(0, 3).join('.') + '.0/24';
  if (ip.includes(':')) {
    // Développe « :: » pour garder les 3 premiers groupes
    const [tete = '', queue = ''] = ip.split('::');
    const g1 = tete ? tete.split(':') : [];
    const g2 = queue ? queue.split(':') : [];
    const groupes = [...g1, ...Array(Math.max(0, 8 - g1.length - g2.length)).fill('0'), ...g2];
    return groupes.slice(0, 3).join(':') + '::/48';
  }
  return null;
}

// Alphabet sans caractères ambigus (0/O, 1/I/L)
const ALPHABET_CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Code d'incident lisible 'XXXX-XX'. */
export function genererCodeRequete(): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET_CODE[randomInt(ALPHABET_CODE.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

/** Texte non vide une fois les espaces retirés. */
export function texteNonVide(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && valeur.trim() !== '';
}

/** Masque un email pour l'affichage : « j•••@orange.fr ». */
export function emailMasque(email: string): string {
  const [local = '', domaine = ''] = email.split('@');
  return `${local.slice(0, 1)}•••@${domaine}`;
}
