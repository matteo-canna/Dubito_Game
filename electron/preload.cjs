const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dubitoDesktop', {
  isDesktop: true,
  platform: process.platform,
  getVersion: () => ipcRenderer.invoke('app:getVersion'),
  checkForUpdates: () => ipcRenderer.invoke('app:checkForUpdates'),
  prepareUpdate: () => ipcRenderer.invoke('app:prepareUpdate'),
  performAutoUpdate: () => ipcRenderer.invoke('app:performAutoUpdate')
});
