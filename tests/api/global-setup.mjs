// Démarre un backend neuf (base seedée temporaire) pour toute la suite API.
// API_URL permet de viser un backend déjà lancé (il doit être seedé).
import { demarrerBackend } from '../helpers/backend.mjs';

export default async function setup({ provide }) {
  if (process.env.API_URL) {
    provide('apiUrl', process.env.API_URL.replace(/\/$/, ''));
    return;
  }
  const backend = await demarrerBackend({ portDebut: 3201 });
  provide('apiUrl', backend.url);
  return async () => {
    await backend.stop();
  };
}
