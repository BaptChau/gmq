<script setup>
// /mot-de-passe-oublie : demande d'un lien de nouveau mot de passe par email.
// L'API répond toujours 204, que le compte existe ou non : le message ne donne aucun indice.
import { ref } from 'vue';
import { useHead } from '@unhead/vue';
import { api } from '../api.js';
import BandeauErreur from '../components/BandeauErreur.vue';

useHead({
  title: 'Mot de passe oublié — Suivi GMQ',
  meta: [
    { name: 'description', content: 'Recevez par email un lien pour choisir un nouveau mot de passe Suivi GMQ.' },
    { name: 'robots', content: 'noindex' },
  ],
});

const email = ref('');
const erreur = ref(null);
const envoye = ref(false);
const enCours = ref(false);

async function envoyer() {
  erreur.value = null;
  if (!email.value.trim()) {
    erreur.value = 'Merci de renseigner votre adresse email.';
    return;
  }
  enCours.value = true;
  try {
    await api.motDePasseOublie(email.value.trim());
    envoye.value = true;
  } catch (e) {
    erreur.value = e;
  } finally {
    enCours.value = false;
  }
}
</script>

<template>
  <div class="appli">
    <div class="login-wrap">
      <div v-if="envoye" class="card login-card" role="status">
        <h1 class="login-titre">Vérifiez vos emails</h1>
        <p class="aide">
          Si un compte existe pour <strong>{{ email }}</strong>, vous allez recevoir un email avec un lien pour choisir
          un nouveau mot de passe. Le lien est valable 1 heure et ne sert qu'une fois.
        </p>
        <p class="aide">Pensez à regarder dans les courriers indésirables.</p>
        <p class="bascule"><RouterLink to="/connexion">Retour à la connexion</RouterLink></p>
      </div>
      <form v-else class="card login-card" novalidate @submit.prevent="envoyer">
        <h1 class="login-titre">Mot de passe oublié</h1>
        <p class="aide">Indiquez l'adresse email de votre compte : nous vous envoyons un lien pour choisir un nouveau mot de passe.</p>

        <BandeauErreur v-if="erreur" :erreur="erreur" />

        <div class="champ">
          <label for="mdpo-email">Adresse email</label>
          <input id="mdpo-email" v-model="email" type="email" autocomplete="email" placeholder="vous@exemple.fr" />
        </div>

        <button class="pleine-largeur" type="submit" :disabled="enCours">
          {{ enCours ? 'Veuillez patienter…' : 'Recevoir le lien' }}
        </button>

        <p class="bascule"><RouterLink to="/connexion">Retour à la connexion</RouterLink></p>
      </form>
    </div>
  </div>
</template>
