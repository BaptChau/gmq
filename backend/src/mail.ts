// Envoi des emails : SMTP (nodemailer) si SMTP_URL est défini ; sinon, si MAIL_OUTBOX_DIR
// est défini, chaque email est écrit en JSON dans ce dossier (tests) ; sinon il est affiché
// sur la sortie standard (développement).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { logger } from './logger.js';

const SMTP_URL = process.env.SMTP_URL || '';
const MAIL_OUTBOX_DIR = process.env.MAIL_OUTBOX_DIR || '';
const MAIL_FROM = process.env.MAIL_FROM || 'GMQ <no-reply@localhost>';
/** Adresse publique de l'application, pour les liens des emails. */
export const APP_URL = (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const transport = SMTP_URL ? nodemailer.createTransport(SMTP_URL) : null;

/** Envoie un email. Lève une erreur si l'envoi échoue (l'appelant décide quoi en faire). */
export async function envoyerEmail(email: Email): Promise<void> {
  if (transport) {
    await transport.sendMail({ from: MAIL_FROM, to: email.to, subject: email.subject, text: email.text, html: email.html });
    logger.info({ to: email.to, subject: email.subject }, 'Email envoyé');
    return;
  }
  const ts = new Date().toISOString();
  if (MAIL_OUTBOX_DIR) {
    mkdirSync(MAIL_OUTBOX_DIR, { recursive: true });
    const nom = `${ts.replace(/[:.]/g, '-')}-${randomBytes(4).toString('hex')}.json`;
    writeFileSync(join(MAIL_OUTBOX_DIR, nom), JSON.stringify({ ...email, ts }, null, 2));
    return;
  }
  // Ni SMTP ni boîte de test : affichage sur stdout. En production on n'affiche pas le
  // contenu (il peut contenir un lien de nouveau mot de passe).
  if (process.env.NODE_ENV === 'production')
    logger.warn({ to: email.to, subject: email.subject }, 'Email non envoyé : SMTP_URL non défini');
  else logger.info({ email: { to: email.to, subject: email.subject, text: email.text, ts } }, 'Email (non envoyé, affiché ici)');
}

/** Envoie sans attendre ; une erreur d'envoi est journalisée, jamais propagée. */
export function envoyerEnArrierePlan(email: Email, surErreur?: (err: unknown) => void): void {
  envoyerEmail(email).catch((err: unknown) => {
    logger.error({ err, to: email.to, subject: email.subject }, "Échec d'envoi d'email");
    surErreur?.(err);
  });
}

const echapper = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** Construit un email simple (texte + HTML) à partir de paragraphes et d'un bouton optionnel. */
function composer(to: string, subject: string, paragraphes: string[], bouton?: { texte: string; url: string }): Email {
  const text = [...paragraphes, ...(bouton ? [`${bouton.texte} : ${bouton.url}`] : []), 'Une question ? Répondez simplement à cet email.'].join('\n\n');
  const html = [
    '<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1c1f1a">',
    ...paragraphes.map((p) => `<p>${echapper(p)}</p>`),
    bouton
      ? `<p><a href="${echapper(bouton.url)}" style="display:inline-block;padding:12px 18px;background:#2f5d3a;color:#fff;border-radius:10px;text-decoration:none;font-weight:600">${echapper(bouton.texte)}</a></p>`
      : '',
    '<p style="color:#5d6458;font-size:14px">Une question ? Répondez simplement à cet email.</p>',
    '</div>',
  ].join('');
  return { to, subject, text, html };
}

export const emails = {
  compteValide: (to: string): Email =>
    composer(
      to,
      'Votre compte GMQ est prêt',
      ['Bonjour,', 'Votre compte GMQ est validé. Vous pouvez suivre la croissance de vos broutards dès maintenant.'],
      { texte: 'Se connecter', url: `${APP_URL}/` }
    ),
  inscriptionRefusee: (to: string, motif: string): Email =>
    composer(to, 'Votre inscription à GMQ', [
      'Bonjour,',
      "Nous ne pouvons pas donner suite à votre inscription à GMQ et votre compte a été supprimé.",
      `Motif : ${motif}`,
    ]),
  lienMotDePasse: (to: string, jeton: string): Email =>
    composer(
      to,
      'Choisissez un nouveau mot de passe GMQ',
      [
        'Bonjour,',
        'Pour choisir un nouveau mot de passe, utilisez le lien ci-dessous. Il est valable 1 heure et ne sert qu’une fois.',
        "Si vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre mot de passe actuel reste valable.",
      ],
      { texte: 'Choisir un nouveau mot de passe', url: `${APP_URL}/nouveau-mot-de-passe?jeton=${encodeURIComponent(jeton)}` }
    ),
  motDePasseChange: (to: string): Email =>
    composer(to, 'Votre mot de passe GMQ a été changé', [
      'Bonjour,',
      'Le mot de passe de votre compte GMQ vient d’être changé et vos sessions ouvertes ont été fermées.',
      "Si vous n'êtes pas à l'origine de ce changement, répondez à cet email.",
    ]),
  annonceAbonnements: (to: string, dateActivation: string, finEssai: string): Email =>
    composer(
      to,
      'GMQ : les abonnements arrivent',
      [
        'Bonjour,',
        `GMQ passera aux abonnements le ${dateFr(dateActivation)}. Rien ne change pour vous d'ici là.`,
        `Vous gardez l'accès complet jusqu'au ${dateFr(finEssai)}. Nous vous préviendrons à nouveau avant la fin de cette période.`,
      ],
      { texte: 'Ouvrir GMQ', url: `${APP_URL}/` }
    ),
};

/** 'YYYY-MM-DD' => « 31 janvier 2027 ». */
export function dateFr(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isNaN(d.getTime())
    ? date
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
