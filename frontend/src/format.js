// Libellés et formats partagés par l'application.

/**
 * Niveau de croissance à partir du GMQ (g/jour) : couleur, icône et mots simples.
 * Repères : moins de 800 g/j faible, de 800 à 1 100 g/j correcte, au-delà bonne.
 */
export function niveauCroissance(gmq) {
  if (gmq == null) return { classe: 'none', icone: 'attente', court: 'En attente', long: 'En attente de pesées' };
  if (gmq < 800) return { classe: 'low', icone: 'baisse', court: 'Faible', long: 'Croissance faible' };
  if (gmq < 1100) return { classe: 'mid', icone: 'stable', court: 'Correcte', long: 'Croissance correcte' };
  return { classe: 'good', icone: 'hausse', court: 'Bonne', long: 'Bonne croissance' };
}

const FORMAT_DATE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// '2026-03-01' -> '1 mars 2026' (date ISO interprétée sans décalage horaire)
export function dateLisible(iso) {
  if (!iso) return '';
  const [a, m, j] = iso.split('-').map(Number);
  return FORMAT_DATE.format(new Date(a, m - 1, j));
}

// 1050 -> '1 050' ; nombre(1.755, 2) -> '1,76'
export function nombre(n, decimales = 0) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: decimales }).format(n);
}

// Motifs de sortie de l'élevage (archivage)
export const MOTIFS_SORTIE = {
  abattoir: { court: 'Abattoir', long: "Parti à l'abattoir" },
  vendu: { court: 'Vendu', long: 'Vendu sur pied' },
  mort: { court: 'Mort', long: 'Mort' },
};

// Date du jour au format ISO 'YYYY-MM-DD'
export function aujourdhui() {
  return new Date().toISOString().slice(0, 10);
}

// Nombre de jours entre deux dates ISO
export function joursEntre(debut, fin) {
  const jour = (iso) => {
    const [a, m, j] = iso.split('-').map(Number);
    return Date.UTC(a, m - 1, j) / 86400000;
  };
  return jour(fin) - jour(debut);
}

// Dernière pesée de carcasse d'un broutard (pesées triées par date), ou null
export function derniereCarcasse(pesees = []) {
  return [...pesees].reverse().find((p) => p.type === 'carcasse') || null;
}
