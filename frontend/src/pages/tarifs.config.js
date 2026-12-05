// Textes de la page /tarifs que l'API ne fournit pas. À relire avant l'activation des abonnements.
// Les prix, les limites, la durée d'essai et la date d'activation viennent du back-office (GET /api/public/tarifs).
//
// formules.<code>.puces : lignes affichées sous le prix ; le mot réservé 'limite' est remplacé par
//   « Jusqu'à N broutards en cours » ou « Broutards et pesées sans limite » selon la limite de la formule.
// Un texte vide n'est pas affiché (une question sans réponse est masquée).

export default {
  formules: {
    gratuit: {
      description: 'Pour découvrir et suivre quelques animaux.',
      puces: ['limite', 'GMQ calculé à chaque pesée'],
    },
    standard: {
      description: "Pour suivre tout votre troupeau d'engraissement.",
      puces: ['limite', 'Bilan des sortis par année et par mère', 'Poids de carcasse et rendement'],
    },
    pro: {
      description: 'Pour les élevages qui veulent plus.',
      puces: ['Tout Standard', 'limite'],
    },
  },

  // Sous les cartes des formules
  notePrix: 'Prix hors taxes, payables une fois par an. Résiliable à tout moment, sans frais.',

  // Questions fréquentes : réponse à « Comment se fait le paiement ? » (vide = question masquée)
  // Exemple : 'Par carte bancaire ou par virement, une fois par an. Vous recevez une facture par email.'
  faqPaiement: '',
};
