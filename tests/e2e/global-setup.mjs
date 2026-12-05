// Démarre deux couples backend + frontend (même build) :
// - historique : VALIDATION_INSCRIPTIONS=false (parcours exploitant existants) ;
// - back-office : VALIDATION_INSCRIPTIONS=true (validation des comptes, admin, abonnements).
// Les adresses passent aux tests par l'environnement.
// E2E_BASE_URL permet de viser une application déjà lancée (backend seedé) : les tests back-office
// ont alors besoin de E2E_BO_BASE_URL et E2E_BO_BACKEND.
import { demarrerBackend } from '../helpers/backend.mjs';
import { construireFrontend, servirFrontend, aNouvelleStructure } from '../helpers/frontend.mjs';

export default async function globalSetup() {
  process.env.E2E_NOUVELLE_STRUCTURE ??= aNouvelleStructure() ? '1' : '0';
  if (process.env.E2E_BASE_URL) return undefined;

  const arreter = [];
  const toutArreter = async () => {
    for (const f of arreter.reverse()) await f().catch(() => {});
  };
  try {
    const backend = await demarrerBackend({ portDebut: 3211 });
    arreter.push(backend.stop);
    const backendBO = await demarrerBackend({ portDebut: 3291, construire: false, env: { VALIDATION_INSCRIPTIONS: 'true' } });
    arreter.push(backendBO.stop);
    const dist = await construireFrontend();
    const front = await servirFrontend({ dist, apiUrl: backend.url, portDebut: 5201 });
    arreter.push(front.stop);
    const frontBO = await servirFrontend({ dist, apiUrl: backendBO.url, portDebut: 5211 });
    arreter.push(frontBO.stop);

    process.env.E2E_BASE_URL = front.url;
    process.env.E2E_API_URL = backend.url;
    process.env.E2E_BO_BASE_URL = frontBO.url;
    process.env.E2E_BO_API_URL = backendBO.url;
    process.env.E2E_BO_BACKEND = JSON.stringify({ dossier: backendBO.dossier, env: backendBO.env, outbox: backendBO.outbox });
    console.log(
      `[e2e] ${front.url} → ${backend.url} ; back-office ${frontBO.url} → ${backendBO.url} ` +
        `(nouvelle structure : ${process.env.E2E_NOUVELLE_STRUCTURE === '1' ? 'oui' : 'non'})`
    );
  } catch (e) {
    await toutArreter();
    throw e;
  }
  return toutArreter;
}
