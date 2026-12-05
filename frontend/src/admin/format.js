// Mise en forme des dates, nombres et libellés du back-office (heure locale du navigateur).

const nf = new Intl.NumberFormat('fr-FR');
export const nombre = (n) => (n === null || n === undefined ? '—' : nf.format(n));

const deux = (n) => String(n).padStart(2, '0');
const jour = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const ecartJours = (d) => Math.round((jour(new Date()) - jour(d)) / 86400000);
const lire = (v) => (v ? new Date(v) : null);

export const heure = (v) => { const d = lire(v); return d ? `${deux(d.getHours())}:${deux(d.getMinutes())}` : ''; };
export const heureSec = (v) => { const d = lire(v); return d ? `${heure(d)}:${deux(d.getSeconds())}` : ''; };
export const heureMs = (v) => { const d = lire(v); return d ? `${heureSec(d)}.${String(d.getMilliseconds()).padStart(3, '0')}` : ''; };
export const jjmm = (v) => { const d = lire(v); return d ? `${deux(d.getDate())}/${deux(d.getMonth() + 1)}` : ''; };
export const jjmmaaaa = (v) => { const d = lire(v); return d ? `${jjmm(d)}/${d.getFullYear()}` : ''; };

/** « 14 mars 2026 » */
export const dateLongue = (v) => { const d = lire(v); return d ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : ''; };
/** « 28 nov. » */
export const dateCourte = (v) => { const d = lire(v); return d ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''; };
/** « 2 sept. 2026 » */
export const dateMoyenne = (v) => { const d = lire(v); return d ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
/** « Vendredi 5 décembre 2026, 15:44 » */
export const maintenantLong = () => {
  const d = new Date();
  const t = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}, ${heure(d)}`;
};

/** « Aujourd'hui, 14:02 », « Hier, 19:40 », « Il y a 3 jours », « 12 nov. 2026 », « Jamais » */
export function relatif(v, vide = 'Jamais') {
  const d = lire(v);
  if (!d) return vide;
  const n = ecartJours(d);
  if (n <= 0) return `Aujourd'hui, ${heure(d)}`;
  if (n === 1) return `Hier, ${heure(d)}`;
  if (n < 7) return `Il y a ${n} jours`;
  return dateMoyenne(d);
}

/** « Auj. 14:02 », « Hier 18:30 », « 01/12 07:50 » (colonnes de dates étroites) */
export function quandCourt(v) {
  const d = lire(v);
  if (!d) return '';
  const n = ecartJours(d);
  if (n <= 0) return `Auj. ${heure(d)}`;
  if (n === 1) return `Hier ${heure(d)}`;
  return `${jjmm(d)} ${heure(d)}`;
}

/** « Aujourd'hui à 03:00 », « Hier à 03:00 », « 3 déc. à 03:00 » */
export function quandA(v) {
  const d = lire(v);
  if (!d) return '';
  const n = ecartJours(d);
  const j = n <= 0 ? "Aujourd'hui" : n === 1 ? 'Hier' : dateCourte(d);
  return `${j} à ${heure(d)}`;
}

/** Durée écoulée lisible : « 21 heures », « 3 jours » */
export function depuis(v) {
  const d = lire(v);
  if (!d) return '';
  const h = Math.max(0, Math.floor((Date.now() - d) / 3600000));
  if (h < 1) return "moins d'une heure";
  if (h < 48) return `${h} heure${h > 1 ? 's' : ''}`;
  return `${Math.floor(h / 24)} jours`;
}

/** Octets en « 4,2 Mo » */
export function taille(octets) {
  if (octets === null || octets === undefined) return '';
  const unites = ['octets', 'Ko', 'Mo', 'Go'];
  let v = octets;
  let i = 0;
  while (v >= 1024 && i < unites.length - 1) { v /= 1024; i++; }
  return `${i ? v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : v} ${unites[i]}`;
}

export const euros = (centimes) =>
  centimes === null || centimes === undefined ? '' : `${(centimes / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`;

/** « 12,50 € », « 12 », « 12.5 » -> 1250 ; vide -> null ; illisible -> NaN */
export function lireEuros(texte) {
  const t = String(texte ?? '').replace(/€/g, '').replace(/\s/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}

export const nomExploitant = (e) => (e ? e.nom || e.email || `Exploitant n° ${e.id}` : '—');

export const STATUTS = {
  en_attente: { label: 'À valider', classe: 't-alerte' },
  actif: { label: 'Actif', classe: 't-ok' },
  gele: { label: 'Gelé', classe: 't-erreur' },
};

export const NIVEAUX = {
  erreur: { label: 'Erreur', classe: 't-erreur' },
  alerte: { label: 'Alerte', classe: 't-alerte' },
  info: { label: 'Info', classe: 't-info' },
};

export const TYPES_LOG = { requete: 'Requête', serveur: 'Serveur', evenement: 'Événement', navigateur: 'Navigateur' };

export const PERIODES = [
  ['7j', '7 derniers jours'],
  ['30j', '30 derniers jours'],
  ['24h', "Aujourd'hui"],
];
export const PERIODE_COURTE = { '24h': '24 h', '7j': '7 j', '30j': '30 j' };
