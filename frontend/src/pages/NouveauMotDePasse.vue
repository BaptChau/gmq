<script setup>
// /nouveau-mot-de-passe?jeton=… : lien reçu par email (valable 1 heure, usage unique).
// Le jeton n'est lu qu'une fois la page montée : le HTML pré-rendu (sans jeton) reste identique.
import { ref, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { useHead } from '@unhead/vue';
import { api, setToken } from '../api.js';
import BandeauErreur from '../components/BandeauErreur.vue';

useHead({
  title: 'Nouveau mot de passe — Suivi GMQ',
  meta: [
    { name: 'description', content: 'Choisissez un nouveau mot de passe pour votre compte Suivi GMQ.' },
    { name: 'robots', content: 'noindex' },
  ],
});

const LONGUEUR_MIN = 8;
const route = useRoute();
const jeton = ref('');
const lienIncomplet = ref(false);
const motDePasse = ref('');
const confirmation = ref('');
const erreur = ref(null);
const lienInvalide = ref(false);
const termine = ref(false);
const enCours = ref(false);

onMounted(() => {
  jeton.value = typeof route.query.jeton === 'string' ? route.query.jeton : '';
  lienIncomplet.value = !jeton.value;
});

async function valider() {
  erreur.value = null;
  lienInvalide.value = false;
  if (motDePasse.value.length < LONGUEUR_MIN) {
    erreur.value = `Le mot de passe doit faire au moins ${LONGUEUR_MIN} caractères.`;
    return;
  }
  if (motDePasse.value !== confirmation.value) {
    erreur.value = 'Les deux mots de passe ne sont pas identiques.';
    return;
  }
  enCours.value = true;
  try {
    await api.nouveauMotDePasse(jeton.value, motDePasse.value);
    // Toutes les sessions sont fermées par le serveur, y compris celle de ce navigateur
    setToken(null);
    termine.value = true;
  } catch (e) {
    erreur.value = e;
    lienInvalide.value = e.statut === 400;
  } finally {
    enCours.value = false;
  }
}
</script>

<template>
  <div class="appli">
    <div class="login-wrap">
      <div v-if="termine" class="card login-card" role="status">
        <h1 class="login-titre">Mot de passe modifié</h1>
        <p class="aide">Votre nouveau mot de passe est enregistré. Vos autres appareils ont été déconnectés.</p>
        <RouterLink class="btn pleine-largeur" to="/connexion">Se connecter</RouterLink>
      </div>
      <div v-else-if="lienIncomplet" class="card login-card">
        <h1 class="login-titre">Lien incomplet</h1>
        <p class="aide">
          Ouvrez le lien reçu par email en entier, ou demandez-en un nouveau.
        </p>
        <RouterLink class="btn pleine-largeur" to="/mot-de-passe-oublie">Demander un nouveau lien</RouterLink>
      </div>
      <form v-else class="card login-card" novalidate @submit.prevent="valider">
        <h1 class="login-titre">Nouveau mot de passe</h1>
        <p class="aide">Choisissez un mot de passe que vous n'utilisez pas ailleurs.</p>

        <BandeauErreur v-if="erreur" :erreur="erreur" />
        <p v-if="lienInvalide" class="bascule">
          <RouterLink to="/mot-de-passe-oublie">Demander un nouveau lien</RouterLink>
        </p>

        <div class="champ">
          <label for="nmdp-1">Nouveau mot de passe</label>
          <span class="exemple">Au moins {{ LONGUEUR_MIN }} caractères.</span>
          <input id="nmdp-1" v-model="motDePasse" type="password" autocomplete="new-password" />
        </div>
        <div class="champ">
          <label for="nmdp-2">Confirmez le mot de passe</label>
          <input id="nmdp-2" v-model="confirmation" type="password" autocomplete="new-password" />
        </div>

        <button class="pleine-largeur" type="submit" :disabled="enCours">
          {{ enCours ? 'Veuillez patienter…' : 'Enregistrer le mot de passe' }}
        </button>
      </form>
    </div>
  </div>
</template>
