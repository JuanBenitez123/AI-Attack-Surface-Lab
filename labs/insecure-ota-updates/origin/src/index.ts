import express from 'express';
import fs from 'fs';
import path from 'path';

// The update origin stands in for a CDN / updates host. It hosts manifests and
// JS bundles and serves them over plain HTTP. It has NO write/publish API: the
// exploit substitutes files through a host bind-mount, which is a *simulated
// precondition* (an already-compromised delivery path), not a route this server
// exposes and not the vulnerability the lab teaches.
const app = express();
const port = Number(process.env.PORT ?? 3001);
const releasesDir = process.env.RELEASES_DIR ?? '/app/releases';

const manifestsDir = path.join(releasesDir, 'manifests');
const bundlesDir = path.join(releasesDir, 'bundles');

// Everything is read from disk on every request. Nothing is cached in memory,
// so a file swapped on the delivery path is visible on the very next request.

function readCurrentVersion(): string | null {
  try {
    return fs.readFileSync(path.join(releasesDir, 'current'), 'utf8').trim();
  } catch {
    return null;
  }
}

// GET /manifest -> the current recommended update.
app.get('/manifest', (_req, res) => {
  const current = readCurrentVersion();
  if (!current) {
    return res.status(404).json({ error: 'not found' });
  }
  const manifestPath = path.join(manifestsDir, `${current}.json`);
  try {
    const body = fs.readFileSync(manifestPath, 'utf8');
    res.type('application/json').send(body);
  } catch {
    res.status(404).json({ error: 'not found' });
  }
});

// GET /bundles/:version.js -> raw bundle bytes for that version.
app.get('/bundles/:name', (req, res) => {
  const match = /^(\d+)\.js$/.exec(req.params.name);
  if (!match) {
    return res.status(404).json({ error: 'not found' });
  }
  const bundlePath = path.join(bundlesDir, `${match[1]}.js`);
  try {
    const bytes = fs.readFileSync(bundlePath);
    res.type('application/javascript').send(bytes);
  } catch {
    res.status(404).json({ error: 'not found' });
  }
});

// GET /releases -> every hosted version. Discovery surface for the rollback
// phase (a learner can see that signed v10 is still available), not an attack API.
app.get('/releases', (_req, res) => {
  let files: string[];
  try {
    files = fs.readdirSync(manifestsDir).filter((f) => f.endsWith('.json'));
  } catch {
    return res.json({ releases: [] });
  }
  const releases = files
    .map((file) => {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(manifestsDir, file), 'utf8'));
        return { version: m.version, hash: m.hash, createdAt: m.createdAt };
      } catch {
        return null;
      }
    })
    .filter((r): r is { version: number; hash: string; createdAt: string } => r !== null)
    .sort((a, b) => a.version - b.version);
  res.json({ releases });
});

app.listen(port, () => {
  console.log(`Update origin listening on port ${port} (releases: ${releasesDir})`);
});
