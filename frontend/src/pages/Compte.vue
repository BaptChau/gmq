<script setup>
// Pages /connexion et /inscription : le formulaire de compte dans la mise en page du site.
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useHead } from '@unhead/vue';
import Login from '../components/Login.vue';
import { ROUTE_ESPACE } from '../router/routes.js';

const props = defineProps({ mode: { type: String, default: 'login' } });
const router = useRouter();

const textes = {
  login: {
    title: 'Connexion — Suivi GMQ',
    description: 'Connectez-vous à Suivi GMQ pour retrouver vos broutards, leurs pesées et leur gain moyen quotidien.',
  },
  register: {
    title: 'Créer un compte — Suivi GMQ',
    description: 'Créez votre compte Suivi GMQ en quelques secondes et suivez la croissance de vos broutards.',
  },
};
const texte = computed(() => textes[props.mode] || textes.login);

useHead({
  title: () => texte.value.title,
  meta: [{ name: 'description', content: () => texte.value.description }],
});
</script>

<template>
  <div class="appli">
    <Login :mode="mode" @connecte="router.push(ROUTE_ESPACE)" />
  </div>
</template>
