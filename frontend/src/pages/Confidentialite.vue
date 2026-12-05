<script setup>
import { useHead } from '@unhead/vue';

useHead({
  title: 'Politique de confidentialité — Suivi GMQ',
  meta: [
    { name: 'description', content: 'Quelles données Suivi GMQ conserve, pourquoi, combien de temps, et comment exercer vos droits.' },
  ],
});
</script>

<template>
  <section>
    <div class="page contenu">
      <span class="surtitre">Vos données</span>
      <h1>Politique de confidentialité</h1>
      <p class="chapo">
        Ce que l'application conserve, pourquoi, et comment garder la main sur vos informations.
        Dernière mise à jour : 4 octobre 2026.
      </p>

      <h2>En bref</h2>
      <ul>
        <li>Seules les informations nécessaires au suivi de vos broutards sont conservées.</li>
        <li>Vos données ne sont ni vendues, ni partagées, ni utilisées pour de la publicité.</li>
        <li>Elles sont hébergées dans l'Union européenne, en Finlande.</li>
        <li>Vous pouvez demander leur suppression à tout moment.</li>
      </ul>

      <h2>Responsable du traitement</h2>
      <p>
        Baptiste Chaudron, éditeur de Suivi GMQ.<br />
        Contact : <a href="mailto:chaudron964@gmail.com">chaudron964@gmail.com</a>
      </p>

      <h2>Données conservées</h2>
      <h3>Votre compte</h3>
      <ul>
        <li>votre adresse email, qui sert d'identifiant de connexion ;</li>
        <li>votre mot de passe, enregistré sous une forme chiffrée irréversible (il n'est jamais conservé en clair) ;</li>
        <li>le nom de votre exploitation, si vous l'indiquez (facultatif) ;</li>
        <li>la date de création du compte.</li>
      </ul>
      <h3>Vos données d'élevage</h3>
      <p>
        Les informations que vous saisissez : numéros de boucle et dates de début d'engraissement des broutards,
        numéros et noms des mères, pesées (date, poids, type) et rendements carcasse.
      </p>
      <h3>Données techniques</h3>
      <p>
        Comme tout site internet, le serveur enregistre des journaux techniques (adresse IP, date et heure,
        page demandée). Ils servent uniquement à la sécurité et au diagnostic des pannes, et sont conservés
        pour une durée limitée.
      </p>

      <h2>Pourquoi ces données sont utilisées</h2>
      <ul>
        <li>
          <strong>Faire fonctionner l'application</strong> : créer votre compte, vous connecter, enregistrer vos
          animaux et calculer leur croissance. Base légale : l'exécution du service que vous demandez
          (article 6.1.b du RGPD).
        </li>
        <li>
          <strong>Assurer la sécurité du service</strong> : journaux techniques. Base légale : l'intérêt
          légitime de l'éditeur à protéger le service (article 6.1.f du RGPD).
        </li>
      </ul>

      <h2>Qui y a accès</h2>
      <p>
        Chaque compte ne voit que ses propres animaux et pesées. Vos données ne sont transmises à aucun tiers.
        Elles sont stockées sur les serveurs de l'hébergeur, Hetzner Online GmbH, qui agit comme sous-traitant
        et n'y accède pas pour son propre compte. Les serveurs sont situés à Helsinki (Finlande) : aucune donnée
        n'est transférée hors de l'Union européenne.
      </p>

      <h2>Combien de temps</h2>
      <p>
        Vos données sont conservées tant que votre compte existe. Sur simple demande par email, votre compte et
        toutes les données associées (animaux, mères, pesées) sont supprimés définitivement.
      </p>

      <h2>Cookies et stockage dans le navigateur</h2>
      <p>
        Le site de présentation ne dépose aucun cookie et n'utilise aucun outil de mesure d'audience ni aucun
        service tiers.
      </p>
      <p>
        Lorsque vous vous connectez à l'application, un jeton de session est enregistré dans le stockage local
        de votre navigateur, pour que vous n'ayez pas à vous reconnecter à chaque visite. Il est strictement
        nécessaire au fonctionnement du service et ne sert à aucun suivi : il ne nécessite donc pas votre
        consentement. Il est effacé lorsque vous vous déconnectez.
      </p>

      <h2>Sécurité</h2>
      <p>
        Les échanges avec le site sont chiffrés (HTTPS), les mots de passe sont stockés sous forme chiffrée
        irréversible, et chaque compte est cloisonné : personne d'autre que vous ne peut consulter vos animaux.
      </p>

      <h2>Vos droits</h2>
      <p>
        Vous pouvez à tout moment demander l'accès à vos données, leur correction, leur suppression, leur
        export dans un format lisible, ou vous opposer à leur traitement. Écrivez à
        <a href="mailto:chaudron964@gmail.com">chaudron964@gmail.com</a> ; une réponse vous sera apportée dans
        un délai d'un mois.
      </p>
      <p>
        Si vous estimez que vos droits ne sont pas respectés, vous pouvez adresser une réclamation à la CNIL
        (<a href="https://www.cnil.fr" rel="noopener">www.cnil.fr</a>).
      </p>
    </div>
  </section>
</template>
