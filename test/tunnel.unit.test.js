import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const { createTunnel, BUILDS } = createRequire(import.meta.url)('../electron/tunnel.cjs');
const URL_LINE = 'INF |  https://api.trycloudflare.com https://asso-di-cuori.trycloudflare.com  |';

/** Un finto cloudflared, impacchettato e scaricato come quello vero. */
function setup(t, script, { sha256, ...options } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dubito-tunnel-'));
  const src = path.join(dir, 'src');
  fs.mkdirSync(src);
  const text = `#!/bin/sh\necho "$@" >> "${dir}/args"\necho $$ > "${dir}/pid"\n${script}\n`;
  fs.writeFileSync(path.join(src, 'cloudflared'), text, { mode: 0o755 });
  execFileSync('tar', ['-czf', path.join(dir, 'finto.tgz'), '-C', src, 'cloudflared']);
  const calls = [];
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(String(url));
    return String(url).startsWith('https://github.com/') ? new Response(fs.readFileSync(path.join(dir, 'finto.tgz'))) : new Response('{}');
  });
  const down = [];
  const tunnel = createTunnel({
    dir: path.join(dir, 'app'),
    build: { file: 'finto.tgz', sha256: sha256 || createHash('sha256').update(text).digest('hex') },
    onDown: () => down.push(true),
    ...options
  });
  t.after(() => { tunnel.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { tunnel, calls, down, args: () => fs.readFileSync(path.join(dir, 'args'), 'utf8').trim().split('\n'), pid: () => Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8')), started: () => fs.existsSync(path.join(dir, 'args')) };
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (ok) => { for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => { setTimeout(r, 30); }); assert.ok(ok()); };
const GOOD = `echo '${URL_LINE}' >&2\nsleep 0.1\necho 'INF Registered tunnel connection connIndex=0' >&2\nexec sleep 30`;

test('Il collegamento si apre una volta sola, si riusa e si chiude con l’app', async (t) => {
  const s = setup(t, GOOD);
  const [a, b] = await Promise.all([s.tunnel.open(3000), s.tunnel.open(3000)]);
  assert.deepEqual(a, { ok: true, url: 'https://asso-di-cuori.trycloudflare.com' });
  assert.deepEqual(b, a);
  assert.deepEqual(await s.tunnel.open(3000), a);
  assert.equal(s.args().length, 1);
  assert.match(s.args()[0], /--url http:\/\/127\.0\.0\.1:3000$/);
  const pid = s.pid();
  s.tunnel.close();
  await until(() => !alive(pid));
  assert.equal(s.down.length, 0, 'chiuso apposta: nessun avviso');
  assert.ok((await s.tunnel.open(3000)).ok);
  assert.equal(s.calls.filter((c) => c.startsWith('https://github.com/')).length, 1, 'il programma si scarica una volta sola');
});

test('Un programma diverso da quello pubblicato non parte mai', async (t) => {
  const s = setup(t, GOOD, { sha256: 'a'.repeat(64) });
  assert.deepEqual(await s.tunnel.open(3000), { ok: false });
  assert.equal(s.started(), false);
});

test('Se il collegamento non riesce si può riprovare', async (t) => {
  const refused = setup(t, 'echo "ERR failed to request quick Tunnel: https://api.trycloudflare.com" >&2\nexit 1');
  assert.deepEqual(await refused.tunnel.open(3000), { ok: false });
  assert.deepEqual(await refused.tunnel.open(3000), { ok: false });
  assert.equal(refused.args().length, 2);
  assert.equal(refused.down.length, 0);
});

test('Se il collegamento resta muto si rinuncia e non resta nulla acceso', async (t) => {
  const s = setup(t, 'exec sleep 30', { startMs: 300 });
  assert.deepEqual(await s.tunnel.open(3000), { ok: false });
  await until(() => !alive(s.pid()));
});

test('Se il collegamento cade a partita aperta si viene avvisati', async (t) => {
  const s = setup(t, GOOD);
  assert.ok((await s.tunnel.open(3000)).ok);
  process.kill(s.pid());
  await until(() => s.down.length === 1);
  assert.ok((await s.tunnel.open(3000)).ok, 'si può riaprire');
});

test('Su un sistema senza collegamento si resta alla rete di casa', async () => {
  assert.deepEqual(await createTunnel({ dir: os.tmpdir(), build: null }).open(3000), { ok: false });
  assert.deepEqual(Object.keys(BUILDS), ['darwin-arm64', 'darwin-x64']);
});
