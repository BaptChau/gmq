// Tarifs publics (GET /api/public/tarifs), chargés une seule fois dans le navigateur et partagés par
// l'en-tête (lien « Tarifs »), le pied de page (« Conditions de vente ») et la page /tarifs.
// Jamais lus au pré-rendu : le HTML pré-rendu ne montre ni lien ni prix, pour que l'hydratation corresponde.
import { ref, computed } from 'vue';
import { appeler } from './erreurs.js';

export const tarifs = ref(null); // { visible, etat, date_activation, essai_jours, formules } une fois chargés
export const erreurTarifs = ref(null);
let enCours = null;

export function chargerTarifs({ forcer = false } = {}) {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (enCours && !forcer) return enCours;
  erreurTarifs.value = null;
  enCours = appeler('/api/public/tarifs')
    .then((r) => r.json())
    .then((d) => {
      tarifs.value = d;
      return d;
    })
    .catch((e) => {
      erreurTarifs.value = e;
      enCours = null; // nouvel essai possible
      return null;
    });
  return enCours;
}

/** Vrai seulement quand les abonnements sont programmés ou actifs (le serveur décide). */
export const tarifsVisibles = computed(() => tarifs.value?.visible === true);
