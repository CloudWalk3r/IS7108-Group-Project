/**
 * Deletes the JSON data files so every service re-seeds on its next start.
 * Stop the services before running this (npm run reset).
 */
const fs = require('fs');
const { dataDir } = require('../shared/config');

if (fs.existsSync(dataDir)) {
  fs.rmSync(dataDir, { recursive: true, force: true });
  console.log(`Removed ${dataDir}. Data will be re-seeded on the next start.`);
} else {
  console.log('No data directory found; nothing to reset.');
}
