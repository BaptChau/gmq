<script setup>
// Archivage d'un broutard (sortie de l'élevage), en deux modes :
// - 'proposition' : juste après la saisie d'un poids de carcasse, on propose
//   d'archiver en un geste (motif abattoir, date de la pesée de carcasse) ;
// - 'formulaire' : archivage à la main, avec le motif (abattoir, vendu, mort),
//   la date de sortie et un champ facultatif selon le motif.
import { ref, computed, watch } from 'vue';
import Fenetre from './Fenetre.vue';
import Icone from './Icone.vue';
import { MOTIFS_SORTIE, aujourdhui, dateLisible, nombre, derniereCarcasse } from '../format.js';

const props = defineProps({
  ouvert: Boolean,
  mode: { type: String, default: 'formulaire' }, // 'proposition' | 'formulaire'
  broutard: Object, // fiche complète (avec pesées)
  occupe: Boolean, // requête en cours
});
const emit = defineEmits(['fermer', 'archiver']);

const motif = ref('abattoir');
const date = ref(aujourdhui());
const poids = ref('');
const cause = ref('');
const erreur = ref('');

const carcasse = computed(() => derniereCarcasse(props.broutard?.pesees));

// Valeurs de départ à chaque ouverture
watch(
  () => props.ouvert,
  (ouvert) => {
    if (!ouvert) return;
    motif.value = 'abattoir';
    date.value = carcasse.value ? carcasse.value.date : aujourdhui();
    poids.value = '';
    cause.value = '';
    erreur.value = '';
  },
  { immediate: true }
);
watch(motif, () => { poids.value = ''; erreur.value = ''; });

const gmqFinal = computed(() =>
  props.broutard?.gmq_g_jour == null ? '—' : `${nombre(props.broutard.gmq_g_jour)} g / jour`
);

function archiverPropose() {
  emit('archiver', { motif: 'abattoir', date: carcasse.value ? carcasse.value.date : aujourdhui() });
}

function archiverFormulaire() {
  erreur.value = '';
  if (!date.value) {
    erreur.value = 'Indiquez la date de sortie.';
    return;
  }
  if (date.value < props.broutard.debut_engraissement) {
    erreur.value = "La date de sortie ne peut pas être avant le début d'engraissement.";
    return;
  }
  if (poids.value !== '' && !(Number(poids.value) > 0)) {
    erreur.value = 'Le poids doit être un nombre de kilos.';
    return;
  }
  const donnees = { motif: motif.value, date: date.value };
  if (motif.value !== 'mort' && poids.value !== '') donnees.poids = Number(poids.value);
  if (motif.value === 'mort' && cause.value.trim()) donnees.cause = cause.value.trim();
  emit('archiver', donnees);
}
</script>

<template>
  <Fenetre :ouvert="ouvert && !!broutard" titre-id="sortie-titre" @fermer="emit('fermer')">
    <template v-if="broutard && mode === 'proposition'">
      <p class="fenetre-confirmation"><Icone nom="valide" /> Poids de carcasse enregistré.</p>
      <h2 id="sortie-titre">{{ broutard.numero }} est parti à l'abattoir ?</h2>
      <p class="aide">
        Archivez-le pour le sortir des broutards en cours. Sa fiche et ses pesées restent
        consultables dans « Sortis ».
      </p>
      <dl class="resume">
        <div><dt>Sortie</dt><dd>Abattoir · {{ carcasse ? dateLisible(carcasse.date) : '' }}</dd></div>
        <div><dt>GMQ final</dt><dd>{{ gmqFinal }}</dd></div>
        <div v-if="carcasse">
          <dt>Carcasse</dt>
          <dd>{{ nombre(carcasse.poids) }} kg (≈ {{ nombre(broutard.poids_vif_estime) }} kg vif)</dd>
        </div>
      </dl>
      <div class="fenetre-actions">
        <button :disabled="occupe" @click="archiverPropose"><Icone nom="archive" /> Archiver {{ broutard.numero }}</button>
        <button class="ghost" @click="emit('fermer')">Plus tard</button>
      </div>
    </template>

    <template v-else-if="broutard">
      <h2 id="sortie-titre">Sortie de {{ broutard.numero }}</h2>
      <p class="aide">Il quittera les broutards en cours. Rien n'est effacé.</p>

      <fieldset class="choix-motif">
        <legend>Pourquoi sort-il ?</legend>
        <label v-for="(m, cle) in MOTIFS_SORTIE" :key="cle" class="option-motif" :class="{ choisi: motif === cle }">
          <input v-model="motif" type="radio" name="motif-sortie" :value="cle" />
          {{ m.long }}
        </label>
      </fieldset>

      <div class="champ">
        <label for="sortie-date">Date de sortie</label>
        <input id="sortie-date" v-model="date" type="date" :min="broutard.debut_engraissement" />
      </div>

      <template v-if="motif === 'abattoir'">
        <p v-if="carcasse" class="info-carcasse">
          Carcasse déjà saisie : <strong>{{ nombre(carcasse.poids) }} kg</strong>
        </p>
        <div v-else class="champ">
          <label for="sortie-poids">Poids de carcasse (kg) — facultatif</label>
          <span class="exemple">Pas encore le ticket d'abattoir ? Vous pourrez l'ajouter plus tard depuis sa fiche.</span>
          <input id="sortie-poids" v-model="poids" type="number" step="0.1" inputmode="decimal" placeholder="Exemple : 320" />
        </div>
      </template>
      <div v-else-if="motif === 'vendu'" class="champ">
        <label for="sortie-vente">Poids à la vente (kg) — facultatif</label>
        <span class="exemple">Il compte comme dernière pesée pour le GMQ final.</span>
        <input id="sortie-vente" v-model="poids" type="number" step="0.1" inputmode="decimal" placeholder="Exemple : 430" />
      </div>
      <div v-else class="champ">
        <label for="sortie-cause">Cause — facultatif</label>
        <input id="sortie-cause" v-model="cause" type="text" placeholder="Exemple : pneumonie" />
      </div>

      <p v-if="erreur" class="bandeau erreur" role="alert"><Icone nom="alerte" /> {{ erreur }}</p>

      <div class="fenetre-actions">
        <button :disabled="occupe" @click="archiverFormulaire"><Icone nom="archive" /> Archiver {{ broutard.numero }}</button>
        <button class="ghost" @click="emit('fermer')">Annuler</button>
      </div>
    </template>
  </Fenetre>
</template>
