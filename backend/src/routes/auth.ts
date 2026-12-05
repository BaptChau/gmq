// Comptes exploitants : inscription, connexion, compte connecté, mot de passe oublié.
import { Router } from 'express';
import type { Request } from 'express';
import db, { EMAIL_ANCIENNES_DONNEES } from '../db.js';
import {
  authRequis,
  consommerLienMotDePasse,
  creerLienMotDePasse,
  exploitantConnecte,
  hacherMotDePasse,
  messageStatut,
  MOT_DE_PASSE_NOUVEAU_MIN,
  signerJeton,
  verifierMotDePasse,
} from '../auth.js';
import { accesExploitant, abonnementPublic, getAbonnement } from '../abonnements.js';
import { evenement, memoriserBase } from '../journalisation/requetes.js';
import { emails, envoyerEnArrierePlan } from '../mail.js';
import { appareil, emailMasque, ipTronquee, limiteur } from '../outils.js';
import type { CorpsAuth, Exploitant, ExploitantPublic } from '../types.js';

const router = Router();
router.use(memoriserBase);

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Nouveaux comptes à valider par un admin, sauf si VALIDATION_INSCRIPTIONS=false. */
export function validationInscriptions(): boolean {
  return (process.env.VALIDATION_INSCRIPTIONS || '').trim().toLowerCase() !== 'false';
}

export const MESSAGE_EN_ATTENTE = "Votre compte est en cours de validation. Vous recevrez un email dès qu'il sera prêt.";

export function exploitantPublic(e: ExploitantPublic): ExploitantPublic {
  return { id: e.id, email: e.email, nom: e.nom };
}

/** Corps JSON (champs non vérifiés). */
function corps<T>(req: Request): Partial<T> {
  const body: unknown = req.body;
  return (typeof body === 'object' && body !== null ? body : {}) as Partial<T>;
}

const selectExploitantParId = db.prepare<[number | bigint], Exploitant>('SELECT * FROM exploitants WHERE id = ?');
const selectExploitantParEmail = db.prepare<[string], Exploitant>('SELECT * FROM exploitants WHERE email = ?');

// Échecs de connexion par email : 5 en 15 min => alerte
const echecsConnexion = limiteur(Number.MAX_SAFE_INTEGER, 15 * 60 * 1000);
const SEUIL_ALERTE_ECHECS = 5;
// Mot de passe oublié : limité par IP (429) et, silencieusement, par email
const demandesMdpParIp = limiteur(10, 15 * 60 * 1000);
const demandesMdpParEmail = limiteur(3, 60 * 60 * 1000);

router.post('/register', (req, res) => {
  const body = corps<CorpsAuth>(req);
  const email = String(body.email || '').trim().toLowerCase();
  const motDePasse = String(body.mot_de_passe || '');
  const nom = String(body.nom || '').trim() || null;
  if (!EMAIL_REGEX.test(email)) return res.status(400).json({ error: 'Adresse email invalide' });
  if (motDePasse.length < 6)
    return res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères' });
  if (db.prepare('SELECT 1 FROM exploitants WHERE email = ?').get(email))
    return res.status(409).json({ error: 'Un compte existe déjà avec cet email' });

  const hash = hacherMotDePasse(motDePasse);
  const statut = validationInscriptions() ? 'en_attente' : 'actif';

  // Données antérieures aux comptes : réclamées par l'email ANCIENNES_DONNEES_EMAIL
  // s'il est défini, sinon par le premier compte créé.
  const proprietaireAttendu = (process.env.ANCIENNES_DONNEES_EMAIL || '').trim().toLowerCase();
  const provisoire = db
    .prepare<[string], { id: number }>('SELECT id FROM exploitants WHERE email = ?')
    .get(EMAIL_ANCIENNES_DONNEES);
  let id: number | bigint;
  if (provisoire && (!proprietaireAttendu || proprietaireAttendu === email)) {
    db.prepare("UPDATE exploitants SET email = ?, mot_de_passe = ?, nom = ?, statut = ? WHERE id = ?").run(
      email,
      hash,
      nom,
      statut,
      provisoire.id
    );
    id = provisoire.id;
  } else {
    id = db
      .prepare('INSERT INTO exploitants (email, mot_de_passe, nom, statut) VALUES (?, ?, ?, ?)')
      .run(email, hash, nom, statut).lastInsertRowid;
  }

  const exploitant = selectExploitantParId.get(id)!;
  evenement(req, statut === 'en_attente' ? 'Inscription à valider' : 'Inscription', {
    exploitant_id: exploitant.id,
    details: { appareil: appareil(req.headers['user-agent']) },
  });
  if (statut === 'en_attente') return res.status(201).json({ statut, message: MESSAGE_EN_ATTENTE });
  res.status(201).json({ token: signerJeton(exploitant), exploitant: exploitantPublic(exploitant) });
});

router.post('/login', (req, res) => {
  const body = corps<CorpsAuth>(req);
  const email = String(body.email || '').trim().toLowerCase();
  const motDePasse = String(body.mot_de_passe || '');
  const exploitant = selectExploitantParEmail.get(email);
  if (!exploitant || !exploitant.mot_de_passe || !verifierMotDePasse(motDePasse, exploitant.mot_de_passe)) {
    const n = email ? echecsConnexion.noter(email) : 0;
    const details = { email: email ? emailMasque(email) : null, ip: ipTronquee(req.ip) };
    evenement(req, 'Connexion échouée', { exploitant_id: exploitant?.id ?? null, details });
    if (n === SEUIL_ALERTE_ECHECS)
      evenement(req, `${n} connexions échouées`, {
        niveau: 'alerte',
        exploitant_id: exploitant?.id ?? null,
        message: `${n} échecs de connexion en moins de 15 minutes sur ${details.email}`,
        details: { ...details, echecs: n },
      });
    return res.status(401).json({ error: 'Email ou mot de passe incorrect' });
  }
  const bloque = messageStatut(exploitant.statut);
  if (bloque) {
    evenement(req, 'Connexion refusée', { exploitant_id: exploitant.id, details: { statut: exploitant.statut } });
    return res.status(403).json({ error: bloque, statut: exploitant.statut });
  }
  echecsConnexion.effacer(email);
  const surQuoi = appareil(req.headers['user-agent']);
  db.prepare('UPDATE exploitants SET derniere_connexion = ?, derniere_connexion_appareil = ? WHERE id = ?').run(
    new Date().toISOString(),
    surQuoi,
    exploitant.id
  );
  evenement(req, 'Connexion réussie', { exploitant_id: exploitant.id, details: { appareil: surQuoi } });
  res.json({ token: signerJeton(exploitant), exploitant: exploitantPublic(exploitant) });
});

router.get('/me', authRequis, (req, res) => {
  const e = exploitantConnecte(req);
  res.json({
    ...exploitantPublic(e),
    statut: e.statut,
    acces: accesExploitant(e.id),
    abonnement: abonnementPublic(getAbonnement(e.id)),
  });
});

/** Envoie un lien de nouveau mot de passe (1 h, usage unique) ; renvoie sa date d'expiration. */
export function envoyerLienMotDePasse(req: Request, exploitant: Pick<Exploitant, 'id' | 'email'>, adminId: number | null) {
  const { jeton, expire_le } = creerLienMotDePasse(exploitant.id, adminId);
  envoyerEnArrierePlan(emails.lienMotDePasse(exploitant.email, jeton), (err) =>
    evenement(null, "Échec d'envoi du lien de mot de passe", {
      niveau: 'erreur',
      exploitant_id: exploitant.id,
      message: err instanceof Error ? err.message : String(err),
    })
  );
  evenement(req, 'Lien de mot de passe envoyé', {
    exploitant_id: exploitant.id,
    details: { par: adminId ? 'admin' : 'exploitant' },
  });
  return { expire_le };
}

// Toujours 204 : aucune indication sur l'existence du compte
router.post('/mot-de-passe-oublie', (req, res) => {
  if (demandesMdpParIp.depasse(req.ip || 'inconnue'))
    return res.status(429).json({ error: 'Trop de demandes. Réessayez dans quelques minutes.' });
  const email = String(corps<{ email: unknown }>(req).email || '').trim().toLowerCase();
  if (EMAIL_REGEX.test(email) && !demandesMdpParEmail.depasse(email)) {
    const exploitant = selectExploitantParEmail.get(email);
    if (exploitant && exploitant.mot_de_passe && exploitant.statut === 'actif') envoyerLienMotDePasse(req, exploitant, null);
  }
  res.status(204).end();
});

router.post('/nouveau-mot-de-passe', (req, res) => {
  const { jeton, mot_de_passe } = corps<{ jeton: unknown; mot_de_passe: unknown }>(req);
  if (typeof mot_de_passe !== 'string' || mot_de_passe.length < MOT_DE_PASSE_NOUVEAU_MIN)
    return res
      .status(400)
      .json({ error: `Le mot de passe doit contenir au moins ${MOT_DE_PASSE_NOUVEAU_MIN} caractères` });
  const id = typeof jeton === 'string' && jeton ? consommerLienMotDePasse(jeton, mot_de_passe) : null;
  if (id == null) return res.status(400).json({ error: 'Ce lien est invalide ou a expiré. Demandez-en un nouveau.' });
  const exploitant = selectExploitantParId.get(id);
  evenement(req, 'Mot de passe changé', { exploitant_id: id });
  if (exploitant) envoyerEnArrierePlan(emails.motDePasseChange(exploitant.email));
  res.status(204).end();
});

export default router;
