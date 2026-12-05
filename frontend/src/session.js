// État de la session partagé par l'espace exploitant et ses composants.
import { computed, ref } from 'vue';

// Accès donné par GET /api/auth/me : 'complet', 'lecture_seule' (abonnement terminé :
// consultation seulement) ou 'bloque'
export const acces = ref('complet');
export const lectureSeule = computed(() => acces.value === 'lecture_seule');

export const MESSAGE_LECTURE_SEULE =
  'Votre abonnement a pris fin : vos données restent consultables. Choisissez une formule pour continuer à saisir.';
