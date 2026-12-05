// Journal technique sur la sortie standard, en JSON (pino), en parallèle de logs.db.
// Jamais de corps de requête, de mot de passe, de jeton ni d'en-tête Authorization/Cookie.
import { pino } from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'gmq-backend' },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'mot_de_passe',
      '*.mot_de_passe',
      'jeton',
      '*.jeton',
      'token',
      '*.token',
      'authorization',
      '*.authorization',
      'cookie',
      '*.cookie',
    ],
    censor: '[masqué]',
  },
});
