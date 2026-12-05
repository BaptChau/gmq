// Erreurs renvoyées par l'API, partagées par l'application et le back-office.
// Chaque réponse d'erreur porte un code d'incident lisible (ex. « K7F2-9Q »), dans le corps
// JSON (`code`) et dans l'en-tête X-Request-Id : on le montre à l'utilisateur pour le support.

export class ErreurApi extends Error {
  constructor(message, { statut = 0, code = null, donnees = {} } = {}) {
    super(message);
    this.name = 'ErreurApi';
    this.statut = statut; // code HTTP (0 : serveur injoignable)
    this.code = code; // code d'incident, ou null
    this.donnees = donnees; // corps JSON complet (statut du compte, acces…)
  }
}

export const MESSAGE_RESEAU = 'Impossible de joindre le serveur. Vérifiez votre connexion internet.';

/** Appel fetch qui renvoie le JSON, ou lève une ErreurApi (avec son code d'incident). */
export async function appeler(url, options = {}) {
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new ErreurApi(MESSAGE_RESEAU);
  }
  if (!res.ok) {
    const donnees = await res.json().catch(() => ({}));
    throw new ErreurApi(donnees.error || `Erreur ${res.status}`, {
      statut: res.status,
      code: donnees.code || res.headers.get('X-Request-Id'),
      donnees,
    });
  }
  return res;
}

/** Texte d'une erreur quelconque (ErreurApi, Error ou simple texte). */
export function texteErreur(e) {
  return typeof e === 'string' ? e : e?.message || 'Une erreur est survenue.';
}
