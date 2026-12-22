const { app, BrowserWindow, session, shell, Menu } = require('electron');
const path = require('node:path');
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

let mainWindow = null;
let serverInstance = null;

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
    backgroundColor: '#0b0807',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 14 },
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  mainWindow.loadURL(url);

  // Open external links (like GitHub/docs) in default macOS browser
  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    shell.openExternal(targetUrl);
    return { action: 'deny' };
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
