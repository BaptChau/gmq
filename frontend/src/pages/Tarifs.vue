<script setup>
// Page Tarifs. Pré-rendue en simple coquille (« Chargement des tarifs… ») : les formules, les prix et la
// durée d'essai sont lus après l'hydratation (GET /api/public/tarifs), comme la session dans l'en-tête.
// Abonnements non publiés (visible: false) : on annonce que l'app est gratuite et la page n'est pas indexée.
import { computed, onMounted } from 'vue';
import { useHead } from '@unhead/vue';
import { tarifs, erreurTarifs, chargerTarifs } from '../tarifs.js';
import config from './tarifs.config.js';

const ORDRE = ['gratuit', 'standard', 'pro'];

onMounted(() => chargerTarifs());

const charge = computed(() => tarifs.value !== null);
const visible = computed(() => tarifs.value?.visible === true);
const essai = computed(() => Number(tarifs.value?.essai_jours) || 0);

useHead({
  title: 'Tarifs — Suivi GMQ',
  meta: computed(() => [
    { name: 'description', content: 'Les formules de Suivi GMQ : prix, limites et essai gratuit.' },
    // Tant que les tarifs ne sont pas publiés, la page ne doit pas être indexée
    ...(charge.value && !visible.value ? [{ name: 'robots', content: 'noindex' }] : []),
  ]),
});

/* ---------- Formatage ---------- */
const nf0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Montant en euros, avec deux décimales seulement s'il y a des centimes
const euros = (centimes) => `${(centimes % 100 === 0 ? nf0 : nf2).format(centimes / 100)} €`;

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function dateLongue(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return '';
  const jour = Number(m[3]);
  return `${jour === 1 ? '1er' : jour} ${MOIS[Number(m[2]) - 1]} ${m[1]}`;
}

const ligneLimite = (limite) =>
  Number.isInteger(limite) ? `Jusqu'à ${nf0.format(limite)} broutard${limite > 1 ? 's' : ''} en cours` : 'Broutards et pesées sans limite';

const formules = computed(() => {
  const liste = [...(tarifs.value?.formules || [])];
  const rang = (code) => (ORDRE.includes(code) ? ORDRE.indexOf(code) : ORDRE.length);
  liste.sort((a, b) => rang(a.code) - rang(b.code));
  return liste.map((f) => {
    const textes = config.formules[f.code] || {};
    const gratuit = f.code === 'gratuit';
    const prix = f.prix_annuel_centimes;
    return {
      code: f.code,
      libelle: f.libelle,
      conseille: f.code === 'standard',
      description: textes.description || '',
      puces: (textes.puces || ['limite']).map((p) => (p === 'limite' ? ligneLimite(f.limite) : p)).filter(Boolean),
      prix: gratuit ? { montant: euros(0), sous: 'pour toujours' }
        : prix == null ? null
        : { montant: euros(prix), unite: ' / an HT', sous: `soit ${euros(Math.round(prix / 12))} par mois` },
      action: gratuit ? 'Créer un compte gratuit' : essai.value > 0 ? "Commencer l'essai gratuit" : 'Créer un compte',
    };
  });
});
const aGratuit = computed(() => formules.value.some((f) => f.code === 'gratuit'));

const questions = computed(() => {
  const t = tarifs.value || {};
  const liste = [];
  if (essai.value > 0) {
    liste.push({
      q: "Que se passe-t-il à la fin de l'essai ?",
      r: `Vous gardez l'accès à tous vos broutards et à leurs pesées. Pour continuer à en saisir, choisissez une formule${
        aGratuit.value ? ', ou restez en Gratuit dans sa limite' : ''}.`,
    });
  }
  liste.push({ q: 'Puis-je changer de formule ?', r: 'Oui, à tout moment. Le changement prend effet tout de suite.' });
  if (config.faqPaiement?.trim()) liste.push({ q: 'Comment se fait le paiement ?', r: config.faqPaiement.trim() });
  if (t.etat === 'programme' && t.date_activation) {
    liste.push({
      q: "J'utilise déjà l'application gratuitement. Qu'est-ce qui change ?",
      r: `Rien avant le ${dateLongue(t.date_activation)}. ${
        essai.value > 0
          ? `Vous profitez ensuite de ${essai.value} jours d'essai offerts, et nous vous prévenons par email avant la fin.`
          : 'Vous choisirez ensuite la formule qui vous convient pour continuer à saisir.'}`,
    });
  }
  return liste;
});
</script>

<template>
  <!-- Coquille pré-rendue, puis erreur de chargement -->
  <section v-if="!charge" class="tarifs-heros">
    <div class="page">
      <span class="surtitre">Tarifs</span>
      <h1>Tarifs</h1>
      <template v-if="erreurTarifs">
        <p class="chapo" role="alert">Les tarifs n'ont pas pu être chargés. Vérifiez votre connexion internet et réessayez.</p>
        <button type="button" class="ghost" @click="chargerTarifs()">Réessayer</button>
      </template>
      <p v-else class="chapo" role="status">Chargement des tarifs…</p>
    </div>
  </section>

  <!-- Abonnements pas encore publiés : l'application est gratuite -->
  <section v-else-if="!visible" class="tarifs-heros">
    <div class="page">
      <span class="surtitre">Tarifs</span>
      <h1>Gratuit pour le moment.</h1>
      <p class="chapo">Les tarifs ne sont pas encore publiés : l'application est gratuite pour le moment.</p>
      <div class="actions">
        <RouterLink class="btn" to="/inscription">Créer un compte</RouterLink>
        <RouterLink class="btn ghost" to="/fonctionnement">Comment ça marche</RouterLink>
      </div>
    </div>
  </section>

  <template v-else>
    <section class="tarifs-heros">
      <div class="page">
        <span class="surtitre">Tarifs</span>
        <h1>Un prix simple, sans engagement.</h1>
        <p class="chapo">
          <template v-if="essai > 0">Essayez toutes les fonctions gratuitement pendant {{ essai }} jours. Ensuite, choisissez</template>
          <template v-else>Choisissez</template>
          la formule qui correspond à votre élevage.
        </p>
      </div>
    </section>

    <section aria-label="Formules" class="tarifs-formules">
      <div class="page">
        <div class="tarifs-grille">
          <article v-for="f in formules" :key="f.code" class="tarif" :class="{ conseille: f.conseille }">
            <div>
              <div class="tarif-tete">
                <h2>{{ f.libelle }}</h2>
                <span v-if="f.conseille" class="tarif-badge">Conseillé</span>
              </div>
              <p v-if="f.description" class="tarif-description">{{ f.description }}</p>
            </div>
            <div v-if="f.prix" class="tarif-prix">
              <span class="montant">{{ f.prix.montant }}</span><span v-if="f.prix.unite" class="unite">{{ f.prix.unite }}</span>
              <div class="sous">{{ f.prix.sous }}</div>
            </div>
            <div v-else class="tarif-prix"><span class="attente">Prix bientôt disponible</span></div>
            <ul class="tarif-puces">
              <li v-for="p in f.puces" :key="p">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
                {{ p }}
              </li>
            </ul>
            <RouterLink class="btn" :class="{ ghost: !f.conseille }" to="/inscription">
              {{ f.action }}<span class="sr-only"> : formule {{ f.libelle }}</span>
            </RouterLink>
          </article>
        </div>
        <p v-if="config.notePrix" class="tarifs-note">{{ config.notePrix }}</p>
      </div>
    </section>

    <section>
      <div class="page">
        <span class="surtitre">Inclus dans toutes les formules</span>
        <h2 class="titre-section">L'essentiel, quelle que soit la formule.</h2>
        <div class="atouts tarifs-inclus">
          <div class="atout">
            <h3>Sur tous vos appareils</h3>
            <p>Téléphone à la bascule, ordinateur au bureau : rien à installer.</p>
          </div>
          <div class="atout">
            <h3>Vos données vous appartiennent</h3>
            <p>Elles restent consultables, même si vous arrêtez votre abonnement.</p>
          </div>
          <div class="atout">
            <h3>Une aide quand il faut</h3>
            <p>Une question ? Écrivez-nous, une personne vous répond.</p>
          </div>
        </div>
      </div>
    </section>

    <section>
      <div class="page faq">
        <h2 class="titre-section">Questions fréquentes</h2>
        <details v-for="(item, i) in questions" :key="item.q" :open="i === 0">
          <summary>{{ item.q }}</summary>
          <p>{{ item.r }}</p>
        </details>
      </div>
    </section>

    <section class="appel">
      <div class="page">
        <div class="bloc">
          <h2>{{ essai > 0 ? `Essayez pendant ${essai} jours, gratuitement.` : 'Prêt à suivre vos broutards ?' }}</h2>
          <p>Créez votre compte en une minute. Vous choisirez une formule plus tard.</p>
          <RouterLink class="btn" to="/inscription">Créer mon compte</RouterLink>
        </div>
      </div>
    </section>
  </template>
</template>
