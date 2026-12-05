// Journal d'audit du back-office (table admin_journal, base principale, conservé 1 an).
import type { Request } from 'express';
import db from '../db.js';
import { isoDepuisSql, sqlDepuisDate } from '../outils.js';
import type { AdminPublic } from '../types.js';

export type CategorieJournal = 'compte' | 'mot_de_passe' | 'abonnement' | 'consultation' | 'admin';
export const CATEGORIES_JOURNAL: readonly CategorieJournal[] = ['compte', 'mot_de_passe', 'abonnement', 'consultation', 'admin'];

// Catégorie de chaque action (les actions « statut » et « mot_de_passe » viennent de l'ancien back-office)
const CATEGORIE_ACTION: Readonly<Record<string, CategorieJournal>> = {
  validation: 'compte',
  refus: 'compte',
  gel: 'compte',
  reactivation: 'compte',
  fermeture_sessions: 'compte',
  statut: 'compte',
  lien_mot_de_passe: 'mot_de_passe',
  mot_de_passe: 'mot_de_passe',
  abonnement: 'abonnement',
  abonnement_supprime: 'abonnement',
  reglages_abonnements: 'abonnement',
  abonnements_desactives: 'abonnement',
  formules: 'abonnement',
  consultation_broutards: 'consultation',
  consultation_log: 'consultation',
  export_journal: 'consultation',
  admin_connexion: 'admin',
  admin_enrolement: 'admin',
};

export function categorieAction(action: string): CategorieJournal {
  return CATEGORIE_ACTION[action] ?? 'admin';
}

/** Inscrit une action d'admin au journal. */
export function journaliser(
  req: Request,
  action: string,
  exploitantId: number | null = null,
  details: Record<string, unknown> | null = null
): void {
  db.prepare('INSERT INTO admin_journal (admin_id, action, exploitant_id, details) VALUES (?, ?, ?, ?)').run(
    req.admin?.id ?? null,
    action,
    exploitantId,
    details ? JSON.stringify({ ...details, code: req.codeRequete }) : JSON.stringify({ code: req.codeRequete })
  );
}

/** Supprime les entrées de plus d'un an. */
export function purgerJournal(maintenant: Date = new Date()): number {
  const limite = sqlDepuisDate(new Date(maintenant.getTime() - 365 * 24 * 3600 * 1000));
  return db.prepare('DELETE FROM admin_journal WHERE cree_le < ?').run(limite).changes;
}

const jourFr = (d: unknown): string =>
  typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '';

/** Détail lisible d'une entrée, pour l'écran et l'export CSV. */
function detailLisible(action: string, d: Record<string, unknown>): string {
  const s = (k: string): string => (typeof d[k] === 'string' ? (d[k] as string) : '');
  switch (action) {
    case 'validation':
      return 'Compte validé';
    case 'refus':
      return `Inscription refusée${s('motif') ? ` · motif : ${s('motif')}` : ''}${s('email') ? ` (${s('email')})` : ''}`;
    case 'gel':
      return `Compte gelé${s('motif') ? ` · motif : ${s('motif')}` : ''}${s('precision') ? ` · ${s('precision')}` : ''}`;
    case 'reactivation':
      return 'Compte réactivé';
    case 'fermeture_sessions':
      return 'Sessions fermées sur tous ses appareils';
    case 'statut':
      return `Statut : ${s('avant')} → ${s('apres')}`;
    case 'lien_mot_de_passe':
      return `Lien de nouveau mot de passe envoyé · valable 1 heure${d.fermer_sessions ? ' · sessions fermées' : ''}`;
    case 'mot_de_passe':
      return 'Mot de passe changé (ancien back-office)';
    case 'abonnement': {
      const formule = s('formule');
      const periode = s('debut') || s('fin') ? ` du ${jourFr(d.debut) || '…'} au ${jourFr(d.fin) || '…'}` : '';
      return `${d.offert ? 'Accès offert · ' : ''}${s('statut')} ${formule}${periode}`.trim();
    }
    case 'abonnement_supprime':
      return 'Abonnement supprimé';
    case 'reglages_abonnements':
      return `Abonnements programmés au ${jourFr(d.date_activation)} · essai ${String(d.essai_jours ?? '')} jours`;
    case 'abonnements_desactives':
      return "Abonnements désactivés : l'app redevient gratuite";
    case 'formules':
      return 'Formules modifiées';
    case 'consultation_broutards':
      return 'A consulté ses broutards (lecture seule)';
    case 'consultation_log':
      return `A consulté le log ${s('code_log')}`.trim();
    case 'export_journal':
      return 'Export CSV du journal';
    case 'admin_connexion':
      return 'Connexion au back-office · code à 6 chiffres';
    case 'admin_enrolement':
      return 'Double authentification activée';
    default:
      return action;
  }
}

interface LigneJournal {
  id: number;
  action: string;
  details: string | null;
  cree_le: string;
  admin_id: number | null;
  admin_identifiant: string | null;
  admin_nom: string | null;
  exploitant_id: number | null;
  exploitant_nom: string | null;
  exploitant_email: string | null;
}

export interface EntreeJournal {
  id: number;
  ts: string | null;
  admin: AdminPublic | null;
  categorie: CategorieJournal;
  action: string;
  exploitant: { id: number; nom: string } | null;
  detail: string;
}

export interface FiltresJournal {
  categorie?: CategorieJournal;
  exploitantId?: number;
  depuis?: Date;
  limite?: number;
}

/** Entrées du journal, les plus récentes d'abord. */
export function listerJournal(f: FiltresJournal = {}): EntreeJournal[] {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (f.exploitantId != null) {
    conditions.push('j.exploitant_id = ?');
    params.push(f.exploitantId);
  }
  if (f.depuis) {
    conditions.push('j.cree_le >= ?');
    params.push(sqlDepuisDate(f.depuis));
  }
  if (f.categorie) {
    const actions = Object.entries(CATEGORIE_ACTION)
      .filter(([, c]) => c === f.categorie)
      .map(([a]) => a);
    if (f.categorie === 'admin') {
      // Catégorie par défaut des actions inconnues
      conditions.push(`j.action NOT IN (${Object.keys(CATEGORIE_ACTION).filter((a) => !actions.includes(a)).map(() => '?').join(', ')})`);
      params.push(...Object.keys(CATEGORIE_ACTION).filter((a) => !actions.includes(a)));
    } else {
      conditions.push(`j.action IN (${actions.map(() => '?').join(', ')})`);
      params.push(...actions);
    }
  }
  params.push(Math.min(Math.max(f.limite ?? 500, 1), 5000));
  const lignes = db
    .prepare<unknown[], LigneJournal>(
      `SELECT j.id, j.action, j.details, j.cree_le, j.admin_id, a.identifiant AS admin_identifiant, a.nom AS admin_nom,
              j.exploitant_id, e.nom AS exploitant_nom, e.email AS exploitant_email
       FROM admin_journal j
       LEFT JOIN admins a ON a.id = j.admin_id
       LEFT JOIN exploitants e ON e.id = j.exploitant_id
       ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
       ORDER BY j.id DESC LIMIT ?`
    )
    .all(...params);
  return lignes.map((l) => {
    let details: Record<string, unknown> = {};
    try {
      const brut: unknown = l.details ? JSON.parse(l.details) : {};
      if (brut && typeof brut === 'object') details = brut as Record<string, unknown>;
    } catch {
      /* détails illisibles */
    }
    return {
      id: l.id,
      ts: isoDepuisSql(l.cree_le),
      admin: l.admin_id != null && l.admin_identifiant != null ? { id: l.admin_id, identifiant: l.admin_identifiant, nom: l.admin_nom } : null,
      categorie: categorieAction(l.action),
      action: l.action,
      exploitant:
        l.exploitant_id != null
          ? { id: l.exploitant_id, nom: l.exploitant_nom || l.exploitant_email || `n° ${l.exploitant_id}` }
          : null,
      detail: detailLisible(l.action, details),
    };
  });
}

/** Export CSV (séparateur « ; », pour Excel en français). */
export function journalCsv(entrees: EntreeJournal[]): string {
  const cellule = (v: string): string => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lignes = [['Date', 'Admin', 'Catégorie', 'Action', 'Exploitant', 'Détail'].join(';')];
  for (const e of entrees)
    lignes.push(
      [e.ts ?? '', e.admin ? e.admin.nom || e.admin.identifiant : '', e.categorie, e.action, e.exploitant?.nom ?? '', e.detail]
        .map((v) => cellule(String(v)))
        .join(';')
    );
  return '﻿' + lignes.join('\r\n') + '\r\n';
}
