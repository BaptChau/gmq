// Back-office : réglages des abonnements, formules et abonnement de chaque exploitant.
import type { Router } from 'express';
import db, { EMAIL_ANCIENNES_DONNEES } from '../db.js';
import {
  abonnementPublic,
  accesExploitant,
  desactiverAbonnements,
  enregistrerAbonnement,
  enregistrerFormules,
  enregistrerReglages,
  finEssai,
  getAbonnement,
  listerFormules,
  reglagesAbonnements,
  validerAbonnement,
  validerFormules,
  validerReglages,
} from '../abonnements.js';
import { emails, envoyerEnArrierePlan } from '../mail.js';
import { corpsObjet, getExploitant, nomAffiche } from './commun.js';
import { journaliser } from './journal.js';
import type { AbonnementLigne } from '../types.js';

export function routesAbonnements(router: Router): void {
  router.get('/abonnements/reglages', (req, res) => {
    res.json(reglagesAbonnements());
  });

  // Programme (ou modifie) l'activation des abonnements
  router.put('/abonnements/reglages', (req, res) => {
    const avant = reglagesAbonnements();
    const resultat = validerReglages(corpsObjet(req));
    if ('erreur' in resultat) return res.status(400).json({ error: resultat.erreur });
    const v = resultat.valeurs;
    enregistrerReglages(v);
    journaliser(req, 'reglages_abonnements', null, { ...v });
    const apres = reglagesAbonnements();
    // Annonce par email aux exploitants actifs, à la première programmation seulement
    if (v.prevenir_email && avant.etat === 'gratuit') {
      const actifs = db
        .prepare<[string], { email: string; cree_le: string }>(
          "SELECT email, cree_le FROM exploitants WHERE statut = 'actif' AND email <> ?"
        )
        .all(EMAIL_ANCIENNES_DONNEES);
      for (const e of actifs)
        envoyerEnArrierePlan(
          emails.annonceAbonnements(e.email, v.date_activation!, finEssai(e.cree_le, apres) ?? v.date_activation!)
        );
    }
    res.json(apres);
  });

  // Retour immédiat à la gratuité
  router.delete('/abonnements/reglages', (req, res) => {
    desactiverAbonnements();
    journaliser(req, 'abonnements_desactives');
    res.json(reglagesAbonnements());
  });

  router.get('/abonnements/formules', (req, res) => {
    res.json({ formules: listerFormules() });
  });

  router.put('/abonnements/formules', (req, res) => {
    const resultat = validerFormules(corpsObjet(req));
    if ('erreur' in resultat) return res.status(400).json({ error: resultat.erreur });
    enregistrerFormules(resultat.valeurs);
    journaliser(req, 'formules', null, { formules: resultat.valeurs });
    res.json({ formules: listerFormules() });
  });

  // Abonnement et accès de chaque exploitant
  router.get('/abonnements', (req, res) => {
    const lignes = db
      .prepare<[string], { id: number; nom: string | null; email: string } & Partial<AbonnementLigne>>(
        `SELECT e.id, e.nom, e.email, a.formule, a.statut, a.debut, a.fin, a.notes, a.offert
         FROM exploitants e LEFT JOIN abonnements a ON a.exploitant_id = e.id
         WHERE e.email <> ? ORDER BY COALESCE(e.nom, e.email) COLLATE NOCASE, e.id`
      )
      .all(EMAIL_ANCIENNES_DONNEES);
    const reglages = reglagesAbonnements();
    res.json({
      items: lignes.map((l) => ({
        exploitant_id: l.id,
        nom: nomAffiche(l),
        formule: l.formule ?? null,
        statut: l.statut ?? null,
        debut: l.debut ?? null,
        fin: l.fin ?? null,
        notes: l.notes ?? null,
        offert: l.offert === 1,
        acces: accesExploitant(l.id, reglages),
      })),
    });
  });

  router.put('/exploitants/:id/abonnement', (req, res) => {
    const e = getExploitant(req.params.id);
    if (!e) return res.status(404).json({ error: 'Exploitant introuvable' });
    const resultat = validerAbonnement(corpsObjet(req));
    if ('erreur' in resultat) return res.status(400).json({ error: resultat.erreur });
    const abonnement = enregistrerAbonnement(e.id, resultat.valeurs);
    journaliser(req, 'abonnement', e.id, { ...resultat.valeurs, offert: resultat.valeurs.offert === 1 });
    res.json(abonnementPublic(abonnement));
  });

  router.delete('/exploitants/:id/abonnement', (req, res) => {
    const e = getExploitant(req.params.id);
    if (!e) return res.status(404).json({ error: 'Exploitant introuvable' });
    if (!getAbonnement(e.id)) return res.status(404).json({ error: 'Aucun abonnement' });
    db.prepare('DELETE FROM abonnements WHERE exploitant_id = ?').run(e.id);
    journaliser(req, 'abonnement_supprime', e.id);
    res.status(204).end();
  });
}
