// Types des lignes de la base et des objets métier exposés par l'API.

/** Motifs de sortie de l'élevage (archivage). */
export type MotifSortie = 'abattoir' | 'vendu' | 'mort';

/** Type d'une pesée : sur pied ou poids de carcasse (sortie d'abattoir). */
export type TypePesee = 'vif' | 'carcasse';

/** Ligne de la table `exploitants`. */
export interface Exploitant {
  id: number;
  email: string;
  mot_de_passe: string | null; // hash bcrypt ; NULL => compte non connectable
  nom: string | null;
  cree_le: string;
}

/** Exploitant tel qu'exposé par l'API (sans hash). */
export interface ExploitantPublic {
  id: number;
  email: string;
  nom: string | null;
}

/** Contenu du jeton JWT, attaché à `req.exploitant` par le middleware d'authentification. */
export interface JetonExploitant extends ExploitantPublic {
  iat?: number;
  exp?: number;
}

/** Ligne de la table `meres`. */
export interface Mere {
  id: number;
  exploitant_id: number;
  numero: string;
  nom: string | null;
}

/** Ligne de la table `broutards`. */
export interface Broutard {
  exploitant_id: number;
  numero: string;
  mere_id: number | null;
  debut_engraissement: string;
  rendement: number | null;
  sortie_date: string | null;
  sortie_motif: MotifSortie | null;
  sortie_cause: string | null;
  cree_le: string;
}

/** Broutard joint à sa mère (requête SELECT_BROUTARD). */
export interface BroutardAvecMere extends Broutard {
  mere_numero: string | null;
  mere_nom: string | null;
}

/** Ligne de la table `pesees`. */
export interface Pesee {
  id: number;
  exploitant_id: number;
  broutard_numero: string;
  date: string;
  poids: number;
  type: TypePesee;
}

/** Point de mesure utilisé pour le GMQ (poids vif estimé si carcasse). */
export interface PointPesee {
  date: string;
  poids: number;
  type: TypePesee;
  poids_vif: number;
}

/** Résultat du calcul de GMQ d'un broutard. */
export interface ResultatGmq {
  nb_pesees: number;
  rendement: number;
  poids_carcasse: number | null;
  poids_vif_estime: number | null;
  a_carcasse: boolean;
  premier: PointPesee | null;
  dernier: PointPesee | null;
  gmq_g_jour: number | null;
}

/** Broutard enrichi (GMQ, mère, carcasse, statut) renvoyé par l'API. */
export interface BroutardEnrichi extends BroutardAvecMere {
  gmq_g_jour: number | null;
  nb_pesees: number;
  premiere_pesee: PointPesee | null;
  derniere_pesee: PointPesee | null;
  rendement_applique: number;
  poids_carcasse: number | null;
  poids_vif_estime: number | null;
  a_carcasse: boolean;
  sorti: boolean;
}

/**
 * Corps de requête JSON : non fiable, chaque champ est `unknown` et doit être
 * vérifié avant usage. `express.json()` ne produit que des objets ou tableaux
 * (et `{}` sans corps).
 */
export type CorpsRequete = Readonly<Record<string, unknown>>;

/** Champs attendus (non vérifiés) par chaque route. */
export interface CorpsAuth {
  email: unknown;
  mot_de_passe: unknown;
  nom?: unknown;
}
export interface CorpsMere {
  numero: unknown;
  nom: unknown;
}
export interface CorpsBroutard {
  numero: unknown;
  mere_id: unknown;
  debut_engraissement: unknown;
  rendement: unknown;
}
export interface CorpsSortie {
  motif: unknown;
  date: unknown;
  poids: unknown;
  cause: unknown;
}
export interface CorpsPesee {
  date: unknown;
  poids: unknown;
  type: unknown;
}

declare global {
  namespace Express {
    interface Request {
      /** Exploitant connecté (posé par le middleware `authRequis`). */
      exploitant?: JetonExploitant;
    }
  }
}
