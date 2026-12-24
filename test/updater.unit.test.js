import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { verdict } from './mac/ready.mjs';
import { APP_VERSION, APP_VERSION_LABEL } from '../shared/constants.js';

const { createUpdater, compareVersions, displayVersion } = createRequire(import.meta.url)('../electron/updater.cjs');
const json = (file) => JSON.parse(fs.readFileSync(new URL(`../${file}`, import.meta.url)));
const REPO = 'https://github.com/matteo-canna/Dubito_Game';

test('Every file announces the same version', () => {
  const lock = json('package-lock.json');
  const site = json('client/public/version.json');
  assert.deepEqual([json('package.json').version, lock.version, lock.packages[''].version, site.version], Array(4).fill(APP_VERSION));
  assert.deepEqual([site.displayVersion, displayVersion(APP_VERSION)], [APP_VERSION_LABEL, APP_VERSION_LABEL]);
  assert.equal(compareVersions('v2.10.0', '2.9.9'), 1);
  assert.equal(compareVersions('2.1', '2.1.0'), 0);
});

/** Una finta app installata, una finta release e un finto Mac. */
function setup(t, { asset = {}, assets, system = '15.0', body = 'pacchetto', broken = false, repo = REPO, name = 'Dubito.app' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dubito-test-'));
  const bundle = path.join(dir, name);
  const write = (root, text) => {
    fs.mkdirSync(path.join(root, 'Contents', 'MacOS'), { recursive: true });
    fs.writeFileSync(path.join(root, 'Contents', 'MacOS', 'Dubito'), text);
  };
  write(bundle, 'vecchia');
  const url = `${repo}/releases/download/v9.0.0/Dubito-9.0.0-mac.zip`;
  const digest = `sha256:${createHash('sha256').update('pacchetto').digest('hex')}`;
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (address) => {
    calls.push(String(address));
    return address === url ? new Response(body) : Response.json({ tag_name: 'v9.0.0', html_url: REPO, assets: assets || [{ name: 'Dubito-9.0.0-mac.zip', browser_download_url: url, digest, ...asset }] });
  });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const opened = [];
  const relaunched = [];
  const updater = createUpdater({
    version: '2.0.0',
    exePath: path.join(bundle, 'Contents', 'MacOS', 'Dubito'),
    rootDir: dir,
    openPage: (page) => opened.push(page),
    relaunch: () => relaunched.push(true),
    tools: {
      extract: async (_zip, out) => { if (!broken) write(path.join(out, 'Dubito.app'), 'nuova'); },
      minimumSystem: async () => '13.0',
      system: () => system
    }
  });
  return { updater, calls, opened, relaunched, url, dir, installed: () => fs.readFileSync(path.join(bundle, 'Contents', 'MacOS', 'Dubito'), 'utf8') };
}

test('The Mac app downloads in the background and changes only when it quits', async (t) => {
  const s = setup(t);
  assert.deepEqual(await s.updater.check(), { updateAvailable: true, latestDisplay: 'v 9.0' });
  const [first, second] = await Promise.all([s.updater.prepare(), s.updater.prepare()]);
  assert.ok(first.ready && second.ready);
  assert.equal(s.calls.filter((c) => c === s.url).length, 1, 'one download even when asked twice');
  assert.equal(s.installed(), 'vecchia');
  assert.equal(s.updater.installOnQuit(), true);
  assert.equal(s.installed(), 'nuova');
  assert.deepEqual(fs.readdirSync(s.dir), ['Dubito.app']);
  assert.equal(s.updater.installOnQuit(), false);
});

test('Renaming the repo again does not stop the updates', async (t) => {
  const s = setup(t, { repo: 'https://github.com/matteo-canna/Nome-Nuovo' });
  assert.equal((await s.updater.check()).updateAvailable, true);
  assert.ok((await s.updater.prepare()).ready);
});

test('Closing turns the old name into the new one, unless someone chose it or took it', async (t) => {
  const old = setup(t, { name: 'Liar\'s Bar.app' });
  assert.ok((await old.updater.prepare()).ready);
  old.updater.installOnQuit();
  assert.equal(old.updater.renameOnQuit(), true);
  assert.deepEqual(fs.readdirSync(old.dir), ['Dubito!.app']);
  assert.equal(fs.readFileSync(path.join(old.dir, 'Dubito!.app', 'Contents', 'MacOS', 'Dubito'), 'utf8'), 'nuova');
  assert.equal(old.updater.renameOnQuit(), false, 'nothing left to rename');

  const chosen = setup(t, { name: 'Il mio gioco.app' });
  assert.equal(chosen.updater.renameOnQuit(), false);
  assert.deepEqual(fs.readdirSync(chosen.dir), ['Il mio gioco.app']);

  const taken = setup(t, { name: 'Liar\'s Bar.app' });
  fs.mkdirSync(path.join(taken.dir, 'Dubito!.app'));
  assert.equal(taken.updater.renameOnQuit(), false);
  assert.equal(taken.installed(), 'vecchia');
});

test('The Mac package keeps the programs that older versions restart after updating', async (t) => {
  const { build } = json('package.json');
  assert.deepEqual([build.productName, build.mac.executableName, build.appId], ['Dubito!', 'Liar\'s Bar', 'com.matteocanna.liarsbar']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dubito-pack-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const frameworks = path.join(dir, 'Liar\'s Bar.app', 'Contents', 'Frameworks');
  const helper = (name) => path.join(frameworks, `${name}.app`, 'Contents');
  fs.mkdirSync(path.join(helper('Dubito! Helper'), 'MacOS'), { recursive: true });
  fs.writeFileSync(path.join(helper('Dubito! Helper'), 'MacOS', 'Dubito! Helper'), 'programma');
  fs.writeFileSync(path.join(helper('Dubito! Helper'), 'Info.plist'), '<key>CFBundleExecutable</key>\n<string>Dubito! Helper</string>');
  const { default: afterPack } = await import(new URL(`../${build.afterPack}`, import.meta.url));
  const context = { appOutDir: dir, electronPlatformName: 'darwin', packager: { appInfo: { sanitizedProductName: 'Dubito!', productFilename: 'Liar\'s Bar' } } };
  await afterPack(context);
  await afterPack(context);
  assert.equal(fs.readFileSync(path.join(helper('Liar\'s Bar Helper'), 'MacOS', 'Liar\'s Bar Helper'), 'utf8'), 'programma');
  assert.match(fs.readFileSync(path.join(helper('Liar\'s Bar Helper'), 'Info.plist'), 'utf8'), /<string>Liar's Bar Helper</);
  assert.ok(fs.existsSync(path.join(helper('Dubito! Helper'), 'MacOS', 'Dubito! Helper')));
});

test('Pressing the notice installs and restarts at once', async (t) => {
  const s = setup(t);
  assert.deepEqual(await s.updater.perform(), { ok: true, restarting: true });
  assert.equal(s.installed(), 'nuova');
  await new Promise((done) => setTimeout(done, 500));
  assert.equal(s.relaunched.length, 1);
});

test('A bad package never replaces the app in use', async (t) => {
  for (const [why, options] of Object.entries({
    'damaged download': { body: 'altro' },
    'macOS too old': { system: '12.7' },
    'no app inside': { broken: true },
    'package from elsewhere': { asset: { browser_download_url: 'https://example.com/Dubito-mac.zip' } },
    'package from another account': { repo: 'https://github.com/altri/Dubito_Game' },
    'release without a package': { assets: [] }
  })) {
    await t.test(why, async (sub) => {
      const s = setup(sub, options);
      assert.equal((await s.updater.prepare()).ready, false);
      assert.equal((await s.updater.perform()).ok, false);
      assert.equal(s.updater.installOnQuit(), false);
      assert.equal(s.installed(), 'vecchia');
    });
  }
});

test('A Mac release needs the Intel check and tolerates only an Apple check that never started', () => {
  const job = (os, conclusion, ran = true) => ({ name: `update (${os})`, conclusion, runner_name: ran ? 'runner' : '', steps: ran ? [{}] : [] });
  const ok = (intel, apple) => verdict([intel && job('macos-15-intel', ...intel), apple && job('macos-latest', ...apple)].filter(Boolean)).ok;
  assert.equal(ok(['success'], ['success']), true);
  assert.equal(ok(['success'], ['cancelled', false]), true);
  assert.equal(ok(['success'], ['failure']), false);
  assert.equal(ok(['success'], ['cancelled']), false, 'stopped half way is not a missing Mac');
  assert.equal(ok(['success'], null), false);
  assert.equal(ok(['cancelled', false], ['success']), false);
  assert.equal(ok(['failure'], ['success']), false);
});
