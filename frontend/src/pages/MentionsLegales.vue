<script setup>
import { useHead } from '@unhead/vue';

useHead({
  title: 'Mentions légales — Suivi GMQ',
  meta: [
    { name: 'description', content: 'Mentions légales du site Suivi GMQ : éditeur, hébergeur, responsabilité.' },
  ],
});
</script>

<template>
  <section>
    <div class="page contenu">
      <span class="surtitre">Informations légales</span>
      <h1>Mentions légales</h1>
      <p class="chapo">Dernière mise à jour : 4 octobre 2026.</p>

      <h2>Éditeur du site</h2>
      <p>
        Le site Suivi GMQ et l'application associée sont édités par <strong>Baptiste Chaudron</strong>,
        personne physique agissant à titre non professionnel.
      </p>
      <p>
        Conformément à l'article 6, III, 2 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans
        l'économie numérique (LCEN), l'éditeur a communiqué ses éléments d'identification à l'hébergeur.
      </p>
      <ul>
        <li>Directeur de la publication : Baptiste Chaudron</li>
        <li>Contact : <a href="mailto:chaudron964@gmail.com">chaudron964@gmail.com</a></li>
      </ul>

      <h2>Hébergeur</h2>
      <p>
        <strong>Hetzner Online GmbH</strong><br />
        Industriestr. 25, 91710 Gunzenhausen, Allemagne<br />
        Téléphone : +49 9831 505-0<br />
        Site : <a href="https://www.hetzner.com" rel="noopener">www.hetzner.com</a>
      </p>
      <p>Les serveurs sont situés à Helsinki, en Finlande (Union européenne).</p>

      <h2>Données personnelles</h2>
      <p>
        Le traitement des données personnelles des utilisateurs de l'application est décrit dans la
        <RouterLink to="/confidentialite">politique de confidentialité</RouterLink>.
      </p>
      <p>Le site de présentation ne dépose aucun cookie et n'utilise aucun outil de mesure d'audience.</p>

      <h2>Propriété intellectuelle</h2>
      <p>
        Les textes, le logo et la présentation du site sont protégés par le droit d'auteur. Toute reproduction,
        totale ou partielle, sans l'autorisation de l'éditeur est interdite.
      </p>

      <h2>Responsabilité</h2>
      <p>
        Les calculs de gain moyen quotidien et les repères de croissance (faible, correcte, bonne) sont fournis
        à titre indicatif, à partir des pesées saisies par l'utilisateur. Ils ne remplacent pas l'avis d'un
        conseiller en élevage ou d'un vétérinaire. L'éditeur ne saurait être tenu responsable des décisions
        prises sur leur base, ni d'erreurs résultant de données mal saisies.
      </p>
      <p>
        L'éditeur s'efforce d'assurer la disponibilité du service, sans pouvoir la garantir. Des interruptions
        peuvent survenir, notamment pour maintenance.
      </p>

      <h2>Droit applicable</h2>
      <p>Les présentes mentions sont soumises au droit français.</p>
    </div>
  </section>
</template>
