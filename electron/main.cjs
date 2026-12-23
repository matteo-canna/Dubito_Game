const { app, BrowserWindow, session, shell, Menu, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');

// Force hardware-accelerated Apple Metal WebGL & discrete high-performance GPU (AMD Radeon Pro) on macOS for 60 FPS
if (process.platform === 'darwin') {
  app.commandLine.appendSwitch('force_high_performance_gpu');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('use-angle', 'metal');
  app.commandLine.appendSwitch('enable-features', 'Metal,CanvasOopRasterization');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
}

const REMOTE_VERSION_URL = 'https://matteo-canna.github.io/liars-bar-3d-demo/version.json';
const GITHUB_RELEASES_API = 'https://api.github.com/repos/matteo-canna/liars-bar-3d-demo/releases/latest';

let mainWindow = null;
let serverInstance = null;

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v\s*/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v\s*/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function formatDisplayVersion(ver) {
  const parts = String(ver || '1.0.0').replace(/^v\s*/i, '').split('.');
  const major = parts[0] || '1';
  const minor = parts[1] || '0';
  const patch = Number(parts[2] || 0);
  return patch > 0 ? `v ${major}.${minor}.${patch}` : `v ${major}.${minor}`;
}

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 60000, ...opts }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve({ stdout, stderr });
    });
  });
}

async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/json', 'User-Agent': 'Dubito-macOS-App/1.0' },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function checkRemoteVersion() {
  const currentVersion = app.getVersion() || '1.0.0';
  const currentDisplay = formatDisplayVersion(currentVersion);
  let remoteData = null;

  try {
    const data = await fetchJsonWithTimeout(`${REMOTE_VERSION_URL}?t=${Date.now()}`, 4500);
    if (data && data.version) {
      remoteData = {
        version: String(data.version).replace(/^v\s*/i, ''),
        displayVersion: data.displayVersion || formatDisplayVersion(data.version),
        notes: data.notes || '',
        downloadUrl: data.macZipUrl || data.downloadUrl || null,
        releaseUrl: data.releaseUrl || data.repoUrl || 'https://github.com/matteo-canna/liars-bar-3d-demo'
      };
    }
  } catch {}

  // Also check GitHub Releases for a macOS .zip bundle if available
  try {
    const rel = await fetchJsonWithTimeout(GITHUB_RELEASES_API, 4000);
    if (rel && rel.tag_name) {
      const relVer = String(rel.tag_name).replace(/^v\s*/i, '');
      const macAsset = Array.isArray(rel.assets)
        ? rel.assets.find((a) => /mac|darwin/i.test(a.name) && /\.zip$/i.test(a.name)) ||
          rel.assets.find((a) => /\.zip$/i.test(a.name))
        : null;
      if (!remoteData || compareSemver(relVer, remoteData.version) >= 0) {
        remoteData = {
          version: relVer,
          displayVersion: formatDisplayVersion(relVer),
          notes: rel.body || remoteData?.notes || '',
          downloadUrl: macAsset?.browser_download_url || remoteData?.downloadUrl || null,
          releaseUrl: rel.html_url || 'https://github.com/matteo-canna/liars-bar-3d-demo/releases'
        };
      }
    }
  } catch {}

  if (!remoteData) {
    return {
      ok: false,
      offline: true,
      currentVersion,
      currentDisplay,
      latestVersion: currentVersion,
      latestDisplay: currentDisplay,
      updateAvailable: false
    };
  }

  const updateAvailable = compareSemver(remoteData.version, currentVersion) > 0;
  return {
    ok: true,
    offline: false,
    currentVersion,
    currentDisplay,
    latestVersion: remoteData.version,
    latestDisplay: remoteData.displayVersion,
    notes: remoteData.notes,
    downloadUrl: remoteData.downloadUrl,
    releaseUrl: remoteData.releaseUrl,
    updateAvailable
  };
}

function sendUpdateProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app:updateProgress', payload);
  }
}

/** Si scarica e si installa solo da qui: mai da un indirizzo passato dalla pagina. */
const REPO_URL = 'https://github.com/matteo-canna/liars-bar-3d-demo';
const isRepoUrl = (url) => typeof url === 'string' && (url === REPO_URL || url.startsWith(`${REPO_URL}/`)) && !url.includes('..');

function openExternalSafely(url) {
  try {
    if (new URL(url).protocol === 'https:') shell.openExternal(url);
  } catch { /* indirizzo non valido: non si apre nulla */ }
}

async function performMacAutoUpdate() {
  const updateInfo = await checkRemoteVersion();
  if (!updateInfo.updateAvailable) return { ok: false, message: 'Hai già l’ultima versione.' };

  const emit = (stage, percent, message) => sendUpdateProgress({ stage, percent, message });

  try {
    // Path A: Download macOS .zip asset from GitHub Release, extract with ditto, replace .app & relaunch!
    if (isRepoUrl(updateInfo.downloadUrl) && process.platform === 'darwin') {
      emit('downloading', 15, `Scaricamento ${updateInfo.latestDisplay || 'aggiornamento'}…`);
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dubito-update-'));
      const zipPath = path.join(tmpDir, 'update.zip');
      const extractDir = path.join(tmpDir, 'extracted');
      fs.mkdirSync(extractDir, { recursive: true });

      const res = await fetch(updateInfo.downloadUrl, { headers: { 'User-Agent': 'Dubito-macOS-App/1.0' } });
      if (!res.ok) throw new Error(`Download fallito (HTTP ${res.status})`);
      const total = Number(res.headers.get('content-length') || 0);
      const chunks = [];
      let received = 0;
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(value));
        received += value.length;
        if (total > 0) {
          const pct = Math.min(72, 15 + Math.round((received / total) * 57));
          emit('downloading', pct, `Download aggiornamento… ${Math.round((received / total) * 100)}%`);
        }
      }
      fs.writeFileSync(zipPath, Buffer.concat(chunks));

      emit('extracting', 78, 'Estrazione pacchetto macOS…');
      await execFileAsync('/usr/bin/ditto', ['-xk', zipPath, extractDir]);

      const entries = fs.readdirSync(extractDir);
      const newAppName = entries.find((e) => e.endsWith('.app'));
      if (!newAppName) throw new Error('Pacchetto .app non trovato nell’archivio.');
      const newAppPath = path.join(extractDir, newAppName);

      // Locate current .app bundle if running packaged
      const exePath = app.getPath('exe');
      const appMatch = exePath.match(/^(.*\.app)\/Contents\/MacOS\//);
      if (appMatch) {
        const currentAppPath = appMatch[1];
        const backupPath = `${currentAppPath}.bak`;
        emit('installing', 90, 'Installazione aggiornamento e riavvio…');
        if (fs.existsSync(backupPath)) fs.rmSync(backupPath, { recursive: true, force: true });
        fs.renameSync(currentAppPath, backupPath);
        try {
          fs.renameSync(newAppPath, currentAppPath);
          fs.rmSync(backupPath, { recursive: true, force: true });
        } catch (swapErr) {
          if (!fs.existsSync(currentAppPath) && fs.existsSync(backupPath)) {
            fs.renameSync(backupPath, currentAppPath);
          }
          throw swapErr;
        }
        emit('restarting', 100, 'Riavvio automatico di Dubito!…');
        setTimeout(() => {
          app.relaunch({ execPath: path.join(currentAppPath, 'Contents', 'MacOS', path.basename(exePath)) });
          app.exit(0);
        }, 700);
        return { ok: true, restarting: true };
      }
    }

    // Path B: Running inside a local Git workspace — pull latest main, rebuild dist/ & relaunch!
    const rootDir = path.resolve(__dirname, '..');
    if (fs.existsSync(path.join(rootDir, '.git'))) {
      emit('downloading', 35, 'Sincronizzazione ultima versione da GitHub…');
      await execFileAsync('git', ['pull', '--ff-only', 'origin', 'main'], { cwd: rootDir });
      emit('installing', 78, 'Ricostruzione client aggiornato…');
      await execFileAsync('npm', ['run', 'build'], { cwd: rootDir });
      emit('restarting', 100, 'Riavvio automatico di Dubito!…');
      setTimeout(() => {
        app.relaunch();
        app.exit(0);
      }, 700);
      return { ok: true, restarting: true };
    }

    // Path C: Packaged app without a direct .zip asset — open release page cleanly and continue
    openExternalSafely(isRepoUrl(updateInfo.releaseUrl) ? updateInfo.releaseUrl : REPO_URL);
    return { ok: false, openedBrowser: true, message: 'Aperto il link di aggiornamento su GitHub.' };
  } catch (err) {
    return { ok: false, error: err.message || 'Impossibile completare l’aggiornamento automatico.' };
  }
}

async function bootEmbeddedServer() {
  const serverModuleUrl = pathToFileURL(path.join(__dirname, '..', 'server', 'index.js')).href;
  const { createGameServer } = await import(serverModuleUrl);

  // Try preferred port 3000 first (so friends on Wi-Fi get standard :3000), fallback to any free port
  try {
    const srv = createGameServer(3000);
    return await srv.start();
  } catch {
    const srv = createGameServer(0);
    return await srv.start();
  }
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'Dubito!',
    backgroundColor: '#0a1719',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  mainWindow.loadURL(url);

  // Open external links (like GitHub/docs) in default macOS browser
  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    openExternalSafely(targetUrl);
    return { action: 'deny' };
  });

  // La finestra resta sempre sul gioco: gli altri siti si aprono nel browser
  const home = new URL(url).origin;
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (new URL(targetUrl).origin === home) return;
    event.preventDefault();
    openExternalSafely(targetUrl);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupAppMenu() {
  const template = [
    {
      label: 'Dubito!',
      submenu: [
        { role: 'about', label: 'Informazioni su Dubito!' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit', label: 'Esci da Dubito!' }
      ]
    },
    {
      label: 'Vista',
      submenu: [
        { role: 'reload', label: 'Ricarica Tavolo' },
        { role: 'togglefullscreen', label: 'Schermo Intero' },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Strumenti Sviluppatore' }
      ]
    },
    {
      label: 'Modifica',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle('app:getVersion', () => ({
  version: app.getVersion() || '1.0.0',
  displayVersion: formatDisplayVersion(app.getVersion() || '1.0.0')
}));
ipcMain.handle('app:checkForUpdates', () => checkRemoteVersion());
ipcMain.handle('app:performAutoUpdate', () => performMacAutoUpdate());
ipcMain.handle('app:relaunch', () => {
  app.relaunch();
  app.exit(0);
});

app.whenReady().then(async () => {
  setupAppMenu();

  // Allow microphone & media permissions for 3D Spatial Voice Chat inside macOS .app
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'media' || permission === 'audioCapture' || permission === 'clipboard-sanitized-write') {
      callback(true);
    } else {
      callback(false);
    }
  });

  serverInstance = await bootEmbeddedServer();
  const gameUrl = `http://localhost:${serverInstance.port}/`;
  createWindow(gameUrl);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(gameUrl);
    }
  });
});

app.on('window-all-closed', () => {
  if (serverInstance?.server) {
    try {
      serverInstance.server.close();
    } catch {}
  }
  app.quit();
});
