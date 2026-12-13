const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sbPrint', {
  listPrinters: () => ipcRenderer.invoke('sb:list-printers'),
  printLabels: (opts) => ipcRenderer.invoke('sb:print-labels', opts),
  printZpl: (opts) => ipcRenderer.invoke('sb:print-zpl', opts)
});

contextBridge.exposeInMainWorld('sbBackup', {
  auto: (json, tag) => ipcRenderer.invoke('sb:backup-auto', { json, tag }),
  info: () => ipcRenderer.invoke('sb:backup-info'),
  save: (json, name) => ipcRenderer.invoke('sb:backup-save', { json, name }),
  open: () => ipcRenderer.invoke('sb:backup-open'),
  chooseFolder: () => ipcRenderer.invoke('sb:backup-choose-folder'),
  openFolder: () => ipcRenderer.invoke('sb:backup-open-folder')
});

contextBridge.exposeInMainWorld('sbLicense', {
  api: (action, params) => ipcRenderer.invoke('sb:license-api', { action, params }),
  load: () => ipcRenderer.invoke('sb:license-file', { op: 'get' }),
  save: (data) => ipcRenderer.invoke('sb:license-file', { op: 'set', data }),
  openExternal: (url) => ipcRenderer.invoke('sb:open-external', url)
});

contextBridge.exposeInMainWorld('sbApp', {
  info: () => ipcRenderer.invoke('sb:app-info'),
  checkUpdates: () => ipcRenderer.invoke('sb:check-updates')
});

contextBridge.exposeInMainWorld('sbLive', {
  start: (opts) => ipcRenderer.invoke('sb:live-start', opts),
  stop: () => ipcRenderer.invoke('sb:live-stop'),
  info: () => ipcRenderer.invoke('sb:live-info'),
  push: (snap) => ipcRenderer.send('sb:live-push', snap)
});
