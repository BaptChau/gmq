<script setup>
// Fiche d'un broutard sorti de l'élevage : en lecture seule, sauf pour ajouter
// le poids de carcasse d'une sortie d'abattoir quand il manque.
import { ref, computed } from 'vue';
import { api } from '../api.js';
import Icone from './Icone.vue';
import { lectureSeule } from '../session.js';
import { niveauCroissance, dateLisible, nombre, joursEntre, MOTIFS_SORTIE } from '../format.js';

const props = defineProps({ broutard: Object });
const emit = defineEmits(['change', 'restaurer', 'supprimer', 'erreur']);

const poidsCarcasse = ref('');

const niveau = computed(() => niveauCroissance(props.broutard ? props.broutard.gmq_g_jour : null));
const motif = computed(() => MOTIFS_SORTIE[props.broutard.sortie_motif]);
const dureeJours = computed(() => joursEntre(props.broutard.debut_engraissement, props.broutard.sortie_date));
const carcasseManquante = computed(() => props.broutard.sortie_motif === 'abattoir' && !props.broutard.a_carcasse);

function poidsVif(p) {
  if (p.type !== 'carcasse') return p.poids;
  return Math.round(p.poids / (props.broutard.rendement_applique / 100));
}

async function ajouterCarcasse() {
  if (!(Number(poidsCarcasse.value) > 0)) {
    emit('erreur', 'Indiquez le poids de carcasse en kilos.');
    return;
  }
  try {
    await api.addPesee(props.broutard.numero, {
      date: props.broutard.sortie_date,
      poids: Number(poidsCarcasse.value),
      type: 'carcasse',
    });
    poidsCarcasse.value = '';
    emit('change');
  } catch (e) {
    emit('erreur', e, "Le poids de carcasse n'a pas été ajouté.");
  }
}
</script>

<template>
  <div v-if="broutard" class="fiche-archivee">
    <div class="card">
      <div class="titre-fiche">
        <h2>Broutard {{ broutard.numero }}</h2>
        <span class="type-tag archive">Archivé</span>
      </div>

      <div class="sortie-encart" :class="'motif-' + broutard.sortie_motif">
        <div class="gmq-chiffre">{{ motif.long }} le {{ dateLisible(broutard.sortie_date) }}</div>
        <div class="gmq-texte">
          Engraissé {{ nombre(dureeJours) }} jours · Mère {{ broutard.mere_numero || 'non renseignée' }}{{ broutard.mere_nom ? ` (${broutard.mere_nom})` : '' }}
        </div>
        <div v-if="broutard.sortie_cause" class="gmq-texte">Cause : {{ broutard.sortie_cause }}</div>
      </div>

      <div class="gmq-encart" :class="niveau.classe">
        <Icone :nom="niveau.icone" class="gmq-icone" />
        <div>
          <template v-if="broutard.gmq_g_jour == null">
            <div class="gmq-chiffre">GMQ final : pas de résultat</div>
            <div class="gmq-texte">Moins de 2 pesées ont été enregistrées.</div>
          </template>
          <template v-else>
            <div class="gmq-chiffre">GMQ final : {{ nombre(broutard.gmq_g_jour) }} g / jour</div>
            <div class="gmq-texte">{{ niveau.long }} sur toute la période d'engraissement.</div>
          </template>
        </div>
      </div>

      <div v-if="broutard.a_carcasse" class="carcasse-encart">
        <Icone nom="drapeau" class="gmq-icone" />
        <div>
          <div class="gmq-chiffre">Carcasse {{ nombre(broutard.poids_carcasse) }} kg</div>
          <div class="gmq-texte">
            Poids vif estimé : <strong>{{ nombre(broutard.poids_vif_estime) }} kg</strong>
            (rendement {{ broutard.rendement_applique }} %).
          </div>
        </div>
      </div>

      <div v-if="carcasseManquante" class="ajout-carcasse">
        <label for="fa-carcasse">Poids de carcasse (kg)</label>
        <span class="exemple">Le ticket d'abattoir est arrivé ? Ajoutez le poids pour compléter le bilan.</span>
        <div class="ajout-carcasse-ligne">
          <input id="fa-carcasse" :disabled="lectureSeule" v-model="poidsCarcasse" type="number" step="0.1" inputmode="decimal" placeholder="Exemple : 320" />
          <button :disabled="lectureSeule" @click="ajouterCarcasse"><Icone nom="plus" /> Ajouter</button>
        </div>
      </div>

      <h3>Les pesées</h3>
      <div v-if="broutard.pesees && broutard.pesees.length" class="table-wrap">
        <table>
          <thead>
            <tr><th>Date</th><th>Type</th><th>Poids</th><th>Poids vif</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in broutard.pesees" :key="p.id">
              <td>{{ dateLisible(p.date) }}</td>
              <td>
                <span v-if="p.type === 'carcasse'" class="type-tag carcasse">Carcasse</span>
                <span v-else class="type-tag vif">Sur pied</span>
              </td>
              <td>{{ p.poids }} kg</td>
              <td>
                {{ poidsVif(p) }} kg
                <span v-if="p.type === 'carcasse'" class="estime">(estimé)</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="empty">
        <Icone nom="balance" class="icone-vide" />
        Aucune pesée pour ce broutard.
      </p>
    </div>

    <div class="card">
      <h2>Archivé par erreur ?</h2>
      <p class="aide">Remettez-le dans les broutards en cours, avec toutes ses pesées.</p>
      <button class="ghost pleine-largeur" :disabled="lectureSeule" @click="emit('restaurer')">
        <Icone nom="restaurer" /> Remettre dans les en cours
      </button>
      <div class="zone-suppression">
        <button class="danger" :disabled="lectureSeule" @click="emit('supprimer', broutard.numero)">
          <Icone nom="corbeille" /> Supprimer définitivement
        </button>
      </div>
    </div>
  </div>

  <div v-else class="card">
    <h2>Fiche d'un broutard sorti</h2>
    <p class="empty">
      <Icone nom="archive" class="icone-vide" />
      Touchez un broutard sorti dans la liste pour revoir sa fiche et ses pesées.
    </p>
  </div>
</template>
