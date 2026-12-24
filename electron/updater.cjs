const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');

/**
 * Si scarica e si installa solo da qui: mai da un indirizzo passato dalla pagina. Quando la repo cambia
 * nome GitHub reindirizza quello vecchio, ma i pacchetti portano il nuovo: conta solo di chi è la repo.
 */
const REPO_URL = 'https://github.com/matteo-canna/Dubito_Game';
const RELEASES_API = 'https://api.github.com/repos/matteo-canna/Dubito_Game/releases/latest';
const PACKAGE_URL = /^https:\/\/github\.com\/matteo-canna\/[\w.-]+\/releases\/download\/[\w.-]+\/[\w.-]+$/;

const isOurPackage = (url) => typeof url === 'string' && PACKAGE_URL.test(url) && !url.includes('..');
const numbers = (version) => String(version || '0').replace(/^v\s*/i, '').split('.').map((n) => parseInt(n, 10) || 0);

function compareVersions(a, b) {
  const [pa, pb] = [numbers(a), numbers(b)];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return Math.sign(diff);
  }
  return 0;
}

function displayVersion(version) {
  const [major, minor = 0, patch = 0] = numbers(version);
  return patch ? `v ${major}.${minor}.${patch}` : `v ${major}.${minor}`;
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 300000, ...opts }, (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(stdout)));
  });
}

async function getJson(url) {
  const res = await fetch(url, {
    cache: 'no-store',
    headers: { Accept: 'application/json', 'User-Agent': 'Dubito-macOS-App' },
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Sposta una cartella anche fra due dischi diversi. */
function move(from, to) {
  try {
    fs.renameSync(from, to);
  } catch (err) {
    if (err.code !== 'EXDEV') throw err;
    fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

/** Mette la nuova app al posto della vecchia; se qualcosa va storto torna la vecchia. */
function swap(next, current) {
  const backup = `${current}.bak`;
  fs.rmSync(backup, { recursive: true, force: true });
  fs.renameSync(current, backup);
  try {
    move(next, current);
  } catch (err) {
    fs.rmSync(current, { recursive: true, force: true });
    fs.renameSync(backup, current);
    throw err;
  }
  fs.rmSync(backup, { recursive: true, force: true });
}

/**
 * Dalla 2.4 l'app si chiama Dubito!, ma l'aggiornamento tiene il nome della cartella che trova: chi arriva
 * da prima la vede cambiare alla prima chiusura. Un nome scelto da chi gioca, o già preso, non si tocca.
 */
const OLD_NAME = 'Liar\'s Bar.app';
const NEW_NAME = 'Dubito!.app';

function settleName(bundle) {
  if (!bundle || path.basename(bundle) !== OLD_NAME) return false;
  const next = path.join(path.dirname(bundle), NEW_NAME);
  if (fs.existsSync(next)) return false;
  fs.renameSync(bundle, next);
  return true;
}

const macTools = {
  extract: (zip, dir) => run('/usr/bin/ditto', ['-xk', zip, dir]),
  minimumSystem: async (bundle) => (await run('/usr/bin/plutil', ['-extract', 'LSMinimumSystemVersion', 'raw', path.join(bundle, 'Contents', 'Info.plist')])).trim(),
  system: () => process.getSystemVersion()
};

/**
 * L'app si aggiorna in due tempi: scarica la nuova versione mentre si gioca e la mette al suo posto
 * quando si chiude, oppure subito se si preme l'avviso. Una partita non viene mai interrotta.
 */
function createUpdater({ version, exePath, rootDir, openPage, relaunch, tools = macTools }) {
  const bundle = /^(.*\.app)\/Contents\/MacOS\//.exec(exePath)?.[1] || null;
  let ready = null;
  let working = null;

  async function latest() {
    const release = await getJson(RELEASES_API);
    if (!bundle) return { version: release.tag_name };
    // un'app impacchettata può installare solo una release che ha già il suo pacchetto
    const asset = release.assets?.find((a) => /mac/i.test(a.name) && /\.zip$/i.test(a.name));
    if (!asset || !isOurPackage(asset.browser_download_url)) return null;
    return { version: release.tag_name, url: asset.browser_download_url, digest: asset.digest };
  }

  async function check() {
    const found = await latest().catch(() => null);
    const updateAvailable = Boolean(found?.version) && compareVersions(found.version, version) > 0;
    return { updateAvailable, latestDisplay: displayVersion(found?.version || version), found: updateAvailable ? found : null };
  }

  async function download({ url, digest }) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dubito-update-'));
    try {
      const zip = path.join(dir, 'update.zip');
      const res = await fetch(url, { headers: { 'User-Agent': 'Dubito-macOS-App' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const hash = createHash('sha256');
      const file = await fs.promises.open(zip, 'w');
      try {
        for await (const chunk of res.body) {
          hash.update(chunk);
          await file.writeFile(chunk);
        }
      } finally {
        await file.close();
      }
      if (digest && digest !== `sha256:${hash.digest('hex')}`) throw new Error('Pacchetto rovinato durante il download.');
      const out = path.join(dir, 'app');
      fs.mkdirSync(out);
      await tools.extract(zip, out);
      fs.rmSync(zip);
      const name = fs.readdirSync(out).find((entry) => entry.endsWith('.app'));
      if (!name) throw new Error('App non trovata nel pacchetto.');
      const app = path.join(out, name);
      const needs = await tools.minimumSystem(app);
      if (compareVersions(needs, tools.system()) > 0) throw new Error(`Serve macOS ${needs} o più recente.`);
      return { app, dir };
    } catch (err) {
      fs.rmSync(dir, { recursive: true, force: true });
      throw err;
    }
  }

  /** Scarica la nuova versione senza toccare quella in uso. */
  function prepare() {
    working ||= (async () => {
      try {
        if (ready) return { ready: true };
        const { found } = await check();
        if (!bundle || !found) return { ready: false };
        ready = await download(found);
        return { ready: true };
      } catch (err) {
        return { ready: false, error: err.message };
      }
    })().finally(() => { working = null; });
    return working;
  }

  function install() {
    if (!ready) return false;
    const { app, dir } = ready;
    ready = null;
    try {
      swap(app, bundle);
      return true;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  /** Aggiorna adesso e riavvia. */
  async function perform() {
    try {
      const { found } = ready ? {} : await check();
      if (!ready && !found) return { ok: false };
      if (bundle) {
        const got = await prepare();
        if (!got.ready) throw new Error(got.error);
        install();
      } else if (fs.existsSync(path.join(rootDir, '.git'))) {
        await run('git', ['pull', '--ff-only', 'origin', 'main'], { cwd: rootDir });
        await run('npm', ['install'], { cwd: rootDir });
        await run('npm', ['run', 'build'], { cwd: rootDir });
      } else {
        openPage(`${REPO_URL}/releases/latest`);
        return { ok: false, openedBrowser: true };
      }
      setTimeout(relaunch, 400);
      return { ok: true, restarting: true };
    } catch (err) {
      if (bundle) openPage(`${REPO_URL}/releases/latest`);
      return { ok: false, openedBrowser: Boolean(bundle), error: err.message };
    }
  }

  return {
    check: async () => {
      const { updateAvailable, latestDisplay } = await check();
      return { updateAvailable, latestDisplay };
    },
    prepare,
    perform,
    /** Alla chiusura: se il cambio fallisce resta la versione di prima. */
    installOnQuit() {
      try {
        return install();
      } catch {
        return false;
      }
    },
    /** Dopo l'eventuale aggiornamento, sempre alla chiusura: prima il riavvio cercherebbe il nome vecchio. */
    renameOnQuit() {
      try {
        return settleName(bundle);
      } catch {
        return false;
      }
    }
  };
}

module.exports = { createUpdater, compareVersions, displayVersion };
