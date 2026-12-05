// Routes du back-office (montées sur /api/admin). Jeton admin obligatoire (rôle `admin`),
// jamais accessible avec un jeton exploitant. En production, nginx ne les expose que sur backof.*.
import { Router } from 'express';
import type { Request } from 'express';
import db from '../db.js';
import {
  adminConnecte,
  adminRequis,
  enrolementRequis,
  signerJetonAdmin,
  signerJetonEnrolement,
  verifierCodeActivation,
} from '../auth.js';
import { evenement, memoriserBase } from '../journalisation/requetes.js';
import { limiteur } from '../outils.js';
import { genererSecret, uriOtpauth, verifierCode } from './totp.js';
import { corpsObjet, lirePeriode } from './commun.js';
import { CATEGORIES_JOURNAL, journalCsv, journaliser, listerJournal } from './journal.js';
import type { CategorieJournal } from './journal.js';
import { routesExploitants } from './exploitants.js';
import { routesLogs } from './logs.js';
import { routesAbonnements } from './abonnements.js';
import { routesTableauDeBord } from './tableau-de-bord.js';
import type { Admin, AdminPublic } from '../types.js';

const router = Router();
router.use(memoriserBase);

export function adminPublic(a: Admin): AdminPublic {
  return { id: a.id, identifiant: a.identifiant, nom: a.nom };
}

/* -------------------------- CONNEXION ADMIN -------------------------- */

// Un code TOTP n'a que 6 chiffres : 5 échecs par identifiant sur 15 minutes, puis 429.
const MAX_ECHECS = 5;
const echecs = limiteur(MAX_ECHECS, 15 * 60 * 1000);
const MESSAGE_TROP = 'Trop de tentatives. Réessayez dans quelques minutes.';
const selectAdminParIdentifiant = db.prepare<[string], Admin>('SELECT * FROM admins WHERE identifiant = ?');
const selectAdmin = db.prepare<[number], Admin>('SELECT * FROM admins WHERE id = ?');

/**
 * Connexion : identifiant + code.
 * - Admin enrôlé : le code est celui de l'application d'authentification => session.
 * - Première connexion (pas encore enrôlé) : le code est le code d'activation donné
 *   par `npm run admin` => secret TOTP à scanner et jeton d'enrôlement.
 * Les deux cas répondent la même erreur en cas d'échec (pas d'indice sur le compte).
 */
router.post('/login', (req, res) => {
  const body = corpsObjet(req);
  const identifiant = String(body.identifiant ?? '').trim().toLowerCase();
  const code = body.code;
  if (echecs.compter(identifiant) >= MAX_ECHECS) return res.status(429).json({ error: MESSAGE_TROP });
  const admin = identifiant ? selectAdminParIdentifiant.get(identifiant) : undefined;
  const refuser = () => {
    const n = echecs.noter(identifiant);
    evenement(req, 'Connexion admin échouée', {
      niveau: n >= MAX_ECHECS ? 'alerte' : 'info',
      details: { identifiant, echecs: n },
    });
    res.status(401).json({ error: 'Identifiant ou code incorrect', essais_restants: Math.max(0, MAX_ECHECS - n) });
  };
  if (!admin) return refuser();

  if (!admin.totp_secret) {
    // Première connexion : code d'activation, puis préparation de l'enrôlement
    if (!verifierCodeActivation(admin, code)) return refuser();
    echecs.effacer(identifiant);
    const secret = genererSecret();
    db.prepare('UPDATE admins SET totp_secret_attente = ? WHERE id = ?').run(secret, admin.id);
    return res.json({
      enrolement: { jeton: signerJetonEnrolement(admin), secret, uri: uriOtpauth(secret, admin.identifiant) },
    });
  }

  const pas = verifierCode(admin.totp_secret, code, admin.totp_dernier_pas);
  if (pas == null) return refuser();
  // Mémorise le pas utilisé : le même code ne pourra pas resservir
  db.prepare('UPDATE admins SET totp_dernier_pas = ? WHERE id = ?').run(pas, admin.id);
  echecs.effacer(identifiant);
  req.admin = admin;
  journaliser(req, 'admin_connexion');
  res.json({ token: signerJetonAdmin(admin), admin: adminPublic(admin) });
});

// Fin de l'enrôlement : premier code de l'application ; le secret devient définitif,
// le code d'activation est consommé, la session s'ouvre.
router.post('/enrolement', enrolementRequis, (req, res) => {
  const admin = adminConnecte(req);
  if (echecs.compter(admin.identifiant) >= MAX_ECHECS) return res.status(429).json({ error: MESSAGE_TROP });
  if (admin.totp_secret || !admin.totp_secret_attente)
    return res.status(409).json({ error: 'Enrôlement déjà terminé ou expiré. Reconnectez-vous.' });
  const pas = verifierCode(admin.totp_secret_attente, corpsObjet(req).code);
  if (pas == null) {
    const n = echecs.noter(admin.identifiant);
    return res
      .status(400)
      .json({ error: "Code incorrect. Vérifiez que l'heure du téléphone est à jour.", essais_restants: Math.max(0, MAX_ECHECS - n) });
  }
  db.prepare(
    `UPDATE admins SET totp_secret = totp_secret_attente, totp_secret_attente = NULL, totp_dernier_pas = ?,
       activation_hash = NULL, activation_expire = NULL WHERE id = ?`
  ).run(pas, admin.id);
  echecs.effacer(admin.identifiant);
  journaliser(req, 'admin_enrolement');
  journaliser(req, 'admin_connexion');
  const maj = selectAdmin.get(admin.id)!;
  res.json({ token: signerJetonAdmin(maj), admin: adminPublic(maj) });
});

// Tout le reste exige une session admin
router.use(adminRequis);

router.get('/me', (req, res) => res.json(adminPublic(adminConnecte(req))));

/* ------------------------------ JOURNAL ------------------------------ */

const PERIODES_JOURNAL = ['7j', '30j', '1an'] as const;

function filtresJournal(req: Request) {
  const periode = lirePeriode(req, PERIODES_JOURNAL, '30j');
  if (!periode) return { erreur: 'periode invalide (attendu : 7j, 30j ou 1an)' };
  const { categorie, exploitant_id } = req.query;
  if (categorie !== undefined && categorie !== '' && !CATEGORIES_JOURNAL.includes(categorie as CategorieJournal))
    return { erreur: `categorie invalide (attendu : ${CATEGORIES_JOURNAL.join(', ')})` };
  let exploitantId: number | undefined;
  if (exploitant_id !== undefined && exploitant_id !== '') {
    if (typeof exploitant_id !== 'string' || !/^\d+$/.test(exploitant_id)) return { erreur: 'exploitant_id invalide' };
    exploitantId = Number(exploitant_id);
  }
  return {
    filtres: {
      categorie: categorie ? (categorie as CategorieJournal) : undefined,
      exploitantId,
      depuis: new Date(Date.now() - periode.ms),
    },
  };
}

router.get('/journal', (req, res) => {
  const f = filtresJournal(req);
  if ('erreur' in f) return res.status(400).json({ error: f.erreur });
  res.json({ items: listerJournal({ ...f.filtres, limite: 500 }) });
});

router.get('/journal.csv', (req, res) => {
  const f = filtresJournal(req);
  if ('erreur' in f) return res.status(400).json({ error: f.erreur });
  journaliser(req, 'export_journal', null, { categorie: f.filtres.categorie ?? null });
  const csv = journalCsv(listerJournal({ ...f.filtres, limite: 5000 }));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="journal-gmq-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
});

routesTableauDeBord(router);
routesExploitants(router);
routesLogs(router);
routesAbonnements(router);

export default router;
