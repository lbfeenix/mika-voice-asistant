const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('MikaDesktop', {
  writeClipboard: (payload) => ipcRenderer.invoke('mika:clipboard-write', payload),
  command: (name) => ipcRenderer.invoke('mika:desktop-command', name),
  hit: (interactive) => ipcRenderer.send('mika:desktop-hit', interactive === true),
  setIcon: (variant) => ipcRenderer.send('mika:desktop-icon', variant),
  resize: (edge) => ipcRenderer.send('mika:desktop-resize', edge),
  state: () => ipcRenderer.invoke('mika:desktop-state'),
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('mika:desktop-state', listener);
    return () => ipcRenderer.removeListener('mika:desktop-state', listener);
  },
  onPointer: (callback) => {
    const listener = (_event, point) => callback(point);
    ipcRenderer.on('mika:desktop-pointer', listener);
    return () => ipcRenderer.removeListener('mika:desktop-pointer', listener);
  },
});
