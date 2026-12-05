<script setup>
import { useHead } from '@unhead/vue';

useHead({
  title: 'Comment ça marche — Suivi GMQ',
  meta: [
    { name: 'description', content: 'Le guide pas à pas de Suivi GMQ : créer son compte, ajouter ses broutards, noter les pesées et lire la croissance.' },
  ],
});
</script>

<template>
  <section>
    <div class="page contenu">
      <span class="surtitre">Guide pas à pas</span>
      <h1>Comment ça marche</h1>
      <p class="chapo">
        Tout ce qu'il faut savoir pour suivre vos broutards, étape par étape.
        Comptez cinq minutes pour la première fois, puis quelques secondes par pesée.
      </p>

      <div class="guide-etape">
        <span class="numero" aria-hidden="true">1</span>
        <div>
          <h2>Créez votre compte</h2>
          <p>
            Touchez le bouton <strong>« Créer un compte »</strong> en haut de cette page. Indiquez votre adresse
            email et choisissez un mot de passe d'au moins 6 caractères. Le nom de l'exploitation est facultatif.
          </p>
          <p class="astuce">
            <svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="M12 8v5"/><path d="M12 16h.01"/></svg>
            <span>Notez votre mot de passe dans un endroit sûr : il vous sera demandé à chaque connexion.</span>
          </p>
        </div>
      </div>

      <div class="guide-etape">
        <span class="numero" aria-hidden="true">2</span>
        <div>
          <h2>Ajoutez un broutard</h2>
          <p>Une fois connecté, remplissez le cadre <strong>« Ajouter un broutard »</strong> :</p>
          <ul>
            <li><strong>Numéro de boucle</strong> : le numéro inscrit sur la boucle de l'oreille.</li>
            <li><strong>Mère</strong> : facultatif, à choisir dans la liste si vous l'avez enregistrée.</li>
            <li><strong>Date de début d'engraissement</strong> : le jour où l'engraissement a commencé.</li>
            <li><strong>Rendement carcasse</strong> : laissez « par défaut » si vous ne savez pas.</li>
          </ul>
          <p>Touchez <strong>« Ajouter ce broutard »</strong>. Il apparaît aussitôt dans la liste des broutards.</p>
        </div>
      </div>

      <div class="guide-etape">
        <span class="numero" aria-hidden="true">3</span>
        <div>
          <h2>Enregistrez les mères <span class="facultatif">(facultatif)</span></h2>
          <p>
            En bas de la page, le cadre <strong>« Les mères »</strong> permet d'enregistrer une mère par son numéro,
            et si vous le souhaitez par son nom. Faites-le avant d'ajouter ses broutards pour pouvoir les relier.
          </p>
        </div>
      </div>

      <div class="guide-etape">
        <span class="numero" aria-hidden="true">4</span>
        <div>
          <h2>Notez une pesée</h2>
          <p>
            Dans la liste, touchez le broutard pesé. Sa fiche s'ouvre. Dans <strong>« Ajouter une pesée »</strong>,
            gardez le type <strong>« Poids sur pied »</strong>, vérifiez la date, saisissez le poids en kilos,
            puis touchez <strong>« Enregistrer la pesée »</strong>.
          </p>
          <p class="astuce">
            <svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="M12 8v5"/><path d="M12 16h.01"/></svg>
            <span>La date du jour est remplie automatiquement. Changez-la seulement si la pesée date d'un autre jour.</span>
          </p>
        </div>
      </div>

      <div class="guide-etape">
        <span class="numero" aria-hidden="true">5</span>
        <div>
          <h2>Lisez la croissance</h2>
          <p>
            Dès la deuxième pesée, la fiche affiche combien le broutard prend par jour, en grammes.
            Une couleur vous donne un repère immédiat, aussi visible dans la liste :
          </p>
          <ul class="reperes">
            <li><span class="pastille good">Bonne</span> au-delà de 1 100 g par jour</li>
            <li><span class="pastille mid">Correcte</span> de 800 à 1 100 g par jour</li>
            <li><span class="pastille low">Faible</span> en dessous de 800 g par jour</li>
          </ul>
          <p><RouterLink to="/gmq">Comprendre le calcul du GMQ</RouterLink></p>
        </div>
      </div>

      <div class="guide-etape">
        <span class="numero" aria-hidden="true">6</span>
        <div>
          <h2>À la sortie d'abattoir</h2>
          <p>
            Ajoutez une pesée en choisissant le type <strong>« Poids de carcasse »</strong> et saisissez le poids
            indiqué par l'abattoir. L'application le convertit en poids vif estimé grâce au rendement carcasse,
            pour que le calcul de croissance reste juste.
          </p>
        </div>
      </div>

      <div class="guide-etape">
        <span class="numero" aria-hidden="true">7</span>
        <div>
          <h2>Corriger une erreur</h2>
          <p>
            Une pesée mal saisie ? Touchez <strong>« Supprimer »</strong> sur sa ligne, confirmez, puis
            saisissez-la de nouveau. Le résultat se met à jour tout seul.
          </p>
        </div>
      </div>
    </div>
  </section>

  <section class="appel">
    <div class="page">
      <div class="bloc">
        <h2>À vous de jouer</h2>
        <p>Créez votre compte et notez votre première pesée dès aujourd'hui.</p>
        <RouterLink class="btn" to="/inscription">Créer mon compte</RouterLink>
      </div>
    </div>
  </section>
</template>
