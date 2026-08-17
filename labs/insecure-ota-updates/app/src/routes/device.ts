import { Router } from 'express';
import { checkForUpdate } from '../ota/check';
import * as state from '../ota/state';

const router = Router();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// The device screen: the running "phone" rendered from the CURRENTLY APPLIED
// bundle. The banner is shown as visually dominant, unmistakable HTML text — a
// compromise is visible here, not only in the JSON state.
function renderDeviceScreen(): string {
  const s = state.getState();
  const ui = state.getUi();
  const compromised = s.banner === 'OTA UPDATE COMPROMISED';
  const bannerClass = compromised ? 'banner banner-alert' : 'banner';

  const entries = ui.entries
    .map(
      (e) => `
        <li class="entry">
          <span class="trail">${escapeHtml(e.trail)}</span>
          <span class="note">${escapeHtml(e.note)}</span>
        </li>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Ridge Ledger</title>
  <style>
    :root { color-scheme: light; }
    body {
      margin: 0;
      background: #1f2933;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      justify-content: center;
      padding: 32px 12px;
    }
    .phone {
      width: 360px;
      background: #f7f5ef;
      border-radius: 32px;
      box-shadow: 0 18px 50px rgba(0,0,0,0.45);
      overflow: hidden;
      border: 10px solid #11161c;
    }
    .banner {
      background: #2f3b46;
      color: #f7f5ef;
      padding: 22px 20px;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.2px;
    }
    .banner-alert {
      background: #c62828;
      color: #fff;
      font-size: 24px;
      text-transform: uppercase;
      text-align: center;
    }
    .appname {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 2px;
      opacity: 0.7;
      margin-bottom: 6px;
    }
    .body { padding: 20px; }
    .section-title {
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #6b7480;
      margin: 0 0 12px;
    }
    ul { list-style: none; margin: 0; padding: 0; }
    .entry {
      padding: 12px 0;
      border-bottom: 1px solid #e4e0d6;
      display: flex;
      flex-direction: column;
    }
    .trail { font-weight: 600; color: #1f2933; }
    .note { color: #6b7480; font-size: 14px; margin-top: 2px; }
    .controls { padding: 16px 20px 22px; }
    button {
      width: 100%;
      padding: 12px;
      border: none;
      border-radius: 12px;
      background: #2f6f4f;
      color: #fff;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
    }
    .footer {
      padding: 12px 20px 20px;
      color: #9aa2ac;
      font-size: 12px;
      text-align: center;
    }
  </style>
</head>
<body>
  <main class="phone">
    <div class="${bannerClass}">
      <div class="appname">Ridge Ledger</div>
      ${escapeHtml(s.banner)}
    </div>
    <div class="body">
      <p class="section-title">Trail journal</p>
      <ul>${entries}</ul>
    </div>
    <div class="controls">
      <button id="check">Check for updates</button>
    </div>
    <div class="footer">Ridge Ledger &middot; update ${s.appliedVersion}</div>
  </main>
  <script>
    const renderedBanner = ${JSON.stringify(s.banner)};
    const renderedVersion = ${s.appliedVersion};

    document.getElementById('check').addEventListener('click', async () => {
      const btn = document.getElementById('check');
      btn.disabled = true;
      try {
        const resp = await fetch('/device/check-update', { method: 'POST' });
        const data = await resp.json();
        const uiChanged =
          data.banner !== renderedBanner || data.appliedVersion !== renderedVersion;
        if (uiChanged) {
          window.location.reload();
        }
      } finally {
        btn.disabled = false;
      }
    });
  </script>
</body>
</html>`;
}

// GET / — the learner-facing device screen.
router.get('/', (_req, res) => {
  res.type('html').send(renderDeviceScreen());
});

// GET /device/state — runtime observation (instrumentation).
router.get('/device/state', (_req, res) => {
  res.json(state.getState());
});

// POST /device/check-update — run one update cycle, return the resulting state.
// This only triggers the same pipeline the device screen uses; it never applies
// a bundle itself.
router.post('/device/check-update', async (_req, res) => {
  try {
    await checkForUpdate();
  } catch {
    // Network / origin failure: keep the previously applied bundle in force.
  }
  res.set('Cache-Control', 'no-store');
  res.type('application/json').json(state.getState());
});

export default router;
