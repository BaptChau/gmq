<script setup>
// Première connexion : QR code (otpauth://…) à scanner, clé en clair par groupes de 4,
// puis premier code à 6 chiffres pour activer la double authentification.
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { encode } from 'uqr';
import { api, setToken } from '../api.js';
import { etat } from '../etat.js';
import Marque from '../components/Marque.vue';
import BandeauErreur from '../../components/BandeauErreur.vue';

const router = useRouter();
const enrolement = etat.enrolement; // présent : garanti par le routeur
const code = ref('');
const erreur = ref(null);
const enCours = ref(false);

const cle = (enrolement?.secret || '').replace(/\s/g, '').match(/.{1,4}/g)?.join(' ') || '';

// QR code dessiné en SVG (un carré par module)
const qr = computed(() => {
  const { size, data } = encode(enrolement?.uri || '', { ecc: 'M', border: 0 });
  let d = '';
  data.forEach((ligne, y) => ligne.forEach((plein, x) => { if (plein) d += `M${x} ${y}h1v1h-1z`; }));
  return { size, d };
});

async function valider() {
  erreur.value = null;
  if (!/^\d{6}$/.test(code.value.replace(/\s/g, ''))) {
    erreur.value = "Saisissez les 6 chiffres affichés par l'application.";
    return;
  }
  enCours.value = true;
  try {
    const r = await api.terminerEnrolement(enrolement.jeton, code.value.replace(/\s/g, ''));
    setToken(r.token);
    etat.admin = r.admin;
    etat.enrolement = null;
    router.push({ name: 'tableau' });
  } catch (e) {
    if (e.statut === 400) {
      const n = e.donnees?.essais_restants;
      const reste = typeof n === 'number' ? ` Il reste ${n} essai${n > 1 ? 's' : ''}.` : '';
      erreur.value = `Code incorrect. Vérifiez l'heure de votre téléphone et réessayez avec le code suivant.${reste}`;
    } else {
      erreur.value = e;
    }
    code.value = '';
  } finally {
    enCours.value = false;
  }
}

function annuler() {
  etat.enrolement = null;
  router.push({ name: 'connexion' });
}
</script>

<template>
  <main class="acces">
    <div class="acces-colonne large">
      <div class="acces-marque"><Marque :taille="34" /></div>

      <form class="acces-carte" style="gap: 18px" novalidate @submit.prevent="valider">
        <div>
          <h1>Protégez votre compte</h1>
          <p class="sous-titre">
            Le back-office donne accès aux données de tous les exploitants : un code à 6 chiffres vous sera demandé à chaque connexion.
          </p>
        </div>

        <p v-if="typeof erreur === 'string'" class="alerte-bloc erreur" role="alert">{{ erreur }}</p>
        <BandeauErreur v-else-if="erreur" :erreur="erreur" titre="L'activation n'a pas abouti." />

        <div class="etape">
          <span class="num" aria-hidden="true">1</span>
          <div>
            <div style="font-weight: 600">Installez une application d'authentification</div>
            <div class="discret" style="font-size: 15px">Google Authenticator, Aegis, 1Password, Authy…</div>
          </div>
        </div>

        <div class="etape">
          <span class="num" aria-hidden="true">2</span>
          <div style="flex: 1; min-width: 0">
            <div style="font-weight: 600">Scannez ce QR code avec l'application</div>
            <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: center; margin-top: 10px">
              <svg
                class="qr"
                :viewBox="`0 0 ${qr.size} ${qr.size}`"
                role="img"
                aria-label="QR code à scanner avec l'application d'authentification"
                shape-rendering="crispEdges"
              >
                <path fill="#1c1f1a" :d="qr.d" />
              </svg>
              <div style="flex: 1 1 180px; min-width: 0; font-size: 15px">
                <div class="discret">Impossible de scanner ? Saisissez cette clé :</div>
                <div class="cle">{{ cle }}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="etape">
          <span class="num" aria-hidden="true">3</span>
          <div style="flex: 1; min-width: 0">
            <label class="lab" for="e-code" style="font-size: 16px; margin-bottom: 6px">Saisissez le code affiché par l'application</label>
            <input
              id="e-code"
              v-model="code"
              class="champ-grand code"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              placeholder="123456"
            />
          </div>
        </div>

        <button type="submit" class="b1 b-plein" :disabled="enCours">{{ enCours ? 'Vérification…' : 'Activer et se connecter' }}</button>
        <button type="button" class="b-lien" style="align-self: center; text-decoration: none" @click="annuler">Annuler</button>
      </form>

      <p class="acces-pied">Téléphone perdu ? Générez un nouveau code d'activation sur le serveur avec la commande admin-cli.</p>
    </div>
  </main>
</template>
