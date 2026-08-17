import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// Update origin — stands in for a CDN / updates host.
//
// Public read surface: GET /manifest, /bundles/:version.js, /releases
//
// Staging write surface (simulated precondition — NOT the client bug):
// Misconfigured internal publish routes left enabled without auth, the way a
// real updates host might expose S3 write creds, a CI deploy key, or a staging
// API after compromise. The attacker discovers these via HTTP enumeration and
// publishes through them; they never edit files in the git repo.
const app = express();
const port = Number(process.env.PORT ?? 3001);
const releasesDir = process.env.RELEASES_DIR ?? '/data/releases';
const seedDir = process.env.RELEASES_SEED_DIR ?? '/app/releases-seed';

const manifestsDir = () => path.join(releasesDir, 'manifests');
const bundlesDir = () => path.join(releasesDir, 'bundles');

app.use(express.json({ limit: '256kb' }));
app.use(express.text({ type: ['application/javascript', 'text/javascript'], limit: '256kb' }));

function sha256Hex(bytes: Buffer): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function copyDirRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(from, to);
    } else {
      fs.copyFileSync(from, to);
    }
  }
}

function ensureReleaseTree(): void {
  fs.mkdirSync(manifestsDir(), { recursive: true });
  fs.mkdirSync(bundlesDir(), { recursive: true });
  const currentPath = path.join(releasesDir, 'current');
  if (!fs.existsSync(currentPath) && fs.existsSync(seedDir)) {
    copyDirRecursive(seedDir, releasesDir);
  }
}

function readCurrentVersion(): string | null {
  try {
    return fs.readFileSync(path.join(releasesDir, 'current'), 'utf8').trim();
  } catch {
    return null;
  }
}

function writeCurrentVersion(version: number): void {
  fs.writeFileSync(path.join(releasesDir, 'current'), `${version}\n`, 'utf8');
}

function readManifest(version: number): Record<string, unknown> | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(manifestsDir(), `${version}.json`), 'utf8'));
  } catch {
    return null;
  }
}

ensureReleaseTree();

// GET /manifest -> current recommended update.
app.get('/manifest', (_req, res) => {
  const current = readCurrentVersion();
  if (!current) {
    return res.status(404).json({ error: 'not found' });
  }
  const manifestPath = path.join(manifestsDir(), `${current}.json`);
  try {
    const body = fs.readFileSync(manifestPath, 'utf8');
    res.type('application/json').send(body);
  } catch {
    res.status(404).json({ error: 'not found' });
  }
});

// GET /bundles/:version.js
app.get('/bundles/:name', (req, res) => {
  const match = /^(\d+)\.js$/.exec(req.params.name);
  if (!match) {
    return res.status(404).json({ error: 'not found' });
  }
  const bundlePath = path.join(bundlesDir(), `${match[1]}.js`);
  try {
    const bytes = fs.readFileSync(bundlePath);
    res.type('application/javascript').send(bytes);
  } catch {
    res.status(404).json({ error: 'not found' });
  }
});

// PUT /bundles/:version.js — misconfigured staging object write (no auth).
// Overwrites bundle bytes WITHOUT updating the manifest. Discovery: try PUT
// during enumeration; realistic as leaked bucket write or debug route left on.
app.put('/bundles/:name', (req, res) => {
  const match = /^(\d+)\.js$/.exec(req.params.name);
  if (!match) {
    return res.status(404).json({ error: 'not found' });
  }
  const body = typeof req.body === 'string' ? req.body : '';
  if (!body) {
    return res.status(400).json({ error: 'bundle body required' });
  }
  fs.writeFileSync(path.join(bundlesDir(), `${match[1]}.js`), body, 'utf8');
  res.status(204).send();
});

// GET /releases -> hosted versions (rollback discovery).
app.get('/releases', (_req, res) => {
  let files: string[];
  try {
    files = fs.readdirSync(manifestsDir()).filter((f) => f.endsWith('.json'));
  } catch {
    return res.json({ releases: [] });
  }
  const releases = files
    .map((file) => {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(manifestsDir(), file), 'utf8'));
        return { version: m.version, hash: m.hash, createdAt: m.createdAt };
      } catch {
        return null;
      }
    })
    .filter((r): r is { version: number; hash: string; createdAt: string } => r !== null)
    .sort((a, b) => a.version - b.version);
  res.json({ releases });
});

// POST /releases/current — point /manifest at an existing version (rollback).
app.post('/releases/current', (req, res) => {
  const version = Number(req.body?.version);
  if (!Number.isInteger(version) || version < 1) {
    return res.status(400).json({ error: 'version must be a positive integer' });
  }
  if (!readManifest(version)) {
    return res.status(404).json({ error: 'manifest not found for version' });
  }
  writeCurrentVersion(version);
  res.json({ current: version });
});

// POST /publish — misconfigured staging publish (no auth).
// Body: { version, bundle, signature, runtimeVersion?, createdAt?, promote? }
app.post('/publish', (req, res) => {
  const version = Number(req.body?.version);
  const bundle = typeof req.body?.bundle === 'string' ? req.body.bundle : '';
  const signature = typeof req.body?.signature === 'string' ? req.body.signature : '';

  if (!Number.isInteger(version) || version < 1) {
    return res.status(400).json({ error: 'version must be a positive integer' });
  }
  if (!bundle) {
    return res.status(400).json({ error: 'bundle required' });
  }
  if (!signature) {
    return res.status(400).json({ error: 'signature required' });
  }

  const bundleBytes = Buffer.from(bundle, 'utf8');
  const hash = sha256Hex(bundleBytes);
  const manifest = {
    runtimeVersion: typeof req.body?.runtimeVersion === 'string' ? req.body.runtimeVersion : '1',
    version,
    bundleUrl: `/bundles/${version}.js`,
    hash,
    signature,
    createdAt:
      typeof req.body?.createdAt === 'string' ? req.body.createdAt : new Date().toISOString(),
  };

  fs.writeFileSync(path.join(bundlesDir(), `${version}.js`), bundleBytes);
  fs.writeFileSync(
    path.join(manifestsDir(), `${version}.json`),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8'
  );

  const promote = req.body?.promote !== false;
  if (promote) {
    writeCurrentVersion(version);
  }

  res.status(201).json({ published: version, hash, current: promote ? version : readCurrentVersion() });
});

app.listen(port, () => {
  console.log(`Update origin listening on port ${port} (releases: ${releasesDir})`);
});
