import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import db from './db.js';
import type { Admin, ExploitantConnecte, ExploitantPublic, StatutCompte } from './types.js';

// Secret de signature des jetons JWT.
// En production, JWT_SECRET DOIT être défini (voir .env). En dev on tolère un défaut.
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-a-changer';
type Duree = NonNullable<SignOptions['expiresIn']>;
const JWT_EXPIRES_IN = (process.env.JWT_EXPIRES_IN || '7d') as Duree;
const ADMIN_JWT_EXPIRES_IN = (process.env.ADMIN_JWT_EXPIRES_IN || '8h') as Duree;

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET doit être défini en production.');
  process.exit(1);
}

// Les jetons admin portent un rôle : un jeton exploitant n'ouvre jamais le back-office, et inversement.
const ROLE_ADMIN = 'admin';
// Jeton de courte durée remis après le code d'activation : il ne sert qu'à finir l'enrôlement TOTP.
const ROLE_ENROLEMENT = 'admin-enrolement';

export function hacherMotDePasse(motDePasse: string): string {
  return bcrypt.hashSync(motDePasse, 10);
}

export function verifierMotDePasse(motDePasse: string, hash: string): boolean {
  return bcrypt.compareSync(motDePasse, hash);
}

/** Jeton de session d'un exploitant ; `v` permet de fermer ses sessions (jeton_version). */
export function signerJeton(exploitant: ExploitantPublic & { jeton_version?: number }): string {
  return jwt.sign(
    { id: exploitant.id, email: exploitant.email, nom: exploitant.nom, v: exploitant.jeton_version ?? 0 },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

/** Message renvoyé (403) quand un compte existe mais ne peut pas se connecter. */
export function messageStatut(statut: StatutCompte): string | null {
  if (statut === 'en_attente') return "Votre compte est en cours de validation. Vous recevrez un email dès qu'il sera prêt.";
  if (statut === 'gele') return 'Votre compte est suspendu. Contactez le support.';
  return null;
}

function lireJeton(req: Request): string | null {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

/** Charge utile d'un jeton bien signé, ou null (absent, illisible, expiré). */
function chargeUtile(req: Request): Record<string, unknown> | null | 'absent' {
  const token = lireJeton(req);
  if (!token) return 'absent';
  try {
    const payload: unknown = jwt.verify(token, JWT_SECRET);
    return typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const selectSession = db.prepare<[number], ExploitantConnecte>(
  'SELECT id, email, nom, statut, jeton_version FROM exploitants WHERE id = ?'
);

/**
 * Exploitant d'un jeton exploitant valide (compte existant, session non fermée), sinon null.
 * Ne regarde pas le statut du compte.
 */
export function exploitantDuJeton(req: Request): ExploitantConnecte | null {
  const p = chargeUtile(req);
  if (!p || p === 'absent' || p.role !== undefined || typeof p.id !== 'number') return null;
  const exploitant = selectSession.get(p.id);
  const version = typeof p.v === 'number' ? p.v : 0;
  if (!exploitant || exploitant.jeton_version !== version) return null;
  return exploitant;
}

/**
 * Middleware Express : exige un jeton exploitant valide et attache req.exploitant.
 * Le compte est relu en base à chaque requête : un gel ou la fermeture des sessions
 * prend effet immédiatement.
 */
export function authRequis(req: Request, res: Response, next: NextFunction): void {
  if (chargeUtile(req) === 'absent') {
    res.status(401).json({ error: 'Authentification requise' });
    return;
  }
  const exploitant = exploitantDuJeton(req);
  if (!exploitant) {
    res.status(401).json({ error: 'Session invalide ou expirée' });
    return;
  }
  const bloque = messageStatut(exploitant.statut);
  if (bloque) {
    res.status(403).json({ error: bloque, statut: exploitant.statut });
    return;
  }
  req.exploitant = exploitant;
  next();
}

/**
 * Exploitant connecté d'une requête passée par `authRequis`.
 * Lève une erreur si le middleware n'a pas été appliqué (erreur de programmation).
 */
export function exploitantConnecte(req: Request): ExploitantConnecte {
  if (!req.exploitant) throw new Error('authRequis doit précéder cette route');
  return req.exploitant;
}

/* ---------------- Liens de nouveau mot de passe ---------------- */

export const MOT_DE_PASSE_NOUVEAU_MIN = 8;
const LIEN_MDP_DUREE_MS = 3600 * 1000;

const hacherJeton = (jeton: string): string => createHash('sha256').update(jeton).digest('hex');

/** Crée un lien (1 h, usage unique) : renvoie le jeton en clair, seul son hash est stocké. */
export function creerLienMotDePasse(exploitantId: number, adminId: number | null = null): { jeton: string; expire_le: string } {
  const jeton = randomBytes(32).toString('base64url');
  const expire_le = new Date(Date.now() + LIEN_MDP_DUREE_MS).toISOString();
  db.prepare('INSERT INTO reinitialisations_mdp (exploitant_id, jeton_hash, expire_le, admin_id) VALUES (?, ?, ?, ?)').run(
    exploitantId,
    hacherJeton(jeton),
    expire_le,
    adminId
  );
  return { jeton, expire_le };
}

/**
 * Consomme un lien : change le mot de passe et ferme les sessions. Renvoie l'id de
 * l'exploitant, ou null si le jeton est inconnu, expiré ou déjà utilisé.
 */
export const consommerLienMotDePasse = db.transaction((jeton: string, motDePasse: string): number | null => {
  const lien = db
    .prepare<[string], { id: number; exploitant_id: number; expire_le: string; utilise_le: string | null }>(
      'SELECT id, exploitant_id, expire_le, utilise_le FROM reinitialisations_mdp WHERE jeton_hash = ?'
    )
    .get(hacherJeton(jeton));
  if (!lien || lien.utilise_le || !(new Date(lien.expire_le) > new Date())) return null;
  const maintenant = new Date().toISOString();
  // Le lien utilisé et tous les autres liens en cours de ce compte deviennent inutilisables
  db.prepare('UPDATE reinitialisations_mdp SET utilise_le = ? WHERE exploitant_id = ? AND utilise_le IS NULL').run(
    maintenant,
    lien.exploitant_id
  );
  db.prepare('UPDATE exploitants SET mot_de_passe = ?, jeton_version = jeton_version + 1 WHERE id = ?').run(
    hacherMotDePasse(motDePasse),
    lien.exploitant_id
  );
  return lien.exploitant_id;
});

/* ---------------- Code d'activation (première connexion admin) ---------------- */

/** Durée de validité d'un code d'activation. */
export const ACTIVATION_HEURES = 24;
const ALPHABET_ACTIVATION = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans 0/O ni 1/I

/** Code aléatoire de 16 caractères (80 bits), présenté par groupes : ABCD-EFGH-JKLM-NPQR. */
export function genererCodeActivation(): string {
  const brut = [...randomBytes(16)].map((o) => ALPHABET_ACTIVATION[o % ALPHABET_ACTIVATION.length]).join('');
  return (brut.match(/.{4}/g) ?? []).join('-');
}

// Les tirets, espaces et la casse sont ignorés à la saisie
function normaliserCodeActivation(code: unknown): string {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hacherCodeActivation(code: unknown): string {
  return createHash('sha256').update(normaliserCodeActivation(code)).digest('hex');
}

/** Vérifie un code d'activation saisi contre l'admin (hash + expiration). */
export function verifierCodeActivation(admin: Admin, code: unknown, maintenant: Date = new Date()): boolean {
  if (!admin.activation_hash || !admin.activation_expire) return false;
  // Date ISO (UTC) ; une date illisible donne NaN et est donc refusée
  if (!(new Date(admin.activation_expire) > maintenant)) return false;
  const saisi = Buffer.from(hacherCodeActivation(code), 'hex');
  const attendu = Buffer.from(admin.activation_hash, 'hex');
  return saisi.length === attendu.length && timingSafeEqual(saisi, attendu);
}

export function signerJetonAdmin(admin: Admin): string {
  return jwt.sign({ id: admin.id, identifiant: admin.identifiant, role: ROLE_ADMIN, v: admin.jeton_version }, JWT_SECRET, {
    expiresIn: ADMIN_JWT_EXPIRES_IN,
  });
}

export function signerJetonEnrolement(admin: Admin): string {
  return jwt.sign({ id: admin.id, role: ROLE_ENROLEMENT, v: admin.jeton_version }, JWT_SECRET, { expiresIn: '15m' });
}

const selectAdmin = db.prepare<[number], Admin>('SELECT * FROM admins WHERE id = ?');

// Fabrique un middleware qui exige un jeton admin du rôle donné et attache req.admin.
function exigerJetonAdmin(role: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const p = chargeUtile(req);
    if (p === 'absent') {
      res.status(401).json({ error: 'Authentification requise' });
      return;
    }
    const admin = p && p.role === role && typeof p.id === 'number' ? selectAdmin.get(p.id) : undefined;
    if (!admin || !p || p.v !== admin.jeton_version) {
      res.status(401).json({ error: 'Session invalide ou expirée' });
      return;
    }
    req.admin = admin;
    next();
  };
}

/** Middleware Express : exige une session administrateur. */
export const adminRequis = exigerJetonAdmin(ROLE_ADMIN);

/** Middleware Express : exige un jeton d'enrôlement (première connexion en cours). */
export const enrolementRequis = exigerJetonAdmin(ROLE_ENROLEMENT);

/** Admin connecté d'une requête passée par `adminRequis`. */
export function adminConnecte(req: Request): Admin {
  if (!req.admin) throw new Error('adminRequis doit précéder cette route');
  return req.admin;
}
