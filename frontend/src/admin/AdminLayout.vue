<script setup>
// En-tête + menu à gauche (au-dessus sur téléphone) + page courante.
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { api, setToken } from './api.js';
import { etat, rafraichirCompteurs } from './etat.js';
import Marque from './components/Marque.vue';
import Icone from '../components/Icone.vue';

const router = useRouter();

const liens = [
  { to: { name: 'tableau' }, label: 'Tableau de bord', exact: true },
  { to: { name: 'exploitants' }, label: 'Exploitants', pastille: 'aValider', classe: 't-alerte', titre: 'inscriptions à valider' },
  { to: { name: 'logs' }, label: 'Logs', pastille: 'erreurs', classe: 't-erreur', titre: 'erreurs serveur en 24 heures' },
  { to: { name: 'journal' }, label: "Journal d'audit" },
  { to: { name: 'abonnements' }, label: 'Abonnements' },
];

function deconnecter() {
  setToken(null);
  etat.admin = null;
  router.push({ name: 'connexion' });
}

onMounted(async () => {
  rafraichirCompteurs();
  if (!etat.admin) {
    try {
      etat.admin = await api.me();
    } catch { /* 401 : api.js renvoie déjà vers la connexion */ }
  }
});
</script>

<template>
  <header class="bo-entete">
    <RouterLink class="bo-marque" :to="{ name: 'tableau' }" aria-label="Back-office GMQ, tableau de bord">
      <Marque />
    </RouterLink>
    <div class="bo-compte">
      <span v-if="etat.admin" class="qui">
        <Icone nom="cadenas" />{{ etat.admin.nom || etat.admin.identifiant }} · double authentification
      </span>
      <button type="button" class="b2" @click="deconnecter">Se déconnecter</button>
    </div>
  </header>

  <div class="bo-corps">
    <nav class="bo-nav" aria-label="Back-office">
      <RouterLink
        v-for="l in liens"
        :key="l.label"
        :to="l.to"
        :active-class="l.exact ? '' : 'actif'"
        :exact-active-class="'actif'"
      >
        {{ l.label }}
        <span v-if="l.pastille && etat.compteurs[l.pastille]" class="pilule" :class="l.classe">
          {{ etat.compteurs[l.pastille] }}<span class="sr-only"> {{ l.titre }}</span>
        </span>
      </RouterLink>
    </nav>

    <RouterView />
  </div>
</template>
