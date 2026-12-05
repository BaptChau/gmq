<script setup>
import { useHead } from '@unhead/vue';

useHead({
  title: 'Suivi GMQ — La croissance de vos broutards, simplement',
  meta: [
    { name: 'description', content: 'Notez les pesées de vos broutards : Suivi GMQ calcule le gain moyen quotidien de chaque animal, poids de carcasse compris. Sur téléphone, tablette ou ordinateur, sans rien installer.' },
    { property: 'og:title', content: 'Suivi GMQ — La croissance de vos broutards, simplement' },
    { property: 'og:description', content: "Notez les pesées, l'application calcule le gain moyen quotidien de chaque broutard." },
    { property: 'og:type', content: 'website' },
  ],
});
</script>

<template>
  <section class="heros">
    <div class="page">
      <div>
        <h1>La croissance de vos broutards, sans calcul.</h1>
        <p class="chapo">
          Notez simplement les pesées de vos animaux. L'application calcule pour vous le gain moyen
          quotidien de chacun et vous dit, en clair, s'il grossit bien.
        </p>
        <div class="actions">
          <RouterLink class="btn" to="/inscription">Créer mon compte</RouterLink>
          <RouterLink class="btn ghost" to="/fonctionnement">Voir comment ça marche</RouterLink>
        </div>
        <ul class="rassurance">
          <li><svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>Rien à installer</li>
          <li><svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>Téléphone, tablette ou ordinateur</li>
        </ul>
      </div>

      <div class="apercu" role="img" aria-label="Aperçu de l'application : le broutard FR3001 prend 1 393 grammes par jour, bonne croissance.">
        <div class="apercu-tete">
          <div>
            <strong>Broutard FR3001</strong>
            <div class="meta">Mère : FR2201 · depuis le 1er mars</div>
          </div>
          <span class="pastille good">
            <svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>
            Bonne
          </span>
        </div>
        <div class="apercu-resultat">
          <div class="chiffre">1 393 g / jour</div>
          <p>Le veau prend en moyenne 1,4 kg par jour.</p>
        </div>
        <svg class="courbe" viewBox="0 0 300 90" preserveAspectRatio="none" aria-hidden="true">
          <path d="M10 73 L152 47 L290 17" fill="none" stroke="#2f5d3a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
          <circle cx="10" cy="73" r="4" fill="#2f5d3a"/><circle cx="152" cy="47" r="4" fill="#2f5d3a"/><circle cx="290" cy="17" r="4" fill="#2f5d3a"/>
        </svg>
        <table>
          <tbody>
            <tr><td>1er mars</td><td>280 kg</td></tr>
            <tr><td>1er avril</td><td>320 kg</td></tr>
            <tr><td>1er mai</td><td>365 kg</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <section id="etapes">
    <div class="page">
      <span class="surtitre">En trois étapes</span>
      <h2 class="titre-section">Aussi simple qu'un carnet, en plus rapide.</h2>
      <p class="chapo">Pas besoin d'être à l'aise avec l'informatique : chaque écran vous dit quoi faire.</p>
      <ol class="etapes">
        <li>
          <h3>Ajoutez vos animaux</h3>
          <p>Saisissez le numéro de boucle et la date de début d'engraissement. La mère est facultative.</p>
        </li>
        <li>
          <h3>Notez les pesées</h3>
          <p>À chaque passage sur la bascule, entrez la date et le poids. C'est tout.</p>
        </li>
        <li>
          <h3>Lisez le résultat</h3>
          <p>Dès deux pesées, la croissance s'affiche en grammes par jour, avec une couleur facile à lire.</p>
        </li>
      </ol>
    </div>
  </section>

  <section id="atouts">
    <div class="page">
      <span class="surtitre">Ce que fait l'application</span>
      <h2 class="titre-section">L'essentiel, sans superflu.</h2>
      <p class="chapo">Un outil pensé pour un usage simple, sur le terrain comme au bureau.</p>
      <div class="atouts">
        <div class="atout">
          <div class="pictogramme"><svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg></div>
          <h3>GMQ calculé automatiquement</h3>
          <p>Le gain moyen quotidien de chaque broutard est recalculé à chaque nouvelle pesée.</p>
        </div>
        <div class="atout">
          <div class="pictogramme"><svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"/><path d="M12 8v5"/><path d="M12 16h.01"/></svg></div>
          <h3>Un repère en un coup d'œil</h3>
          <p>Croissance faible, correcte ou bonne : une couleur et un mot simple pour chaque animal.</p>
        </div>
        <div class="atout">
          <div class="pictogramme"><svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/></svg></div>
          <h3>Poids de carcasse pris en compte</h3>
          <p>À la sortie d'abattoir, le poids de carcasse est converti en poids vif estimé selon le rendement choisi.</p>
        </div>
        <div class="atout">
          <div class="pictogramme"><svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6h12"/><path d="M9 12h12"/><path d="M9 18h12"/><path d="M4 6h.01"/><path d="M4 12h.01"/><path d="M4 18h.01"/></svg></div>
          <h3>Les mères reliées</h3>
          <p>Enregistrez les mères et rattachez-leur chaque broutard pour garder la filiation sous la main.</p>
        </div>
        <div class="atout">
          <div class="pictogramme"><svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg></div>
          <h3>Partout, sans installation</h3>
          <p>L'application fonctionne dans le navigateur de votre téléphone, de votre tablette ou de votre ordinateur.</p>
        </div>
        <div class="atout">
          <div class="pictogramme"><svg class="icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></div>
          <h3>Vos données restent les vôtres</h3>
          <p>Chaque exploitation a son propre compte : vos animaux et vos pesées ne sont visibles que par vous.</p>
        </div>
      </div>
    </div>
  </section>

  <section id="questions">
    <div class="page">
      <span class="surtitre">Questions fréquentes</span>
      <h2 class="titre-section">Vous vous demandez peut-être…</h2>
      <div class="faq">
        <details>
          <summary>Faut-il installer un logiciel ?</summary>
          <p>Non. L'application s'ouvre dans le navigateur internet, comme un site. Il suffit de créer un compte avec une adresse email et un mot de passe.</p>
        </details>
        <details>
          <summary>Est-ce que ça marche sur mon téléphone ?</summary>
          <p>Oui. Les écrans s'adaptent au téléphone, avec de grands boutons faciles à toucher.</p>
        </details>
        <details>
          <summary>Combien de pesées faut-il pour avoir un résultat ?</summary>
          <p>Deux pesées suffisent, à des dates différentes. Plus vous en notez, plus vous suivez l'évolution de près.</p>
        </details>
        <details>
          <summary>Qu'est-ce que le rendement carcasse ?</summary>
          <p>C'est la part du poids vif que représente la carcasse, par exemple 58 %. Il sert à estimer le poids vif d'un animal quand vous n'avez que son poids de carcasse. Si vous ne le connaissez pas, laissez la valeur par défaut.</p>
        </details>
        <details>
          <summary>Qui peut voir mes animaux ?</summary>
          <p>Vous seul. Chaque compte ne voit que ses propres animaux, mères et pesées.</p>
        </details>
      </div>
    </div>
  </section>

  <section class="appel">
    <div class="page">
      <div class="bloc">
        <h2>Prêt à suivre vos broutards ?</h2>
        <p>Créez votre compte et enregistrez votre premier animal en quelques minutes.</p>
        <RouterLink class="btn" to="/inscription">Créer mon compte</RouterLink>
      </div>
    </div>
  </section>
</template>
