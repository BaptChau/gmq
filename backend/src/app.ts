import express from 'express';
import type { ErrorRequestHandler, Express, Request } from 'express';
import cors from 'cors';
import db, { calculerGmq, RENDEMENT_DEFAUT, RENDEMENTS_AUTORISES, EMAIL_ANCIENNES_DONNEES, MOTIFS_SORTIE } from './db.js';
import { authRequis, exploitantConnecte, hacherMotDePasse, verifierMotDePasse, signerJeton } from './auth.js';
import type {
  BroutardAvecMere,
  BroutardEnrichi,
  CorpsAuth,
  CorpsBroutard,
  CorpsMere,
  CorpsPesee,
  CorpsSortie,
  Exploitant,
  ExploitantPublic,
  Mere,
  MotifSortie,
  Pesee,
  TypePesee,
} from './types.js';

const app: Express = express();

// CORS : en production on peut restreindre aux origines autorisées via CORS_ORIGIN
// (liste séparée par des virgules). Sans variable, on autorise tout (utile en dev).
const corsOrigin = process.env.CORS_ORIGIN;
app.use(cors(corsOrigin ? { origin: corsOrigin.split(',').map((o) => o.trim()) } : {}));
app.use(express.json());

// Endpoint de santé pour le healthcheck Docker / orchestrateur
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Configuration exposée au frontend (valeurs du sélecteur de rendement)
app.get('/api/config', (req, res) => {
  res.json({ rendement_defaut: RENDEMENT_DEFAUT, rendements: RENDEMENTS_AUTORISES });
});

/**
 * Corps JSON de la requête, champs non vérifiés (`unknown`).
 * `express.json()` fournit toujours un objet (`{}` sans corps) ou un tableau.
 */
function corps<T>(req: Request): Partial<T> {
  const body: unknown = req.body;
  return (typeof body === 'object' && body !== null ? body : {}) as Partial<T>;
}

/* ------------------------- AUTHENTIFICATION ------------------------- */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function exploitantPublic(e: ExploitantPublic): ExploitantPublic {
  return { id: e.id, email: e.email, nom: e.nom };
}

const selectExploitantParId = db.prepare<[number | bigint], Exploitant>('SELECT * FROM exploitants WHERE id = ?');
const selectExploitantParEmail = db.prepare<[string], Exploitant>('SELECT * FROM exploitants WHERE email = ?');

app.post('/api/auth/register', (req, res) => {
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

  // Données antérieures aux comptes : réclamées par l'email ANCIENNES_DONNEES_EMAIL
  // s'il est défini, sinon par le premier compte créé.
  const proprietaireAttendu = (process.env.ANCIENNES_DONNEES_EMAIL || '').trim().toLowerCase();
  const provisoire = db
    .prepare<[string], { id: number }>('SELECT id FROM exploitants WHERE email = ?')
    .get(EMAIL_ANCIENNES_DONNEES);
  let id: number | bigint;
  if (provisoire && (!proprietaireAttendu || proprietaireAttendu === email)) {
    db.prepare('UPDATE exploitants SET email = ?, mot_de_passe = ?, nom = ? WHERE id = ?').run(
      email,
      hash,
      nom,
      provisoire.id
    );
    id = provisoire.id;
  } else {
    id = db.prepare('INSERT INTO exploitants (email, mot_de_passe, nom) VALUES (?, ?, ?)').run(email, hash, nom)
      .lastInsertRowid;
  }

  const exploitant = selectExploitantParId.get(id)!;
  res.status(201).json({ token: signerJeton(exploitant), exploitant: exploitantPublic(exploitant) });
});

app.post('/api/auth/login', (req, res) => {
  const body = corps<CorpsAuth>(req);
  const email = String(body.email || '').trim().toLowerCase();
  const motDePasse = String(body.mot_de_passe || '');
  const exploitant = selectExploitantParEmail.get(email);
  if (!exploitant || !exploitant.mot_de_passe || !verifierMotDePasse(motDePasse, exploitant.mot_de_passe))
    return res.status(401).json({ error: 'Email ou mot de passe incorrect' });
  res.json({ token: signerJeton(exploitant), exploitant: exploitantPublic(exploitant) });
});

app.get('/api/auth/me', authRequis, (req, res) => {
  const exploitant = selectExploitantParId.get(exploitantConnecte(req).id);
  if (!exploitant) return res.status(401).json({ error: 'Compte introuvable' });
  res.json(exploitantPublic(exploitant));
});

// Toutes les routes métier ci-dessous exigent d'être connecté
app.use(['/api/meres', '/api/broutards', '/api/pesees'], authRequis);

// Petit helper pour attacher le GMQ + infos mère/carcasse à un broutard
function enrichirBroutard(b: BroutardAvecMere): BroutardEnrichi {
  const gmq = calculerGmq(b.exploitant_id, b.numero);
  return {
    ...b,
    gmq_g_jour: gmq.gmq_g_jour,
    nb_pesees: gmq.nb_pesees,
    premiere_pesee: gmq.premier,
    derniere_pesee: gmq.dernier,
    rendement_applique: gmq.rendement, // % réellement utilisé (propre ou défaut)
    poids_carcasse: gmq.poids_carcasse,
    poids_vif_estime: gmq.poids_vif_estime,
    a_carcasse: gmq.a_carcasse,
    sorti: b.sortie_date != null, // archivé (sorti de l'élevage)
  };
}

// Date ISO 'YYYY-MM-DD' réelle (refuse '2026-02-30')
function dateValide(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return false;
  const d = new Date(`${valeur}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valeur;
}

function estMotifSortie(valeur: unknown): valeur is MotifSortie {
  return (MOTIFS_SORTIE as readonly unknown[]).includes(valeur);
}

const TYPES_PESEE: readonly TypePesee[] = ['vif', 'carcasse'];
function estTypePesee(valeur: unknown): valeur is TypePesee {
  return (TYPES_PESEE as readonly unknown[]).includes(valeur);
}

const MESSAGE_ARCHIVE = 'Ce broutard est archivé : remettez-le dans les broutards en cours pour modifier ses pesées.';

// Valide/normalise un rendement reçu : null accepté (=> défaut), sinon doit être autorisé.
function normaliserRendement(valeur: unknown): { ok: true; value: number | null } | { ok: false } {
  if (valeur == null || valeur === '') return { ok: true, value: null };
  const n = Number(valeur);
  if (!RENDEMENTS_AUTORISES.includes(n)) return { ok: false };
  return { ok: true, value: n };
}

const MESSAGE_ARCHIVE_MODIFICATION =
  'Ce broutard est archivé : remettez-le dans les broutards en cours pour le modifier.';

// Chaîne non vide une fois les espaces retirés (numéros de boucle).
function texteNonVide(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && valeur.trim() !== '';
}

// Valide/normalise une mère reçue : absente, null ou '' => aucune mère ;
// sinon identifiant entier positif (nombre ou chaîne numérique, comme un <select>).
function normaliserMereId(valeur: unknown): { ok: true; value: number | null } | { ok: false } {
  if (valeur == null || valeur === '') return { ok: true, value: null };
  const n = typeof valeur === 'number' ? valeur : typeof valeur === 'string' && /^\d+$/.test(valeur) ? Number(valeur) : NaN;
  if (!Number.isSafeInteger(n) || n <= 0) return { ok: false };
  return { ok: true, value: n };
}

// Poids en kg : nombre fini strictement positif (chaîne numérique acceptée). null si invalide.
function normaliserPoids(valeur: unknown): number | null {
  const n = typeof valeur === 'number' ? valeur : typeof valeur === 'string' && valeur.trim() !== '' ? Number(valeur) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Vérifie qu'une mère (si fournie) appartient bien à l'exploitant.
function mereAutorisee(mereId: number | null, exploitantId: number): boolean {
  if (!mereId) return true;
  return Boolean(db.prepare('SELECT 1 FROM meres WHERE id = ? AND exploitant_id = ?').get(mereId, exploitantId));
}

// Erreur de contrainte UNIQUE remontée par SQLite.
function estErreurUnique(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === 'SQLITE_CONSTRAINT_UNIQUE' || String(e).includes('UNIQUE');
}

const SELECT_BROUTARD = `SELECT b.*, m.numero AS mere_numero, m.nom AS mere_nom
       FROM broutards b LEFT JOIN meres m ON m.id = b.mere_id
       WHERE b.exploitant_id = ?`;

function getBroutard(exploitantId: number, numero: unknown): BroutardAvecMere | undefined {
  return db.prepare<[number, unknown], BroutardAvecMere>(`${SELECT_BROUTARD} AND b.numero = ?`).get(exploitantId, numero);
}

const SELECT_PESEES_BROUTARD =
  'SELECT * FROM pesees WHERE exploitant_id = ? AND broutard_numero = ? ORDER BY date ASC, id ASC';

/* ----------------------------- MÈRES ----------------------------- */

app.get('/api/meres', (req, res) => {
  const meres = db
    .prepare<[number], Mere>('SELECT * FROM meres WHERE exploitant_id = ? ORDER BY numero')
    .all(exploitantConnecte(req).id);
  res.json(meres);
});

// Valide le corps d'une mère : numéro non vide, nom absent/null ou texte.
function erreurMere(numero: unknown, nom: unknown): string | null {
  if (!numero || (typeof numero === 'string' && numero.trim() === '')) return 'Le numéro de la mère est requis';
  if (!texteNonVide(numero)) return 'Numéro de mère invalide';
  if (nom != null && typeof nom !== 'string') return 'Nom de mère invalide';
  return null;
}

app.post('/api/meres', (req, res) => {
  const { numero, nom } = corps<CorpsMere>(req);
  const erreur = erreurMere(numero, nom);
  if (erreur) return res.status(400).json({ error: erreur });
  try {
    const info = db
      .prepare('INSERT INTO meres (exploitant_id, numero, nom) VALUES (?, ?, ?)')
      .run(exploitantConnecte(req).id, numero, nom || null);
    res.status(201).json(db.prepare<[number | bigint], Mere>('SELECT * FROM meres WHERE id = ?').get(info.lastInsertRowid));
  } catch (e) {
    if (estErreurUnique(e)) return res.status(409).json({ error: 'Ce numéro de mère existe déjà' });
    throw e; // erreur inattendue : gestionnaire d'erreurs final (500 JSON)
  }
});

app.put('/api/meres/:id', (req, res) => {
  const { numero, nom } = corps<CorpsMere>(req);
  const erreur = erreurMere(numero, nom);
  if (erreur) return res.status(400).json({ error: erreur });
  try {
    const info = db
      .prepare('UPDATE meres SET numero = ?, nom = ? WHERE id = ? AND exploitant_id = ?')
      .run(numero, nom || null, req.params.id, exploitantConnecte(req).id);
    if (info.changes === 0) return res.status(404).json({ error: 'Mère introuvable' });
  } catch (e) {
    if (estErreurUnique(e)) return res.status(409).json({ error: 'Ce numéro de mère existe déjà' });
    throw e; // erreur inattendue : gestionnaire d'erreurs final (500 JSON)
  }
  res.json(db.prepare<[string], Mere>('SELECT * FROM meres WHERE id = ?').get(req.params.id));
});

app.delete('/api/meres/:id', (req, res) => {
  const info = db
    .prepare('DELETE FROM meres WHERE id = ? AND exploitant_id = ?')
    .run(req.params.id, exploitantConnecte(req).id);
  if (info.changes === 0) return res.status(404).json({ error: 'Mère introuvable' });
  res.status(204).end();
});

/* --------------------------- BROUTARDS --------------------------- */

// ?statut=en_cours | sortis | tous (défaut : tous)
const FILTRES_STATUT: Readonly<Record<string, string>> = {
  en_cours: ' AND b.sortie_date IS NULL',
  sortis: ' AND b.sortie_date IS NOT NULL',
  tous: '',
};

app.get('/api/broutards', (req, res) => {
  // String() reproduit la conversion en clé de propriété (ex. ?statut=a&statut=b => 'a,b').
  const statut = String(req.query.statut || 'tous');
  if (!Object.hasOwn(FILTRES_STATUT, statut))
    return res.status(400).json({ error: 'statut invalide (attendu : en_cours, sortis ou tous)' });
  const broutards = db
    .prepare<[number], BroutardAvecMere>(`${SELECT_BROUTARD}${FILTRES_STATUT[statut]} ORDER BY b.numero`)
    .all(exploitantConnecte(req).id);
  res.json(broutards.map(enrichirBroutard));
});

app.get('/api/broutards/:numero', (req, res) => {
  const exploitantId = exploitantConnecte(req).id;
  const b = getBroutard(exploitantId, req.params.numero);
  if (!b) return res.status(404).json({ error: 'Broutard introuvable' });
  const pesees = db.prepare<[number, string], Pesee>(SELECT_PESEES_BROUTARD).all(exploitantId, req.params.numero);
  res.json({ ...enrichirBroutard(b), pesees });
});

app.post('/api/broutards', (req, res) => {
  const exploitantId = exploitantConnecte(req).id;
  const { numero, mere_id, debut_engraissement, rendement } = corps<CorpsBroutard>(req);
  if (!numero || !debut_engraissement)
    return res.status(400).json({ error: 'numero et debut_engraissement sont requis' });
  if (!texteNonVide(numero)) return res.status(400).json({ error: 'Numéro de broutard invalide' });
  if (!dateValide(debut_engraissement))
    return res.status(400).json({ error: "Date de début d'engraissement invalide" });
  const rd = normaliserRendement(rendement);
  if (!rd.ok)
    return res.status(400).json({ error: `Rendement invalide (autorisés : ${RENDEMENTS_AUTORISES.join(', ')} %)` });
  const mere = normaliserMereId(mere_id);
  if (!mere.ok) return res.status(400).json({ error: 'Mère invalide' });
  if (!mereAutorisee(mere.value, exploitantId)) return res.status(400).json({ error: 'Mère introuvable' });
  try {
    db.prepare(
      'INSERT INTO broutards (exploitant_id, numero, mere_id, debut_engraissement, rendement) VALUES (?, ?, ?, ?, ?)'
    ).run(exploitantId, numero, mere.value, debut_engraissement, rd.value);
    res.status(201).json(enrichirBroutard(getBroutard(exploitantId, numero)!));
  } catch (e) {
    if (estErreurUnique(e)) return res.status(409).json({ error: 'Ce numéro de broutard existe déjà' });
    throw e; // erreur inattendue : gestionnaire d'erreurs final (500 JSON)
  }
});

app.put('/api/broutards/:numero', (req, res) => {
  const exploitantId = exploitantConnecte(req).id;
  const { mere_id, debut_engraissement, rendement } = corps<CorpsBroutard>(req);
  if (!dateValide(debut_engraissement))
    return res.status(400).json({ error: "Date de début d'engraissement invalide" });
  const rd = normaliserRendement(rendement);
  if (!rd.ok)
    return res.status(400).json({ error: `Rendement invalide (autorisés : ${RENDEMENTS_AUTORISES.join(', ')} %)` });
  const mere = normaliserMereId(mere_id);
  if (!mere.ok) return res.status(400).json({ error: 'Mère invalide' });
  if (!mereAutorisee(mere.value, exploitantId)) return res.status(400).json({ error: 'Mère introuvable' });
  const b = getBroutard(exploitantId, req.params.numero);
  if (!b) return res.status(404).json({ error: 'Broutard introuvable' });
  if (b.sortie_date) return res.status(409).json({ error: MESSAGE_ARCHIVE_MODIFICATION });
  db.prepare(
    'UPDATE broutards SET mere_id = ?, debut_engraissement = ?, rendement = ? WHERE exploitant_id = ? AND numero = ?'
  ).run(mere.value, debut_engraissement, rd.value, exploitantId, req.params.numero);
  res.json(enrichirBroutard(getBroutard(exploitantId, req.params.numero)!));
});

app.delete('/api/broutards/:numero', (req, res) => {
  const info = db
    .prepare('DELETE FROM broutards WHERE exploitant_id = ? AND numero = ?')
    .run(exploitantConnecte(req).id, req.params.numero);
  if (info.changes === 0) return res.status(404).json({ error: 'Broutard introuvable' });
  res.status(204).end();
});

/* ------------------- SORTIE DE L'ÉLEVAGE (ARCHIVAGE) ------------------- */

// Type de pesée enregistrée au jour de la sortie (pas de pesée pour une mort).
const PESEE_DE_SORTIE: Readonly<Record<MotifSortie, TypePesee | null>> = {
  abattoir: 'carcasse',
  vendu: 'vif',
  mort: null,
};

// Archive un broutard : motif (abattoir, vendu, mort), date de sortie et, en option,
// le poids du jour de sortie (carcasse pour l'abattoir, poids de vente sur pied pour
// une vente), enregistré comme dernière pesée. Renvoie pesee_ajoutee_id pour pouvoir
// annuler l'archivage proprement.
app.post('/api/broutards/:numero/sortie', (req, res) => {
  const exploitantId = exploitantConnecte(req).id;
  const { numero } = req.params;
  const b = getBroutard(exploitantId, numero);
  if (!b) return res.status(404).json({ error: 'Broutard introuvable' });
  if (b.sortie_date) return res.status(409).json({ error: 'Ce broutard est déjà archivé' });

  const body = corps<CorpsSortie>(req);
  const { motif, date } = body;
  if (!estMotifSortie(motif))
    return res.status(400).json({ error: 'Motif de sortie invalide (attendu : abattoir, vendu ou mort)' });
  if (!dateValide(date)) return res.status(400).json({ error: 'Date de sortie invalide' });
  if (date < b.debut_engraissement)
    return res.status(400).json({ error: "La date de sortie ne peut pas être avant le début d'engraissement" });

  const typePesee = PESEE_DE_SORTIE[motif];
  let poids: number | null = null;
  if (typePesee && body.poids != null && body.poids !== '') {
    poids = Number(body.poids);
    if (!(poids > 0)) return res.status(400).json({ error: 'Poids invalide' });
    if (typePesee === 'carcasse' && calculerGmq(exploitantId, numero).a_carcasse)
      return res.status(409).json({ error: 'Un poids de carcasse est déjà enregistré pour ce broutard' });
  }
  const cause = motif === 'mort' ? String(body.cause || '').trim() || null : null;

  let peseeAjoutee: number | null = null;
  db.transaction(() => {
    if (poids != null) {
      peseeAjoutee = Number(
        db
          .prepare('INSERT INTO pesees (exploitant_id, broutard_numero, date, poids, type) VALUES (?, ?, ?, ?, ?)')
          .run(exploitantId, numero, date, poids, typePesee).lastInsertRowid
      );
    }
    db.prepare(
      'UPDATE broutards SET sortie_date = ?, sortie_motif = ?, sortie_cause = ? WHERE exploitant_id = ? AND numero = ?'
    ).run(date, motif, cause, exploitantId, numero);
  })();

  res.json({ ...enrichirBroutard(getBroutard(exploitantId, numero)!), pesee_ajoutee_id: peseeAjoutee });
});

// Restaure un broutard archivé : il revient dans les broutards en cours, pesées intactes.
app.delete('/api/broutards/:numero/sortie', (req, res) => {
  const exploitantId = exploitantConnecte(req).id;
  const b = getBroutard(exploitantId, req.params.numero);
  if (!b) return res.status(404).json({ error: 'Broutard introuvable' });
  if (!b.sortie_date) return res.status(409).json({ error: "Ce broutard n'est pas archivé" });
  db.prepare(
    'UPDATE broutards SET sortie_date = NULL, sortie_motif = NULL, sortie_cause = NULL WHERE exploitant_id = ? AND numero = ?'
  ).run(exploitantId, req.params.numero);
  res.json(enrichirBroutard(getBroutard(exploitantId, req.params.numero)!));
});

/* ---------------------------- PESÉES ----------------------------- */

app.get('/api/broutards/:numero/pesees', (req, res) => {
  const pesees = db
    .prepare<[number, string], Pesee>(SELECT_PESEES_BROUTARD)
    .all(exploitantConnecte(req).id, req.params.numero);
  res.json(pesees);
});

app.post('/api/broutards/:numero/pesees', (req, res) => {
  const exploitantId = exploitantConnecte(req).id;
  const { date, poids, type } = corps<CorpsPesee>(req);
  const broutard = getBroutard(exploitantId, req.params.numero);
  if (!broutard) return res.status(404).json({ error: 'Broutard introuvable' });
  if (!date || poids == null) return res.status(400).json({ error: 'date et poids sont requis' });
  if (!dateValide(date)) return res.status(400).json({ error: 'Date de pesée invalide' });
  const poidsKg = normaliserPoids(poids);
  if (poidsKg == null) return res.status(400).json({ error: 'Poids invalide' });
  const typePesee = type || 'vif';
  if (!estTypePesee(typePesee)) return res.status(400).json({ error: "type invalide (attendu 'vif' ou 'carcasse')" });
  // Un broutard archivé est en lecture seule, sauf pour ajouter le poids de carcasse
  // d'une sortie d'abattoir (le ticket arrive souvent après le départ).
  if (broutard.sortie_date) {
    const carcasseManquante =
      broutard.sortie_motif === 'abattoir' &&
      typePesee === 'carcasse' &&
      !calculerGmq(exploitantId, req.params.numero).a_carcasse;
    if (!carcasseManquante) return res.status(409).json({ error: MESSAGE_ARCHIVE });
  }
  const info = db
    .prepare('INSERT INTO pesees (exploitant_id, broutard_numero, date, poids, type) VALUES (?, ?, ?, ?, ?)')
    .run(exploitantId, req.params.numero, date, poidsKg, typePesee);
  res.status(201).json(db.prepare<[number | bigint], Pesee>('SELECT * FROM pesees WHERE id = ?').get(info.lastInsertRowid));
});

app.delete('/api/pesees/:id', (req, res) => {
  const exploitantId = exploitantConnecte(req).id;
  const pesee = db
    .prepare<[string, number], { sortie_date: string | null }>(
      `SELECT b.sortie_date FROM pesees p
       JOIN broutards b ON b.exploitant_id = p.exploitant_id AND b.numero = p.broutard_numero
       WHERE p.id = ? AND p.exploitant_id = ?`
    )
    .get(req.params.id, exploitantId);
  if (!pesee) return res.status(404).json({ error: 'Pesée introuvable' });
  if (pesee.sortie_date) return res.status(409).json({ error: MESSAGE_ARCHIVE });
  const info = db.prepare('DELETE FROM pesees WHERE id = ? AND exploitant_id = ?').run(req.params.id, exploitantId);
  if (info.changes === 0) return res.status(404).json({ error: 'Pesée introuvable' });
  res.status(204).end();
});

/* ---------------------- GESTION DES ERREURS ---------------------- */

// Erreurs levées par express.json() (body-parser) : `type` et `status` 4xx.
function erreurCorps(err: unknown): { status: number; type?: unknown } | null {
  if (typeof err !== 'object' || err === null) return null;
  const { status, type } = err as { status?: unknown; type?: unknown };
  return typeof status === 'number' && status >= 400 && status < 500 ? { status, type } : null;
}

// Gestionnaire final : toujours une réponse JSON, jamais de page HTML ni de pile d'appel.
const gestionnaireErreurs: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) return next(err);
  const corpsInvalide = erreurCorps(err);
  if (corpsInvalide) {
    const error =
      corpsInvalide.type === 'entity.parse.failed'
        ? 'Corps de requête JSON invalide'
        : corpsInvalide.type === 'entity.too.large'
          ? 'Corps de requête trop volumineux'
          : 'Requête invalide';
    res.status(corpsInvalide.status).json({ error });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Erreur interne du serveur' });
};
app.use(gestionnaireErreurs);

export default app;
