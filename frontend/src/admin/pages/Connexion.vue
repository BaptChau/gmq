<script setup>
// Connexion : identifiant + code à 6 chiffres de l'application d'authentification.
// « Première connexion ? » : identifiant + code d'activation (donné par la commande admin) ;
// le serveur répond alors { enrolement } et on passe à l'écran du QR code.
import { ref, computed, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { api, setToken } from '../api.js';
import { etat } from '../etat.js';
import Marque from '../components/Marque.vue';
import BandeauErreur from '../../components/BandeauErreur.vue';

const router = useRouter();
const premiere = ref(false);
const identifiant = ref('');
const code = ref('');
const activation = ref('');
const erreur = ref(null); // texte (identifiants refusés) ou ErreurApi (autre panne, avec code d'incident)
const enCours = ref(false);
const champCode = ref(null);

const textes = computed(() =>
  premiere.value
    ? {
        titre: 'Première connexion',
        aide: "Saisissez le code d'activation reçu à la création de votre compte.",
        bouton: 'Continuer',
        bascule: "J'ai déjà configuré mon application",
      }
    : {
        titre: 'Connexion',
        aide: "Identifiant et code de votre application d'authentification.",
        bouton: 'Se connecter',
        bascule: 'Première connexion ?',
      }
);

function basculer() {
  premiere.value = !premiere.value;
  erreur.value = null;
}

// Code d'activation : majuscules, tirets ajoutés tous les 4 caractères
function formaterActivation() {
  const brut = activation.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  activation.value = brut.match(/.{1,4}/g)?.join('-') || '';
}

async function valider() {
  erreur.value = null;
  const secret = premiere.value ? activation.value.trim() : code.value.replace(/\s/g, '');
  if (!identifiant.value.trim() || !secret) {
    erreur.value = premiere.value
      ? "Merci de saisir votre identifiant et votre code d'activation."
      : 'Merci de saisir votre identifiant et le code à 6 chiffres.';
    return;
  }
  enCours.value = true;
  try {
    const r = await api.login(identifiant.value.trim(), secret);
    if (r.enrolement) {
      etat.enrolement = r.enrolement;
      router.push({ name: 'enrolement' });
    } else {
      setToken(r.token);
      etat.admin = r.admin;
      router.push({ name: 'tableau' });
    }
  } catch (e) {
    if (e.statut === 401) {
      const n = e.donnees?.essais_restants;
      erreur.value = `Identifiant ou code incorrect.${
        typeof n === 'number' ? ` Il reste ${n} essai${n > 1 ? 's' : ''} avant un blocage de 15 minutes.` : ''
      }`;
    } else {
      erreur.value = e;
    }
    code.value = '';
    await nextTick();
    champCode.value?.focus();
  } finally {
    enCours.value = false;
  }
}
</script>

<template>
  <main class="acces">
    <div class="acces-colonne">
      <div class="acces-marque"><Marque :taille="34" /></div>

      <form class="acces-carte" novalidate @submit.prevent="valider">
        <div>
          <h1>{{ textes.titre }}</h1>
          <p class="sous-titre">{{ textes.aide }}</p>
        </div>

        <p v-if="typeof erreur === 'string'" class="alerte-bloc erreur" role="alert">{{ erreur }}</p>
        <BandeauErreur v-else-if="erreur" :erreur="erreur" titre="La connexion n'a pas abouti." />

        <div>
          <label class="lab" for="c-id">Identifiant</label>
          <input id="c-id" v-model="identifiant" class="champ-grand" autocomplete="username" autocapitalize="none" spellcheck="false" />
        </div>

        <div v-if="!premiere">
          <label class="lab" for="c-code">Code de l'application d'authentification</label>
          <input
            id="c-code"
            ref="champCode"
            v-model="code"
            class="champ-grand code"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            pattern="[0-9]*"
            placeholder="123456"
            aria-describedby="c-code-aide"
          />
          <p id="c-code-aide" class="aide-champ">6 chiffres, renouvelés toutes les 30 secondes.</p>
        </div>
        <div v-else>
          <label class="lab" for="c-act">Code d'activation</label>
          <input
            id="c-act"
            ref="champCode"
            v-model="activation"
            class="champ-grand activation"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            placeholder="ABCD-EFGH-JKMN-PQRS"
            aria-describedby="c-act-aide"
            @input="formaterActivation"
          />
          <p id="c-act-aide" class="aide-champ">Donné à la création de votre compte admin. Valable 24 heures.</p>
        </div>

        <button type="submit" class="b1 b-plein" :disabled="enCours">{{ enCours ? 'Vérification…' : textes.bouton }}</button>
        <button type="button" class="b-lien" style="align-self: center" @click="basculer">{{ textes.bascule }}</button>
      </form>

      <p class="acces-pied">Accès réservé à l'équipe GMQ. Chaque connexion est inscrite au journal d'audit.</p>
    </div>
  </main>
</template>
