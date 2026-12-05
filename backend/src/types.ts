// Types des lignes de la base et des objets métier exposés par l'API.

/** Motifs de sortie de l'élevage (archivage). */
export type MotifSortie = 'abattoir' | 'vendu' | 'mort';

/** Type d'une pesée : sur pied ou poids de carcasse (sortie d'abattoir). */
export type TypePesee = 'vif' | 'carcasse';

/** Statut d'un compte exploitant. */
export type StatutCompte = 'en_attente' | 'actif' | 'gele';

/** Ligne de la table `exploitants`. */
export interface Exploitant {
  id: number;
  email: string;
  mot_de_passe: string | null; // hash bcrypt ; NULL => compte non connectable
  nom: string | null;
  statut: StatutCompte;
  statut_motif: string | null;
  statut_maj_le: string | null;
  jeton_version: number;
  derniere_connexion: string | null;
  derniere_connexion_appareil: string | null;
  cree_le: string;
}

/** Exploitant tel qu'exposé par l'API (sans hash). */
export interface ExploitantPublic {
  id: number;
  email: string;
  nom: string | null;
}

/** Contenu du jeton JWT d'un exploitant (`v` : version de session, absente = 0). */
export interface JetonExploitant extends ExploitantPublic {
  v?: number;
  role?: string;
  iat?: number;
  exp?: number;
}

/** Exploitant connecté, relu en base à chaque requête (attaché à `req.exploitant`). */
export interface ExploitantConnecte extends ExploitantPublic {
  statut: StatutCompte;
  jeton_version: number;
}

/** Ligne de la table `admins`. */
export interface Admin {
  id: number;
  identifiant: string;
  nom: string | null;
  totp_secret: string | null;
  totp_dernier_pas: number;
  totp_secret_attente: string | null;
  activation_hash: string | null;
  activation_expire: string | null;
  jeton_version: number;
  cree_le: string;
}

/** Admin tel qu'exposé par l'API. */
export interface AdminPublic {
  id: number;
  identifiant: string;
  nom: string | null;
}

export type StatutAbonnement = 'essai' | 'actif' | 'impaye' | 'annule' | 'expire';
export type CodeFormule = 'gratuit' | 'standard' | 'pro';

/** Ligne de la table `abonnements` (offert : 0/1 en base). */
export interface AbonnementLigne {
  exploitant_id: number;
  formule: CodeFormule;
  statut: StatutAbonnement;
  debut: string | null;
  fin: string | null;
  fournisseur: string | null;
  fournisseur_client_id: string | null;
  fournisseur_abonnement_id: string | null;
  notes: string | null;
  offert: number;
  maj_le: string;
}

/** Abonnement exposé par l'API. */
export interface Abonnement {
  formule: CodeFormule;
  statut: StatutAbonnement;
  debut: string | null;
  fin: string | null;
  notes: string | null;
  offert: boolean;
}

/** Accès d'un exploitant à l'application selon l'état des abonnements. */
export type Acces = 'complet' | 'lecture_seule' | 'bloque';

/** État des abonnements : `actif` = programmé et date atteinte (calculé). */
export type EtatAbonnements = 'gratuit' | 'programme' | 'actif';

/** Réglages globaux des abonnements. */
export interface ReglagesAbonnements {
  etat: EtatAbonnements;
  date_activation: string | null;
  essai_jours: number;
  nouveaux: 'essai' | 'gratuit';
  sans_abonnement: 'lecture_seule' | 'bloque';
  prevenir_email: boolean;
}

/** Formule d'abonnement. */
export interface Formule {
  code: CodeFormule;
  libelle: string;
  prix_annuel_centimes: number | null;
  limite: number | null;
  proposee: boolean;
}

export type NiveauLog = 'info' | 'alerte' | 'erreur';
export type TypeLog = 'requete' | 'serveur' | 'evenement' | 'navigateur';

/** Entrée de logs.db. */
export interface EntreeLog {
  id: number;
  ts: string;
  niveau: NiveauLog;
  type: TypeLog;
  code: string | null;
  exploitant_id: number | null;
  methode: string | null;
  route: string | null;
  statut: number | null;
  duree_ms: number | null;
  titre: string | null;
  message: string | null;
  trace: string | null;
  details: string | null; // JSON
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
      exploitant?: ExploitantConnecte;
      /** Admin connecté (posé par `adminRequis` / `enrolementRequis`). */
      admin?: Admin;
      /** Code d'incident de la requête (XXXX-XX), aussi renvoyé dans X-Request-Id. */
      codeRequete?: string;
      /** Début de traitement (ms), pour la durée journalisée. */
      debutRequete?: number;
    }
  }
}
