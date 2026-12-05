<script setup>
// Conditions générales de vente : plan à rédiger avant l'activation des abonnements. Page non indexée.
import { useHead } from '@unhead/vue';

useHead({
  title: 'Conditions de vente — Suivi GMQ',
  meta: [
    { name: 'description', content: 'Conditions générales de vente des abonnements Suivi GMQ.' },
    { name: 'robots', content: 'noindex' },
  ],
});

const SECTIONS = [
  'Objet',
  'Formules et prix',
  'Souscription et paiement',
  'Essai gratuit',
  'Durée, renouvellement et résiliation',
  'Droit de rétractation',
  "Accès à vos données en fin d'abonnement",
  'Responsabilité',
  'Réclamations, médiation et droit applicable',
];
</script>

<template>
  <section>
    <div class="page contenu">
      <span class="surtitre">Informations légales</span>
      <h1>Conditions de vente</h1>
      <p class="chapo">Conditions générales de vente des abonnements à Suivi GMQ.</p>

      <template v-for="titre in SECTIONS" :key="titre">
        <h2>{{ titre }}</h2>
        <p class="a-completer">À compléter avant l'activation des abonnements.</p>
      </template>
    </div>
  </section>
</template>
