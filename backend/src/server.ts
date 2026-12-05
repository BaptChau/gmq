import app from './app.js';
import { logger } from './logger.js';
import { purgerLogs } from './journalisation/stockage.js';
import { purgerJournal } from './admin/journal.js';

const PORT = process.env.PORT || 3000;

// Purge quotidienne : logs (info 30 j, alerte/erreur 90 j) et journal admin (1 an)
function purger(): void {
  try {
    const logs = purgerLogs();
    const journal = purgerJournal();
    if (logs || journal) logger.info({ logs, journal }, 'Purge des anciennes entrées');
  } catch (err) {
    logger.error({ err }, 'Purge impossible');
  }
}
purger();
setInterval(purger, 24 * 3600 * 1000).unref();

app.listen(PORT, () => {
  console.log(`API GMQ démarrée sur http://localhost:${PORT}`);
});
