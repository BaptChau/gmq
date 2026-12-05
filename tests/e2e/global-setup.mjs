// Démarre le backend (base seedée temporaire) puis construit et sert le frontend,
// avec /api relayé vers ce backend. Les adresses passent aux tests par l'environnement.
// E2E_BASE_URL permet de viser une application déjà lancée (backend seedé).
import { demarrerBackend } from '../helpers/backend.mjs';
import { construireFrontend, servirFrontend, aNouvelleStructure } from '../helpers/frontend.mjs';

export default async function globalSetup() {
  process.env.E2E_NOUVELLE_STRUCTURE ??= aNouvelleStructure() ? '1' : '0';
  if (process.env.E2E_BASE_URL) return undefined;

  const backend = await demarrerBackend({ portDebut: 3211 });
  let front;
  try {
    const dist = await construireFrontend();
    front = await servirFrontend({ dist, apiUrl: backend.url, portDebut: 5201 });
  } catch (e) {
    await backend.stop();
    throw e;
  }
  process.env.E2E_BASE_URL = front.url;
  process.env.E2E_API_URL = backend.url;
  console.log(`[e2e] frontend ${front.url} → backend ${backend.url} (nouvelle structure : ${process.env.E2E_NOUVELLE_STRUCTURE === '1' ? 'oui' : 'non'})`);

  return async () => {
    await front.stop();
    await backend.stop();
  };
}
