// Back-office : tableau de bord (santé, chiffres, à traiter, semaine, exploitants).
import { statfsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Router } from 'express';
import db, { CHEMIN_BASE, EMAIL_ANCIENNES_DONNEES } from '../db.js';
import logsDb, { CONSERVATION_JOURS, tailleLogs, viderFile } from '../journalisation/stockage.js';
import { libelleRoute } from '../journalisation/requetes.js';
import { lireReglage } from '../abonnements.js';
import { sqlDepuisDate } from '../outils.js';
import { depuis, erreursParExploitant, lirePeriode, nomAffiche, nomsExploitants, p95Requetes } from './commun.js';
import type { StatutCompte } from '../types.js';

const PERIODES = ['24h', '7j', '30j'] as const;
const JOUR_MS = 24 * 3600 * 1000;

/** Dernière sauvegarde enregistrée par `npm run sauvegarde`. */
export interface InfoSauvegarde {
  date: string;
  taille_octets: number;
}

const HEURE = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
const JOUR_HEURE = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const heure = (iso: string): string => HEURE.format(new Date(iso));

/** Occupation du disque de la base (%), ou null si indisponible. */
function disquePct(): number | null {
  try {
    const s = statfsSync(dirname(CHEMIN_BASE));
    if (!s.blocks) return null;
    return Math.round((1 - s.bavail / s.blocks) * 100);
  } catch {
    return null;
  }
}

export function routesTableauDeBord(router: Router): void {
  router.get('/tableau-de-bord', (req, res) => {
    const periode = lirePeriode(req, PERIODES, '7j');
    if (!periode) return res.status(400).json({ error: 'periode invalide (attendu : 24h, 7j ou 30j)' });
    viderFile();
    const maintenant = Date.now();
    const debut = new Date(maintenant - periode.ms);
    const debutPrecedent = new Date(maintenant - 2 * periode.ms);
    const iso24h = depuis(JOUR_MS, maintenant);
    const iso7j = depuis(7 * JOUR_MS, maintenant);
    const sql7j = sqlDepuisDate(new Date(maintenant - 7 * JOUR_MS));
    const n = (sql: string, ...params: unknown[]): number => db.prepare<unknown[], { n: number }>(sql).get(...params)?.n ?? 0;
    const nLogs = (sql: string, ...params: unknown[]): number =>
      logsDb.prepare<unknown[], { n: number }>(sql).get(...params)?.n ?? 0;

    /* --- Santé --- */
    const erreursRecentes = nLogs("SELECT COUNT(*) AS n FROM logs WHERE type = 'serveur' AND ts >= ?", depuis(15 * 60 * 1000, maintenant));
    const sauvegarde = lireReglage<InfoSauvegarde>('derniere_sauvegarde');

    /* --- Chiffres --- */
    const actifsIds = new Set(
      logsDb
        .prepare<[string], { exploitant_id: number }>(
          "SELECT DISTINCT exploitant_id FROM logs WHERE type = 'requete' AND ts >= ? AND exploitant_id IS NOT NULL"
        )
        .all(debut.toISOString())
        .map((l) => l.exploitant_id)
    );
    const comptes = db
      .prepare<[string], { id: number; nom: string | null; email: string; statut: StatutCompte; derniere_connexion: string | null; cree_le: string }>(
        'SELECT id, nom, email, statut, derniere_connexion, cree_le FROM exploitants WHERE email <> ?'
      )
      .all(EMAIL_ANCIENNES_DONNEES);
    const actifs = comptes.filter((c) => c.statut === 'actif');
    const exploitantsActifs = actifs.filter(
      (c) => actifsIds.has(c.id) || (c.derniere_connexion != null && c.derniere_connexion >= debut.toISOString())
    ).length;
    const dateDebut = debut.toISOString().slice(0, 10);

    /* --- À traiter --- */
    const aTraiter: { type: 'erreurs' | 'compte' | 'connexions_echouees'; titre: string; detail: string; exploitant_id: number | null; code: string | null }[] = [];
    const groupesErreurs = logsDb
      .prepare<[string], { exploitant_id: number | null; methode: string | null; route: string | null; n: number; dernier: string; code: string | null }>(
        // « code » : colonne nue, prise sur la ligne du MAX(ts) (comportement documenté de SQLite)
        `SELECT exploitant_id, methode, route, COUNT(*) AS n, MAX(ts) AS dernier, code
         FROM logs WHERE type = 'serveur' AND ts >= ?
         GROUP BY exploitant_id, methode, route ORDER BY dernier DESC LIMIT 10`
      )
      .all(iso24h);
    const noms = nomsExploitants(groupesErreurs.flatMap((g) => (g.exploitant_id != null ? [g.exploitant_id] : [])));
    for (const g of groupesErreurs)
      aTraiter.push({
        type: 'erreurs',
        titre: `${g.n} erreur${g.n > 1 ? 's' : ''} ${libelleRoute(g.methode, g.route)}`,
        detail: `${g.exploitant_id != null ? (noms.get(g.exploitant_id)?.nom ?? 'Compte supprimé') : 'Sans compte'} · ${g.n > 1 ? 'dernière à' : 'à'} ${heure(g.dernier)}`,
        exploitant_id: g.exploitant_id,
        code: g.code,
      });
    for (const c of comptes.filter((c) => c.statut === 'en_attente'))
      aTraiter.push({
        type: 'compte',
        titre: 'Inscription à valider',
        detail: `${nomAffiche(c)} · inscription le ${JOUR_HEURE.format(new Date(`${c.cree_le.replace(' ', 'T')}Z`)).replace(' ', ' à ')}`,
        exploitant_id: c.id,
        code: null,
      });
    const alertes = logsDb
      .prepare<[string], { titre: string | null; message: string | null; exploitant_id: number | null; code: string | null; ts: string }>(
        `SELECT titre, message, exploitant_id, code, ts FROM logs
         WHERE type = 'evenement' AND niveau = 'alerte' AND titre LIKE '%connexions échouées%' AND ts >= ?
         ORDER BY ts DESC LIMIT 10`
      )
      .all(iso24h);
    for (const a of alertes)
      aTraiter.push({
        type: 'connexions_echouees',
        titre: a.titre ?? 'Connexions échouées',
        detail: `${a.message ?? ''} · ${heure(a.ts)}`.replace(/^ · /, ''),
        exploitant_id: a.exploitant_id,
        code: a.code,
      });

    /* --- Exploitants --- */
    const erreursPeriode = erreursParExploitant(debut.toISOString());
    const parExploitant = (sql: string, ...params: unknown[]): Map<number, number> =>
      new Map(
        db
          .prepare<unknown[], { exploitant_id: number; n: number }>(sql)
          .all(...params)
          .map((l) => [l.exploitant_id, l.n])
      );
    const enCours = parExploitant(
      'SELECT exploitant_id, COUNT(*) AS n FROM broutards WHERE sortie_date IS NULL GROUP BY exploitant_id'
    );
    const peseesPeriode = parExploitant(
      'SELECT exploitant_id, COUNT(*) AS n FROM pesees WHERE cree_le >= ? GROUP BY exploitant_id',
      sqlDepuisDate(debut)
    );
    const ordre = (c: (typeof comptes)[number]): string => c.derniere_connexion ?? '';
    const exploitants = [...comptes]
      .sort((a, b) => (a.statut === 'en_attente' ? 1 : 0) - (b.statut === 'en_attente' ? 1 : 0) || ordre(b).localeCompare(ordre(a)))
      .slice(0, 100)
      .map((c) => ({
        id: c.id,
        nom: c.nom,
        email: c.email,
        statut: c.statut,
        derniere_connexion: c.derniere_connexion,
        broutards_en_cours: enCours.get(c.id) ?? 0,
        pesees_periode: peseesPeriode.get(c.id) ?? 0,
        erreurs_periode: erreursPeriode.get(c.id) ?? 0,
      }));

    const archivagesSemaine = db
      .prepare<[string], { sortie_motif: string; n: number }>(
        'SELECT sortie_motif, COUNT(*) AS n FROM broutards WHERE sortie_date >= ? GROUP BY sortie_motif'
      )
      .all(iso7j.slice(0, 10));
    const motif = (m: string): number => archivagesSemaine.find((a) => a.sortie_motif === m)?.n ?? 0;

    res.json({
      sante: {
        api: erreursRecentes > 0 ? 'degrade' : 'ok',
        p95_ms: p95Requetes(debut.toISOString()),
        derniere_sauvegarde: sauvegarde ? { date: sauvegarde.date, taille_octets: sauvegarde.taille_octets } : null,
        disque_pct: disquePct(),
        logs: { jours_conservation: CONSERVATION_JOURS.info, taille_octets: tailleLogs() },
      },
      chiffres: {
        exploitants_actifs: exploitantsActifs,
        exploitants_total: actifs.length,
        pesees: n('SELECT COUNT(*) AS n FROM pesees WHERE cree_le >= ?', sqlDepuisDate(debut)),
        pesees_periode_precedente: n(
          'SELECT COUNT(*) AS n FROM pesees WHERE cree_le >= ? AND cree_le < ?',
          sqlDepuisDate(debutPrecedent),
          sqlDepuisDate(debut)
        ),
        broutards_en_cours: n('SELECT COUNT(*) AS n FROM broutards WHERE sortie_date IS NULL'),
        archivages: n('SELECT COUNT(*) AS n FROM broutards WHERE sortie_date >= ?', dateDebut),
        erreurs_serveur_24h: nLogs("SELECT COUNT(*) AS n FROM logs WHERE type = 'serveur' AND ts >= ?", iso24h),
      },
      a_traiter: aTraiter,
      semaine: {
        inscriptions: n('SELECT COUNT(*) AS n FROM exploitants WHERE cree_le >= ? AND email <> ?', sql7j, EMAIL_ANCIENNES_DONNEES),
        broutards_crees: n('SELECT COUNT(*) AS n FROM broutards WHERE cree_le >= ?', sql7j),
        archivages: { abattoir: motif('abattoir'), vendu: motif('vendu'), mort: motif('mort') },
        erreurs_navigateur: nLogs("SELECT COUNT(*) AS n FROM logs WHERE type = 'navigateur' AND ts >= ?", iso7j),
      },
      exploitants,
    });
  });
}
