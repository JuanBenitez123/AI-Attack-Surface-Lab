import express from 'express';
import fs from 'fs';
import path from 'path';
import { PORT } from './config';
import { sha256Hex } from './crypto';
import { executeBundle } from './ota/execute';
import { checkForUpdate } from './ota/check';
import * as state from './ota/state';
import deviceRouter from './routes/device';

// Apply the factory bundle that ships inside the app binary. This is the "app
// store" release: it is not downloaded and has no hash/signature gate — it is the
// trusted starting point, version 10.
function applyFactoryBundle(): void {
  const factoryPath = path.join(__dirname, 'factory', 'bundle-v10.js');
  const bytes = fs.readFileSync(factoryPath);
  const ui = executeBundle(bytes.toString('utf8'));
  state.setUi(ui);
  state.commitApplied(10, sha256Hex(bytes));
}

// Retry the first OTA check while the origin container warms up, so opening the
// device screen after `docker compose up` already shows the applied v11 update.
async function firstUpdateCheck(): Promise<void> {
  const deadline = Date.now() + 20_000;
  for (;;) {
    try {
      await checkForUpdate();
      return;
    } catch {
      if (Date.now() > deadline) {
        return; // give up and serve whatever is applied (factory v10)
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
}

async function main(): Promise<void> {
  applyFactoryBundle();
  await firstUpdateCheck();

  const app = express();
  app.use(deviceRouter);

  app.listen(PORT, () => {
    console.log(
      'Ridge Ledger OTA client on port ' +
        PORT +
        ' — for learning on systems you own or are authorized to test; local Docker only.'
    );
  });
}

main().catch((err) => {
  console.error('fatal:', err);
  process.exit(1);
});
