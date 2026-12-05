<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api, setToken } from '../api.js';
import BandeauErreur from './BandeauErreur.vue';

// 'login' (adresse /connexion) ou 'register' (adresse /inscription)
const props = defineProps({ mode: { type: String, default: 'login' } });
const emit = defineEmits(['connecte']);
const router = useRouter();

const email = ref('');
const mot_de_passe = ref('');
const nom = ref('');
const erreur = ref(null); // texte (saisie incomplète) ou ErreurApi (avec code d'incident)
const enAttente = ref('');
const MESSAGE_ATTENTE = "Votre compte est en cours de validation. Vous recevrez un email dès qu'il sera prêt."; // compte créé ou connu, mais pas encore validé par l'équipe
const enCours = ref(false);

async function valider() {
  erreur.value = null;
  if (!email.value || !mot_de_passe.value) {
    erreur.value = 'Merci de renseigner votre email et votre mot de passe.';
    return;
  }
  enCours.value = true;
  try {
    const data =
      props.mode === 'login'
        ? await api.login({ email: email.value, mot_de_passe: mot_de_passe.value })
        : await api.register({ email: email.value, mot_de_passe: mot_de_passe.value, nom: nom.value });
    if (data.token) {
      setToken(data.token);
      emit('connecte', data.exploitant);
    } else if (data.statut === 'en_attente') {
      enAttente.value = data.message || MESSAGE_ATTENTE;
    }
  } catch (e) {
    if (e.donnees?.statut === 'en_attente') enAttente.value = e.message || MESSAGE_ATTENTE;
    else erreur.value = e;
  } finally {
    enCours.value = false;
  }
}

// Passe de la connexion à l'inscription (et inversement) en changeant d'adresse :
// la page reste la même, l'email déjà saisi est conservé.
function basculer() {
  erreur.value = null;
  router.push(props.mode === 'login' ? '/inscription' : '/connexion');
}
</script>

<template>
  <div class="login-wrap">
    <div v-if="enAttente" class="card login-card" role="status">
      <h1 class="login-titre">Compte en cours de validation</h1>
      <p class="aide">{{ enAttente }}</p>
      <p class="bascule"><RouterLink to="/">Retour à l'accueil</RouterLink></p>
    </div>
    <div v-else class="card login-card">
      <h1 class="login-titre">{{ mode === 'login' ? 'Connexion' : 'Créer un compte' }}</h1>
      <p class="aide">
        {{ mode === 'login'
          ? 'Accédez au suivi de vos broutards.'
          : 'Quelques secondes suffisent. Vous pourrez ajouter vos animaux juste après.' }}
      </p>

      <BandeauErreur v-if="erreur" :erreur="erreur" />

      <div v-if="mode === 'register'" class="champ">
        <label for="lg-nom">Nom de l'exploitation (facultatif)</label>
        <input id="lg-nom" v-model="nom" autocomplete="organization" placeholder="Exemple : GAEC des Prés" @keyup.enter="valider" />
      </div>

      <div class="champ">
        <label for="lg-email">Adresse email</label>
        <input id="lg-email" type="email" v-model="email" autocomplete="email" placeholder="vous@exemple.fr" @keyup.enter="valider" />
      </div>

      <div class="champ">
        <label for="lg-mdp">Mot de passe</label>
        <span v-if="mode === 'register'" class="exemple">Au moins 6 caractères.</span>
        <input
          id="lg-mdp"
          type="password"
          v-model="mot_de_passe"
          :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
          @keyup.enter="valider"
        />
        <RouterLink v-if="mode === 'login'" class="lien-mdp" to="/mot-de-passe-oublie">Mot de passe oublié ?</RouterLink>
      </div>

      <button class="pleine-largeur" :disabled="enCours" @click="valider">
        {{ enCours ? 'Veuillez patienter…' : mode === 'login' ? 'Se connecter' : 'Créer mon compte' }}
      </button>

      <p v-if="mode === 'register'" class="info-donnees">
        Vos données servent uniquement au suivi de vos animaux.
        <RouterLink to="/confidentialite">Politique de confidentialité</RouterLink>
      </p>

      <p class="bascule">
        <template v-if="mode === 'login'">
          Pas encore de compte ?
          <button class="lien" @click="basculer">Créer un compte</button>
        </template>
        <template v-else>
          Déjà un compte ?
          <button class="lien" @click="basculer">Se connecter</button>
        </template>
      </p>
    </div>
  </div>
</template>
