// TOTP (RFC 6238) calculé par les tests eux-mêmes : HMAC-SHA1, 6 chiffres, pas de 30 s.
import { createHmac } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Decode(texte) {
  const propre = String(texte).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let valeur = 0;
  const octets = [];
  for (const c of propre) {
    const i = ALPHABET.indexOf(c);
    if (i === -1) throw new Error(`Secret base32 invalide : ${texte}`);
    valeur = (valeur << 5) | i;
    bits += 5;
    if (bits >= 8) {
      octets.push((valeur >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(octets);
}

export const pasCourant = (maintenant = Date.now()) => Math.floor(maintenant / 30_000);

/** Code à 6 chiffres pour un pas de temps (décalage relatif au pas courant). */
export function codeTotp(secret, decalage = 0, maintenant = Date.now()) {
  return codePourPas(secret, pasCourant(maintenant) + decalage);
}

/** Code à 6 chiffres pour un pas de temps absolu. */
export function codePourPas(secret, pas) {
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(pas));
  const hmac = createHmac('sha1', base32Decode(secret)).update(compteur).digest();
  const o = hmac[hmac.length - 1] & 0xf;
  return String((hmac.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/** Secondes restantes avant le prochain pas. */
export const secondesAvantPasSuivant = (maintenant = Date.now()) => 30 - Math.floor((maintenant / 1000) % 30);

/** Attend le début d'un pas si on est à moins de `marge` secondes de la fin (évite un code qui expire en route). */
export async function attendreDebutDePas(marge = 3) {
  const reste = secondesAvantPasSuivant();
  if (reste <= marge) await new Promise((r) => setTimeout(r, reste * 1000 + 200));
}
