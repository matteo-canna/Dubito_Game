// Su un Mac: avvia una versione vecchia, le fa trovare quella nuova e controlla che la sostituisca davvero.
// node test/mac/mac-update.mjs <vecchia.app> <nuova.zip> <versione nuova> <perform|quit>
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const [bundle, zip, version, how] = process.argv.slice(2).map((arg, i) => (i < 2 ? path.resolve(arg) : arg));
const REPO = 'https://github.com/matteo-canna/liars-bar-3d-demo';
const PORT = 9333;
const program = (app) => path.join(app, 'Contents', 'MacOS', readdirSync(path.join(app, 'Contents', 'MacOS'))[0]);
const exe = program(bundle);
const bundleVersion = (app = bundle) => execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', path.join(app, 'Contents', 'Info.plist')]).toString().trim();

async function until(what, probe, seconds = 60, every = 400) {
  const end = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < end) {
    try {
      const value = await probe();
      if (value) return value;
    } catch (err) { last = err; }
    await sleep(every);
  }
  throw new Error(`Tempo scaduto: ${what}${last ? ` (${last.message})` : ''}`);
}

/** Esegue codice nel processo principale dell'app attraverso il debugger di Node. */
async function evaluate(expression) {
  const [target] = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error('debugger')); });
  try {
    const reply = await new Promise((done, fail) => {
      socket.onmessage = (event) => done(JSON.parse(event.data));
      socket.onclose = () => fail(new Error('app chiusa'));
      socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    });
    if (reply.result.exceptionDetails) throw new Error(JSON.stringify(reply.result.exceptionDetails));
    return reply.result.result.value;
  } finally {
    socket.close();
  }
}

const electron = "process.mainModule.require('electron')";
const state = () => evaluate(`({ pid: process.pid, version: ${electron}.app.getVersion(), arch: process.arch, page: ${electron}.webContents.getAllWebContents().some((w) => w.getURL().startsWith('http://localhost') && !w.isLoading()) })`);
const inPage = (code) => evaluate(`${electron}.webContents.getAllWebContents()[0].executeJavaScript(${JSON.stringify(code)})`);

const url = `${REPO}/releases/download/v${version}/Dubito-${version}-mac.zip`;
const digest = `sha256:${createHash('sha256').update(readFileSync(zip)).digest('hex')}`;
const release = { tag_name: `v${version}`, html_url: `${REPO}/releases`, assets: [{ name: `Dubito-${version}-mac.zip`, browser_download_url: url, digest }] };
// All'avvio l'app cerca da sola gli aggiornamenti: la rete finta deve esserci prima della sua pagina,
// altrimenti trova e installa la versione pubblicata davvero.
const child = spawn(exe, [`--inspect=${PORT}`], { stdio: 'inherit' });
const early = await until('debugger', () => evaluate(`(() => {
  const fs = process.getBuiltinModule('node:fs');
  globalThis.fetch = async (address) => {
    if (address === ${JSON.stringify(url)}) return new Response(await fs.openAsBlob(${JSON.stringify(zip)}));
    if (String(address).includes('/releases/latest')) return Response.json(${JSON.stringify(release)});
    return Response.json({ version: ${JSON.stringify(version)} });
  };
  return { early: !process.mainModule?.require('electron').webContents.getAllWebContents().some((w) => w.getURL() && !w.isLoading()) };
})()`), 60, 50);
if (!early.early) throw new Error('La rete finta è arrivata dopo la pagina.');
const before = await until('avvio della versione vecchia', async () => { const s = await state(); return s.page && s; });
console.log('prima', before, bundleVersion());
if (before.version === version) throw new Error('La versione di partenza è già quella nuova.');

const seen = await inPage('dubitoDesktop.checkForUpdates()');
if (!seen.updateAvailable) throw new Error('Aggiornamento non visto.');

if (how === 'quit') {
  const got = await inPage('dubitoDesktop.prepareUpdate()');
  if (!got.ready) throw new Error(`Non pronto: ${got.error}`);
  if (bundleVersion() !== before.version) throw new Error('App cambiata prima della chiusura.');
  await evaluate(`setTimeout(() => ${electron}.app.quit(), 100), true`);
  await until('chiusura', () => child.exitCode !== null);
  spawn(exe, [], { stdio: 'inherit', detached: true }).unref();
} else {
  const done = await inPage('dubitoDesktop.performAutoUpdate()');
  if (!done.restarting) throw new Error(`Non riavviata: ${JSON.stringify(done)}`);
}

// Il riavvio può perdere le opzioni del debugger: la versione nuova si riconosce da fuori,
// dal processo, dalla sua finestra e da ciò che risponde il suo server.
const sh = (cmd, ...args) => execFileSync(cmd, args).toString();
async function running(exe) {
  const processes = sh('/bin/ps', '-axo', 'pid=,ppid=,args=').split('\n').map((line) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)).filter(Boolean);
  const main = processes.find(([, pid, , args]) => args.startsWith(exe) && Number(pid) !== before.pid);
  if (!main || !processes.some(([, , parent, args]) => parent === main[1] && args.includes('--type=renderer'))) return null;
  const port = /:(\d+)$/m.exec(sh('/usr/sbin/lsof', '-nP', '-a', '-p', main[1], '-iTCP:3000-65535', '-sTCP:LISTEN', '-Fn').replaceAll(`:${PORT}`, ''))?.[1];
  if (!port) return null;
  const site = await (await fetch(`http://localhost:${port}/version.json`)).json();
  return { pid: Number(main[1]), version: site.version };
}
const after = await until('avvio della versione nuova', () => running(exe));
console.log('dopo', after, bundleVersion());
if (after.version !== version || bundleVersion() !== version) throw new Error('La versione non è cambiata.');
if (existsSync(`${bundle}.bak`)) throw new Error('È rimasta la copia della vecchia app.');
execFileSync('/usr/bin/codesign', ['--verify', '--deep', bundle], { stdio: 'inherit' });
process.kill(after.pid);
await until('chiusura della versione nuova', async () => !(await running(exe)));

// Chi viene da «Liar's Bar» alla prima chiusura si ritrova l'app col nome nuovo, ancora firmata e che si apre
if (path.basename(bundle) === 'Liar\'s Bar.app') {
  const renamed = path.join(path.dirname(bundle), 'Dubito!.app');
  await until('nome nuovo', () => existsSync(renamed) && !existsSync(bundle));
  if (bundleVersion(renamed) !== version) throw new Error('L’app rinominata non è quella nuova.');
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', renamed], { stdio: 'inherit' });
  spawn(program(renamed), [], { stdio: 'inherit', detached: true }).unref();
  const again = await until('avvio col nome nuovo', () => running(program(renamed)));
  process.kill(again.pid);
  await until('chiusura col nome nuovo', async () => !(await running(program(renamed))));
  console.log('ok: ora si chiama', path.basename(renamed));
}
console.log(`ok: ${before.version} → ${after.version} (${how}, ${before.arch})`);
process.exit(0);
