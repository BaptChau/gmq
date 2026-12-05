// Routes sans authentification : tarifs publics et remontée des erreurs du navigateur.
import { Router } from 'express';
import { exploitantDuJeton } from '../auth.js';
import { listerFormules, reglagesAbonnements } from '../abonnements.js';
import { ecrireLog } from '../journalisation/stockage.js';
import { appareil, ipTronquee, limiteur } from '../outils.js';

const router = Router();

// Tarifs : visibles dès que les abonnements sont programmés (formules proposées uniquement)
router.get('/public/tarifs', (req, res) => {
  const r = reglagesAbonnements();
  const visible = r.etat !== 'gratuit';
  res.json({
    visible,
    etat: r.etat,
    date_activation: r.date_activation,
    essai_jours: r.essai_jours,
    formules: visible
      ? listerFormules(true).map((f) => ({
          code: f.code,
          libelle: f.libelle,
          prix_annuel_centimes: f.prix_annuel_centimes,
          limite: f.limite,
        }))
      : [],
  });
});

// Erreurs du navigateur : 8 Ko max (limite du parseur JSON, voir app.ts), 20 par minute et par IP, jeton facultatif
const erreursParIp = limiteur(20, 60 * 1000);
const texte = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;

router.post('/logs/client', (req, res) => {
  if (erreursParIp.depasse(req.ip || 'inconnue'))
    return res.status(429).json({ error: 'Trop de remontées. Réessayez dans une minute.' });
  const body: unknown = req.body;
  const b = (typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
  const message = texte(b.message, 1000);
  const page = texte(b.page, 300);
  if (!message) return res.status(400).json({ error: 'message requis' });
  if (b.trace != null && typeof b.trace !== 'string') return res.status(400).json({ error: 'trace invalide' });
  if (b.page != null && typeof b.page !== 'string') return res.status(400).json({ error: 'page invalide' });
  if (b.navigateur != null && typeof b.navigateur !== 'string') return res.status(400).json({ error: 'navigateur invalide' });
  const exploitant = exploitantDuJeton(req);
  // La page est gardée sans paramètres (pas de jeton de lien dans les logs)
  const pageSansParametres = page ? page.split(/[?#]/)[0] : null;
  ecrireLog({
    niveau: 'alerte',
    type: 'navigateur',
    code: req.codeRequete ?? null,
    exploitant_id: exploitant?.id ?? null,
    titre: `Erreur navigateur : ${message.slice(0, 200)}`,
    message,
    trace: texte(b.trace, 6000),
    details: {
      page: pageSansParametres,
      navigateur: texte(b.navigateur, 200) ?? appareil(req.headers['user-agent']),
      ip: ipTronquee(req.ip),
    },
  });
  res.status(204).end();
});

export default router;
