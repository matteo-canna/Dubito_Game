const { app, BrowserWindow, dialog, session, shell, Menu, ipcMain } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createUpdater, displayVersion } = require('./updater.cjs');
const { createTunnel } = require('./tunnel.cjs');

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

let mainWindow = null;
let serverInstance = null;
let closeAnyway = false;

function openExternalSafely(url) {
  try {
    if (new URL(url).protocol === 'https:') shell.openExternal(url);
  } catch { /* indirizzo non valido: non si apre nulla */ }
}

const updater = createUpdater({
  version: app.getVersion(),
  exePath: app.getPath('exe'),
  rootDir: path.resolve(__dirname, '..'),
  openPage: openExternalSafely,
  relaunch: () => {
    app.relaunch();
    app.exit(0);
  }
});

const tunnel = createTunnel({
  dir: path.join(app.getPath('userData'), 'collegamento'),
  onDown: () => mainWindow?.webContents.send('tunnel:down')
});
// anche il riavvio dopo un aggiornamento passa da qui: il collegamento non deve restare acceso da solo
process.on('exit', () => tunnel.close());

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

  // Il gioco degli altri gira su questo Mac: prima di chiudere si chiede
  mainWindow.on('close', (event) => {
    const guests = closeAnyway ? 0 : serverInstance.guests();
    if (!guests) return;
    event.preventDefault();
    dialog.showMessageBox(mainWindow, {
      type: 'warning',
      message: 'Chiudere il gioco?',
      detail: `${guests === 1 ? 'C’è un’altra persona collegata' : `Ci sono altre ${guests} persone collegate`} a questo Mac: se chiudi, la partita finisce per tutti.`,
      buttons: ['Continua a giocare', 'Chiudi per tutti'],
      defaultId: 0,
      cancelId: 0
    }).then(({ response }) => {
      if (response !== 1) return;
      closeAnyway = true;
      app.quit();
    });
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

ipcMain.handle('app:getVersion', () => ({ version: app.getVersion(), displayVersion: displayVersion(app.getVersion()) }));
ipcMain.handle('app:checkForUpdates', () => updater.check());
ipcMain.handle('app:prepareUpdate', () => updater.prepare());
ipcMain.handle('app:performAutoUpdate', () => updater.perform());
ipcMain.handle('tunnel:open', () => tunnel.open(serverInstance.port));
app.on('will-quit', () => {
  updater.installOnQuit();
  updater.renameOnQuit();
});

app.whenReady().then(async () => {
  setupAppMenu();

  // Allow microphone & media permissions for 3D Spatial Voice Chat inside macOS .app
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    if (['media', 'audioCapture', 'clipboard-sanitized-write', 'screen-wake-lock'].includes(permission)) {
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
