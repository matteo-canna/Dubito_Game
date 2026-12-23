const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dubitoDesktop', {
  isDesktop: true,
  platform: process.platform,
  getVersion: () => ipcRenderer.invoke('app:getVersion'),
  checkForUpdates: () => ipcRenderer.invoke('app:checkForUpdates'),
  performAutoUpdate: () => ipcRenderer.invoke('app:performAutoUpdate'),
  relaunchApp: () => ipcRenderer.invoke('app:relaunch'),
  onUpdateProgress: (cb) => {
    if (typeof cb !== 'function') return () => {};
    const handler = (_event, payload) => cb(payload);
    ipcRenderer.on('app:updateProgress', handler);
    return () => ipcRenderer.removeListener('app:updateProgress', handler);
  }
});
