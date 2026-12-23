/**
 * Collegamento temporaneo da internet al gioco che gira su questo Mac, senza account né router da
 * configurare. Lo fa cloudflared (Cloudflare, licenza Apache 2.0): si scarica al primo uso e parte
 * solo se è identico a quello pubblicato. L'indirizzo cambia ogni volta e vale finché l'app è aperta.
 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');

const VERSION = '2026.12.2';
// impronte del programma dentro l'archivio, come le pubblica Cloudflare
const BUILDS = {
  'darwin-arm64': { file: 'cloudflared-darwin-arm64.tgz', sha256: 'fc141a98e7ea45a691b9c5b72fde614b1e5f17bf4ae3e499084a8da6d6595082' },
  'darwin-x64': { file: 'cloudflared-darwin-amd64.tgz', sha256: '9baf2bba0c2d8e7cf4e78e7a452cd69a045d4c02d4b46e2267d2bb8e5230bbe7' }
};
const ADDRESS = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/;
const READY = 'Registered tunnel connection';

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function createTunnel({ dir, onDown = () => {}, build = BUILDS[`${process.platform}-${process.arch}`], startMs = 40_000, reachMs = 20_000 }) {
  const program = path.join(dir, `cloudflared-${VERSION}-${process.arch}`);
  let child = null;
  let opening = null;

  const isGenuine = async (file) => {
    const data = await fs.promises.readFile(file).catch(() => null);
    return Boolean(data) && createHash('sha256').update(data).digest('hex') === build.sha256;
  };

  async function install() {
    if (await isGenuine(program)) return;
    await fs.promises.mkdir(dir, { recursive: true });
    const tmp = await fs.promises.mkdtemp(path.join(dir, 'nuovo-'));
    try {
      const url = `https://github.com/cloudflare/cloudflared/releases/download/${VERSION}/${build.file}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`download ${res.status}`);
      const archive = path.join(tmp, build.file);
      await fs.promises.writeFile(archive, Buffer.from(await res.arrayBuffer()));
      await promisify(execFile)('tar', ['-xzf', archive, '-C', tmp, 'cloudflared']);
      const fresh = path.join(tmp, 'cloudflared');
      if (!(await isGenuine(fresh))) throw new Error('programma diverso da quello pubblicato');
      await fs.promises.chmod(fresh, 0o755);
      await fs.promises.rename(fresh, program);
    } finally {
      await fs.promises.rm(tmp, { recursive: true, force: true });
    }
  }

  function start(port) {
    return new Promise((resolve, reject) => {
      // configurazione vuota: un eventuale cloudflared già impostato su questo Mac non c'entra
      const proc = spawn(program, ['tunnel', '--no-autoupdate', '--config', '/dev/null', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'ignore', 'pipe'] });
      child = proc;
      let log = '';
      let url = '';
      const fail = (reason) => {
        clearTimeout(timer);
        if (child === proc) child = null;
        proc.kill();
        reject(new Error(`${reason} ${log.slice(-600)}`));
      };
      const timer = setTimeout(() => fail('tempo scaduto'), startMs);
      proc.stderr.setEncoding('utf8');
      proc.stderr.on('data', (text) => {
        log = (log + text).slice(-8000);
        url ||= log.match(ADDRESS)?.[0] || '';
        if (!url || !log.includes(READY)) return;
        clearTimeout(timer);
        resolve(url);
      });
      proc.once('error', (err) => fail(err.message));
      proc.once('exit', () => {
        const wasOpen = child === proc && opening?.done;
        fail('chiuso');
        if (!wasOpen) return;
        opening = null;
        onDown();
      });
    });
  }

  /** L'indirizzo è nuovo di zecca: si mostra quando risponde davvero, o comunque dopo un po'. */
  async function reachable(url) {
    const end = Date.now() + reachMs;
    while (Date.now() < end) {
      const ok = await fetch(`${url}/api/server-info`, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false);
      if (ok) return;
      await wait(1000);
    }
  }

  function open(port) {
    if (opening) return opening.result;
    if (!build) return Promise.resolve({ ok: false });
    const attempt = { done: false };
    opening = attempt;
    attempt.result = (async () => {
      try {
        await install();
        const url = await start(port);
        await reachable(url);
        if (!child) throw new Error('chiuso');
        attempt.done = true;
        return { ok: true, url };
      } catch (err) {
        console.error('[tunnel]', err.message);
        if (opening === attempt) opening = null;
        return { ok: false };
      }
    })();
    return attempt.result;
  }

  function close() {
    const proc = child;
    child = null;
    opening = null;
    proc?.kill();
  }

  return { open, close };
}

module.exports = { createTunnel, BUILDS };
