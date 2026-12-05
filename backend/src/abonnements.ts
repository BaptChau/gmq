// Abonnements : réglages globaux, formules, abonnement de chaque exploitant et accès.
// L'application est gratuite tant que l'état n'est pas `actif` (programmé ET date atteinte) :
// avant, aucun exploitant n'est jamais limité pour une raison d'abonnement.
import type { NextFunction, Request, Response } from 'express';
import db from './db.js';
import { ajouterJours, aujourdhui, dateValide } from './outils.js';
import type {
  Abonnement,
  AbonnementLigne,
  Acces,
  CodeFormule,
  Formule,
  ReglagesAbonnements,
  StatutAbonnement,
} from './types.js';

export const CODES_FORMULE: readonly CodeFormule[] = ['gratuit', 'standard', 'pro'];
export const STATUTS_ABONNEMENT: readonly StatutAbonnement[] = ['essai', 'actif', 'impaye', 'annule', 'expire'];
// Statuts qui donnent accès à l'application (avec une date de fin non dépassée)
const STATUTS_DONNANT_ACCES: readonly StatutAbonnement[] = ['essai', 'actif'];

/* ------------------------------ Réglages ------------------------------ */

type ReglagesStockes = Omit<ReglagesAbonnements, 'etat'> & { etat: 'gratuit' | 'programme' };

const REGLAGES_DEFAUT: ReglagesStockes = {
  etat: 'gratuit',
  date_activation: null,
  essai_jours: 30,
  nouveaux: 'essai',
  sans_abonnement: 'lecture_seule',
  prevenir_email: true,
};

/** Lit une valeur JSON de la table reglages. */
export function lireReglage<T>(cle: string): T | null {
  const ligne = db.prepare<[string], { valeur: string }>('SELECT valeur FROM reglages WHERE cle = ?').get(cle);
  if (!ligne) return null;
  try {
    return JSON.parse(ligne.valeur) as T;
  } catch {
    return null;
  }
}

export function ecrireReglage(cle: string, valeur: unknown): void {
  db.prepare(
    'INSERT INTO reglages (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur'
  ).run(cle, JSON.stringify(valeur));
}

function reglagesStockes(): ReglagesStockes {
  return { ...REGLAGES_DEFAUT, ...(lireReglage<Partial<ReglagesStockes>>('abonnements') ?? {}) };
}

/** Réglages avec l'état effectif : `actif` = programmé et date d'activation atteinte. */
export function reglagesAbonnements(jour: string = aujourdhui()): ReglagesAbonnements {
  const r = reglagesStockes();
  const actif = r.etat === 'programme' && r.date_activation != null && r.date_activation <= jour;
  return { ...r, etat: actif ? 'actif' : r.etat };
}

/** Valide le corps de PUT /abonnements/reglages ; renvoie { erreur } ou { valeurs }. */
export function validerReglages(
  body: Record<string, unknown>,
  jour: string = aujourdhui()
): { erreur: string } | { valeurs: ReglagesStockes } {
  const actuels = reglagesStockes();
  const { date_activation, essai_jours, nouveaux, sans_abonnement, prevenir_email } = body;
  if (!dateValide(date_activation)) return { erreur: "Date d'activation invalide (AAAA-MM-JJ attendu)" };
  // Une date déjà en vigueur peut être conservée ; une nouvelle date ne peut pas être passée
  if (date_activation < jour && date_activation !== actuels.date_activation)
    return { erreur: "La date d'activation ne peut pas être passée" };
  if (typeof essai_jours !== 'number' || !Number.isInteger(essai_jours) || essai_jours < 0 || essai_jours > 365)
    return { erreur: "Durée d'essai invalide (0 à 365 jours)" };
  if (nouveaux !== 'essai' && nouveaux !== 'gratuit') return { erreur: "nouveaux invalide (attendu : essai ou gratuit)" };
  if (sans_abonnement !== 'lecture_seule' && sans_abonnement !== 'bloque')
    return { erreur: 'sans_abonnement invalide (attendu : lecture_seule ou bloque)' };
  if (typeof prevenir_email !== 'boolean') return { erreur: 'prevenir_email doit être vrai ou faux' };
  return {
    valeurs: { etat: 'programme', date_activation, essai_jours, nouveaux, sans_abonnement, prevenir_email },
  };
}

export function enregistrerReglages(valeurs: ReglagesStockes): void {
  ecrireReglage('abonnements', valeurs);
}

/** Retour à la gratuité immédiate (les autres réglages sont conservés). */
export function desactiverAbonnements(): void {
  ecrireReglage('abonnements', { ...reglagesStockes(), etat: 'gratuit', date_activation: null });
}

/* ------------------------------ Formules ------------------------------ */

interface FormuleLigne {
  code: CodeFormule;
  libelle: string;
  prix_annuel_centimes: number | null;
  limite: number | null;
  proposee: number;
}

export function listerFormules(seulementProposees = false): Formule[] {
  return db
    .prepare<[], FormuleLigne>(
      `SELECT code, libelle, prix_annuel_centimes, limite, proposee FROM formules
       ${seulementProposees ? 'WHERE proposee = 1' : ''} ORDER BY ordre, code`
    )
    .all()
    .map((f) => ({ ...f, proposee: f.proposee === 1 }));
}

/** Valide le corps de PUT /abonnements/formules ({ formules: [...] }). */
export function validerFormules(body: Record<string, unknown>): { erreur: string } | { valeurs: Formule[] } {
  const liste = body.formules;
  if (!Array.isArray(liste) || liste.length === 0) return { erreur: 'formules attendu (liste)' };
  const valeurs: Formule[] = [];
  const vus = new Set<string>();
  for (const brut of liste as unknown[]) {
    if (typeof brut !== 'object' || brut === null) return { erreur: 'Formule invalide' };
    const f = brut as Record<string, unknown>;
    if (!CODES_FORMULE.includes(f.code as CodeFormule)) return { erreur: 'Formule inconnue (attendu : gratuit, standard ou pro)' };
    const code = f.code as CodeFormule;
    if (vus.has(code)) return { erreur: `Formule ${code} en double` };
    vus.add(code);
    if (typeof f.libelle !== 'string' || !f.libelle.trim()) return { erreur: `Libellé requis pour la formule ${code}` };
    const prix = f.prix_annuel_centimes;
    if (prix != null && (typeof prix !== 'number' || !Number.isInteger(prix) || prix < 0))
      return { erreur: `Prix invalide pour la formule ${code} (centimes, entier positif ou null)` };
    const limite = f.limite;
    if (limite != null && (typeof limite !== 'number' || !Number.isInteger(limite) || limite < 0))
      return { erreur: `Limite invalide pour la formule ${code} (entier positif ou null)` };
    if (typeof f.proposee !== 'boolean') return { erreur: `proposee doit être vrai ou faux (formule ${code})` };
    valeurs.push({
      code,
      libelle: f.libelle.trim(),
      prix_annuel_centimes: (prix as number | null | undefined) ?? null,
      limite: (limite as number | null | undefined) ?? null,
      proposee: f.proposee,
    });
  }
  return { valeurs };
}

export const enregistrerFormules = db.transaction((formules: Formule[]) => {
  const maj = db.prepare(
    'UPDATE formules SET libelle = ?, prix_annuel_centimes = ?, limite = ?, proposee = ? WHERE code = ?'
  );
  for (const f of formules) maj.run(f.libelle, f.prix_annuel_centimes, f.limite, f.proposee ? 1 : 0, f.code);
});

/* ------------------------ Abonnement d'un exploitant ------------------------ */

export function abonnementPublic(a: AbonnementLigne | null | undefined): Abonnement | null {
  if (!a) return null;
  return { formule: a.formule, statut: a.statut, debut: a.debut, fin: a.fin, notes: a.notes, offert: a.offert === 1 };
}

export function getAbonnement(exploitantId: number): AbonnementLigne | null {
  return (
    db.prepare<[number], AbonnementLigne>('SELECT * FROM abonnements WHERE exploitant_id = ?').get(exploitantId) ?? null
  );
}

/** Champs d'un abonnement modifiables depuis le back-office. */
export type ValeursAbonnement = Pick<AbonnementLigne, 'formule' | 'statut' | 'debut' | 'fin' | 'notes' | 'offert'>;

/** Valide le corps de PUT /exploitants/:id/abonnement. */
export function validerAbonnement(body: Record<string, unknown>): { erreur: string } | { valeurs: ValeursAbonnement } {
  const { formule, statut = 'essai', debut, fin, notes, offert = false } = body;
  if (!CODES_FORMULE.includes(formule as CodeFormule)) return { erreur: 'Formule inconnue (attendu : gratuit, standard ou pro)' };
  if (!STATUTS_ABONNEMENT.includes(statut as StatutAbonnement)) return { erreur: "Statut d'abonnement inconnu" };
  const date = (v: unknown): string | null | false => (v == null || v === '' ? null : dateValide(v) ? v : false);
  const d = date(debut);
  const f = date(fin);
  if (d === false || f === false) return { erreur: 'Dates attendues au format AAAA-MM-JJ' };
  if (d && f && f < d) return { erreur: 'La date de fin précède la date de début' };
  if (notes != null && typeof notes !== 'string') return { erreur: 'Notes invalides' };
  if (typeof offert !== 'boolean') return { erreur: 'offert doit être vrai ou faux' };
  return {
    valeurs: {
      formule: formule as CodeFormule,
      statut: statut as StatutAbonnement,
      debut: d,
      fin: f,
      notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
      offert: offert ? 1 : 0,
    },
  };
}

export function enregistrerAbonnement(exploitantId: number, v: ValeursAbonnement): AbonnementLigne {
  db.prepare(
    `INSERT INTO abonnements (exploitant_id, formule, statut, debut, fin, notes, offert, maj_le)
     VALUES (@exploitant_id, @formule, @statut, @debut, @fin, @notes, @offert, datetime('now'))
     ON CONFLICT (exploitant_id) DO UPDATE SET
       formule = excluded.formule, statut = excluded.statut, debut = excluded.debut, fin = excluded.fin,
       notes = excluded.notes, offert = excluded.offert, maj_le = excluded.maj_le`
  ).run({ exploitant_id: exploitantId, ...v });
  return getAbonnement(exploitantId)!;
}

/** Un abonnement donne accès s'il est offert, ou si son statut le permet et que sa fin n'est pas dépassée. */
export function abonnementValide(a: AbonnementLigne | null, jour: string = aujourdhui()): boolean {
  if (!a) return false;
  if (a.offert === 1) return true;
  if (!STATUTS_DONNANT_ACCES.includes(a.statut)) return false;
  return !a.fin || a.fin >= jour;
}

/**
 * Fin de la période d'essai d'un exploitant sans abonnement :
 * comptes existants avant l'activation => date_activation + essai_jours ;
 * nouveaux inscrits => cree_le + essai_jours (si `nouveaux` = essai), null si `gratuit`.
 */
export function finEssai(creeLe: string, r: ReglagesAbonnements): string | null {
  if (!r.date_activation) return null;
  const inscription = creeLe.slice(0, 10);
  if (inscription < r.date_activation) return ajouterJours(r.date_activation, r.essai_jours);
  return r.nouveaux === 'essai' ? ajouterJours(inscription, r.essai_jours) : null;
}

/** Accès d'un exploitant à l'application. Toujours `complet` tant que les abonnements ne sont pas actifs. */
export function accesExploitant(exploitantId: number, r: ReglagesAbonnements = reglagesAbonnements()): Acces {
  if (r.etat !== 'actif') return 'complet';
  const jour = aujourdhui();
  if (abonnementValide(getAbonnement(exploitantId), jour)) return 'complet';
  const e = db.prepare<[number], { cree_le: string }>('SELECT cree_le FROM exploitants WHERE id = ?').get(exploitantId);
  if (!e) return r.sans_abonnement;
  const inscription = e.cree_le.slice(0, 10);
  // Nouveaux inscrits avec la formule Gratuit par défaut : accès complet
  if (inscription >= (r.date_activation ?? '') && r.nouveaux === 'gratuit') return 'complet';
  const fin = finEssai(e.cree_le, r);
  if (fin && jour < fin) return 'complet';
  return r.sans_abonnement;
}

export const MESSAGE_LECTURE_SEULE =
  'Votre abonnement a pris fin : vos données restent consultables. Choisissez une formule pour continuer à saisir.';
export const MESSAGE_BLOQUE = 'Votre abonnement a pris fin. Choisissez une formule pour continuer à utiliser GMQ.';

/**
 * Middleware (après authRequis) des routes métier : lecture seule => GET seuls autorisés ;
 * bloqué => tout est refusé. Sans effet tant que les abonnements ne sont pas actifs.
 */
export function accesRequis(req: Request, res: Response, next: NextFunction): void {
  const r = reglagesAbonnements();
  if (r.etat !== 'actif' || !req.exploitant) return next();
  const acces = accesExploitant(req.exploitant.id, r);
  if (acces === 'complet' || (acces === 'lecture_seule' && (req.method === 'GET' || req.method === 'HEAD'))) return next();
  res
    .status(403)
    .json({ error: acces === 'bloque' ? MESSAGE_BLOQUE : MESSAGE_LECTURE_SEULE, acces });
}
