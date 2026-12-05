// Back-office : consultation des logs (logs.db).
import type { Router } from 'express';
import db from '../db.js';
import logsDb, { viderFile } from '../journalisation/stockage.js';
import { depuis, lirePeriode, nomsExploitants, p95Requetes } from './commun.js';
import { journaliser } from './journal.js';
import type { EntreeLog, NiveauLog, TypeLog } from '../types.js';

const NIVEAUX: readonly NiveauLog[] = ['info', 'alerte', 'erreur'];
const TYPES: readonly TypeLog[] = ['requete', 'serveur', 'evenement', 'navigateur'];
const PERIODES = ['24h', '7j', '30j'] as const;

const entier = (v: unknown): number | null =>
  typeof v === 'string' && /^\d+$/.test(v) && Number.isSafeInteger(Number(v)) ? Number(v) : null;

export function routesLogs(router: Router): void {
  router.get('/logs', (req, res) => {
    const { niveau, type, exploitant_id, q, code, avant, limite } = req.query;
    const periode = lirePeriode(req, PERIODES, '24h');
    if (!periode) return res.status(400).json({ error: 'periode invalide (attendu : 24h, 7j ou 30j)' });
    if (niveau !== undefined && niveau !== '' && !NIVEAUX.includes(niveau as NiveauLog))
      return res.status(400).json({ error: 'niveau invalide (attendu : info, alerte ou erreur)' });
    if (type !== undefined && type !== '' && !TYPES.includes(type as TypeLog))
      return res.status(400).json({ error: 'type invalide (attendu : requete, serveur, evenement ou navigateur)' });
    const exploitantId = exploitant_id === undefined || exploitant_id === '' ? null : entier(exploitant_id);
    if (exploitant_id !== undefined && exploitant_id !== '' && exploitantId == null)
      return res.status(400).json({ error: 'exploitant_id invalide' });
    const avantId = avant === undefined || avant === '' ? null : entier(avant);
    if (avant !== undefined && avant !== '' && avantId == null) return res.status(400).json({ error: 'avant invalide' });
    const nb = limite === undefined || limite === '' ? 50 : entier(limite);
    if (nb == null || nb < 1) return res.status(400).json({ error: 'limite invalide' });

    const depuisIso = depuis(periode.ms);
    // Filtres communs (hors niveau, pour les compteurs par niveau)
    const conditions = ['ts >= ?'];
    const params: unknown[] = [depuisIso];
    if (typeof type === 'string' && type) {
      conditions.push('type = ?');
      params.push(type);
    }
    if (exploitantId != null) {
      conditions.push('exploitant_id = ?');
      params.push(exploitantId);
    }
    if (typeof code === 'string' && code.trim()) {
      conditions.push('code LIKE ?');
      params.push(`%${code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')}%`);
    }
    if (typeof q === 'string' && q.trim()) {
      // Texte libre sur le nom ou l'email de l'exploitant
      const motif = `%${q.trim().replace(/[\\%_]/g, (c) => '\\' + c)}%`;
      const ids = db
        .prepare<[string, string], { id: number }>(
          "SELECT id FROM exploitants WHERE nom LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\'"
        )
        .all(motif, motif)
        .map((l) => l.id);
      conditions.push(ids.length ? `exploitant_id IN (${ids.map(() => '?').join(', ')})` : '0');
      params.push(...ids);
    }

    viderFile();
    const parNiveau = logsDb
      .prepare<unknown[], { niveau: NiveauLog; n: number }>(
        `SELECT niveau, COUNT(*) AS n FROM logs WHERE ${conditions.join(' AND ')} GROUP BY niveau`
      )
      .all(...params);
    const compte = (n: NiveauLog): number => parNiveau.find((l) => l.niveau === n)?.n ?? 0;

    const conditionsItems = [...conditions];
    const paramsItems = [...params];
    if (typeof niveau === 'string' && niveau) {
      conditionsItems.push('niveau = ?');
      paramsItems.push(niveau);
    }
    if (avantId != null) {
      conditionsItems.push('id < ?');
      paramsItems.push(avantId);
    }
    paramsItems.push(Math.min(nb, 200));
    const lignes = logsDb
      .prepare<unknown[], EntreeLog>(
        `SELECT * FROM logs WHERE ${conditionsItems.join(' AND ')} ORDER BY id DESC LIMIT ?`
      )
      .all(...paramsItems);
    const noms = nomsExploitants(lignes.flatMap((l) => (l.exploitant_id != null ? [l.exploitant_id] : [])));

    const stats = logsDb
      .prepare<[string], { requetes: number; erreurs_serveur: number }>(
        `SELECT SUM(type = 'requete') AS requetes, SUM(type = 'serveur') AS erreurs_serveur FROM logs WHERE ts >= ?`
      )
      .get(depuisIso);
    res.json({
      items: lignes.map((l) => ({
        id: l.id,
        ts: l.ts,
        niveau: l.niveau,
        type: l.type,
        titre: l.titre,
        methode: l.methode,
        route: l.route,
        statut: l.statut,
        duree_ms: l.duree_ms,
        exploitant: l.exploitant_id != null ? (noms.get(l.exploitant_id) ?? { id: l.exploitant_id, nom: 'Compte supprimé' }) : null,
        code: l.code,
      })),
      stats: {
        requetes: stats?.requetes ?? 0,
        erreurs_serveur: stats?.erreurs_serveur ?? 0,
        p95_ms: p95Requetes(depuisIso),
      },
      compteurs: { tout: compte('info') + compte('alerte') + compte('erreur'), erreur: compte('erreur'), alerte: compte('alerte'), info: compte('info') },
    });
  });

  router.get('/logs/:id', (req, res) => {
    const id = entier(req.params.id);
    viderFile();
    const l = id == null ? undefined : logsDb.prepare<[number], EntreeLog>('SELECT * FROM logs WHERE id = ?').get(id);
    if (!l) return res.status(404).json({ error: 'Entrée de log introuvable' });
    const lies = l.code
      ? logsDb
          .prepare<[string, number], { ts: string; niveau: NiveauLog; titre: string | null }>(
            'SELECT ts, niveau, titre FROM logs WHERE code = ? AND id <> ? ORDER BY id'
          )
          .all(l.code, l.id)
      : [];
    const exploitant = l.exploitant_id != null ? (nomsExploitants([l.exploitant_id]).get(l.exploitant_id) ?? null) : null;
    let details: unknown = null;
    try {
      details = l.details ? JSON.parse(l.details) : null;
    } catch {
      details = l.details;
    }
    journaliser(req, 'consultation_log', exploitant ? exploitant.id : null, { code_log: l.code, log_id: l.id });
    res.json({
      id: l.id,
      ts: l.ts,
      niveau: l.niveau,
      type: l.type,
      code: l.code,
      exploitant,
      methode: l.methode,
      route: l.route,
      statut: l.statut,
      duree_ms: l.duree_ms,
      titre: l.titre,
      message: l.message,
      trace: l.trace,
      details,
      lies,
    });
  });
}
