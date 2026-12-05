// Code d'incident par requête, journalisation des appels /api, des erreurs serveur et des événements.
import type { NextFunction, Request, Response } from 'express';
import { appareil, genererCodeRequete, ipTronquee } from '../outils.js';
import { ecrireLog } from './stockage.js';
import type { NiveauLog } from '../types.js';

/**
 * Attribue un code d'incident lisible à chaque requête : en-tête X-Request-Id et champ
 * `code` ajouté à tout corps d'erreur JSON ({ error }). Mémorise aussi le gabarit de route
 * au moment de la réponse (le routeur l'a encore sous la main à cet instant).
 */
export function contexteRequete(req: Request, res: Response, next: NextFunction): void {
  const code = genererCodeRequete();
  req.codeRequete = code;
  req.debutRequete = performance.now();
  res.setHeader('X-Request-Id', code);

  const json = res.json.bind(res);
  res.json = (corps?: unknown) => {
    if (res.statusCode >= 400 && corps && typeof corps === 'object' && !Array.isArray(corps) && 'error' in corps)
      return json({ ...(corps as Record<string, unknown>), code });
    return json(corps);
  };

  const end = res.end.bind(res) as (...args: unknown[]) => Response;
  res.end = ((...args: unknown[]) => {
    if (res.locals.gabarit === undefined) res.locals.gabarit = gabaritRoute(req, res);
    if (res.locals.numero === undefined) res.locals.numero = typeof req.params?.numero === 'string' ? req.params.numero : null;
    return end(...args);
  }) as Response['end'];

  res.on('finish', () => journaliserRequete(req, res));
  next();
}

/** Gabarit de la route traitée : '/api/broutards/:numero/pesees' (jamais l'URL réelle). */
function gabaritRoute(req: Request, res: Response): string | null {
  const base = typeof res.locals.base === 'string' ? res.locals.base : req.baseUrl;
  const chemin: unknown = (req.route as { path?: unknown } | undefined)?.path;
  if (typeof chemin === 'string') return (base + chemin).replace(/\/$/, '') || '/';
  return base || null;
}

/** Middleware à placer en tête d'un sous-routeur : mémorise son préfixe pour le gabarit de route. */
export function memoriserBase(req: Request, res: Response, next: NextFunction): void {
  res.locals.base = req.baseUrl;
  next();
}

// Libellés des erreurs serveur, par route
const LIBELLES: Readonly<Record<string, string>> = {
  'POST /api/broutards/:numero/pesees': "à l'ajout d'une pesée",
  'GET /api/broutards/:numero/pesees': 'au chargement des pesées',
  'DELETE /api/pesees/:id': "à la suppression d'une pesée",
  'GET /api/broutards': 'au chargement des broutards',
  'GET /api/broutards/:numero': "à l'ouverture d'un broutard",
  'POST /api/broutards': "à la création d'un broutard",
  'PUT /api/broutards/:numero': "à la modification d'un broutard",
  'DELETE /api/broutards/:numero': "à la suppression d'un broutard",
  'POST /api/broutards/:numero/sortie': "à l'archivage d'un broutard",
  'DELETE /api/broutards/:numero/sortie': "à la restauration d'un broutard",
  'GET /api/meres': 'au chargement des mères',
  'POST /api/meres': "à la création d'une mère",
  'PUT /api/meres/:id': "à la modification d'une mère",
  'DELETE /api/meres/:id': "à la suppression d'une mère",
  'POST /api/auth/login': 'à la connexion',
  'POST /api/auth/register': "à l'inscription",
  'GET /api/auth/me': 'au chargement du compte',
};

/** Libellé d'une route pour les titres d'erreur : « à l'ajout d'une pesée ». */
export function libelleRoute(methode: string | null, route: string | null): string {
  return (route && LIBELLES[`${methode} ${route}`]) || `sur ${methode ?? ''} ${route ?? '(route inconnue)'}`.replace('  ', ' ');
}

// Causes connues, en clair
function cause(err: unknown): string | null {
  const code = (err as { code?: unknown } | null)?.code;
  if (code === 'SQLITE_BUSY' || code === 'SQLITE_LOCKED') return 'base de données occupée';
  if (code === 'SQLITE_FULL') return 'disque plein';
  if (code === 'SQLITE_CORRUPT') return 'base de données corrompue';
  if (code === 'SQLITE_READONLY') return 'base de données en lecture seule';
  return null;
}

function journaliserRequete(req: Request, res: Response): void {
  const chemin = req.originalUrl.split('?')[0] || '';
  if (!chemin.startsWith('/api/') && chemin !== '/api') return;
  const route = typeof res.locals.gabarit === 'string' ? res.locals.gabarit : gabaritRoute(req, res);
  const duree = req.debutRequete != null ? Math.round(performance.now() - req.debutRequete) : null;
  const numero = typeof res.locals.numero === 'string' ? res.locals.numero : null;
  const exploitantId = req.exploitant?.id ?? null;
  const details: Record<string, unknown> = { ip: ipTronquee(req.ip) };
  if (numero) details.numero = numero;
  if (req.admin) details.admin_id = req.admin.id;
  const commun = {
    code: req.codeRequete ?? null,
    exploitant_id: exploitantId,
    methode: req.method,
    route,
    statut: res.statusCode,
    duree_ms: duree,
  };
  ecrireLog({
    ...commun,
    niveau: 'info',
    type: 'requete',
    titre: route ? `${req.method} ${route}` : `${req.method} (route inconnue)`,
    details: { ...details, appareil: appareil(req.headers['user-agent']) },
  });
  if (res.statusCode >= 500) {
    const err: unknown = res.locals.erreur;
    const libelle = route ? libelleRoute(req.method, route) : `sur ${req.method} ${chemin}`;
    const raison = cause(err);
    ecrireLog({
      ...commun,
      niveau: 'erreur',
      type: 'serveur',
      titre: `${res.statusCode} ${libelle}${numero ? ` sur ${numero}` : ''}${raison ? ` · ${raison}` : ''}`,
      message: err instanceof Error ? err.message : err != null ? String(err) : null,
      trace: err instanceof Error ? (err.stack ?? null) : null,
      details,
    });
  }
}

/** Options d'un événement métier journalisé. */
export interface OptionsEvenement {
  niveau?: NiveauLog;
  exploitant_id?: number | null;
  message?: string | null;
  details?: Record<string, unknown>;
}

/**
 * Journalise un événement (connexion, inscription, gel, archivage…) avec le code
 * de la requête en cours. Ne jamais y mettre de mot de passe ni de jeton.
 */
export function evenement(req: Request | null, titre: string, options: OptionsEvenement = {}): void {
  ecrireLog({
    niveau: options.niveau ?? 'info',
    type: 'evenement',
    code: req?.codeRequete ?? null,
    exploitant_id: options.exploitant_id ?? req?.exploitant?.id ?? null,
    methode: req?.method ?? null,
    route: req?.res ? gabaritRoute(req, req.res) : null,
    titre,
    message: options.message ?? null,
    details: options.details ?? null,
  });
}
