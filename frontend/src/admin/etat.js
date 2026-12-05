// État partagé du back-office : admin connecté, enrôlement en cours, compteurs du menu, message bref.
import { reactive } from 'vue';
import { api } from './api.js';

export const etat = reactive({
  admin: null, // { id, identifiant, nom }
  enrolement: null, // { jeton, secret, uri } entre la connexion et l'activation de la double authentification
  compteurs: { aValider: 0, erreurs: 0 }, // pastilles du menu
  message: '', // confirmation d'une action (« Compte gelé. »)
});

let minuteur = null;
export function annoncer(texte) {
  etat.message = texte;
  clearTimeout(minuteur);
  minuteur = setTimeout(() => { etat.message = ''; }, 4000);
}

/** Pastilles du menu : inscriptions à valider, erreurs serveur des dernières 24 heures. */
export async function rafraichirCompteurs() {
  try {
    const [expl, logs] = await Promise.all([
      api.exploitants({ statut: 'en_attente' }),
      api.logs({ niveau: 'erreur', type: 'serveur', periode: '24h', limite: 1 }),
    ]);
    etat.compteurs.aValider = expl?.compteurs?.en_attente ?? 0;
    etat.compteurs.erreurs = logs?.stats?.erreurs_serveur ?? 0;
  } catch { /* pastilles indicatives : une panne ne bloque pas l'écran */ }
}
