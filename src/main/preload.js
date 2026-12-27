/** Único puente entre la interfaz y el sistema: una lista cerrada de funciones. */
import { contextBridge, ipcRenderer } from 'electron';

const METHODS = ['scan', 'openProject', 'closeProject', 'list', 'read', 'write', 'mkdir', 'rename', 'copy', 'trash', 'reveal', 'createProject', 'worlds', 'search', 'libsInfo', 'libsCheck', 'libsUpdate', 'external', 'setDirty', 'getSettings', 'setAutoCheck', 'setLang', 'chooseUsersDir', 'claudeState', 'claudeToggle', 'claudeWrite', 'claudeResetKey', 'claudeCopy', 'answer', 'aiState', 'aiConfig', 'aiKey', 'aiModels', 'aiSend', 'aiStop', 'aiApprove', 'aiClear', 'aiUndo', 'plugins', 'pluginInstall', 'pluginCreate', 'pluginEnable', 'pluginCode', 'pluginRemove', 'pluginFolder', 'pluginTool', 'history', 'historyRead', 'searchFiles', 'review', 'debugStart', 'debugStop', 'debugBegin', 'debugBreaks', 'debugCommand', 'logStart', 'logStop', 'logReveal'];
const EVENTS = ['changed', 'index', 'progress', 'claude', 'ask', 'gone', 'ai', 'debug', 'gamelog'];

contextBridge.exposeInMainWorld('funis', {
  // El error viaja como dato: contextBridge no conserva propiedades de Error.
  lang: process.argv.find((x) => x.startsWith('--fac-lang='))?.slice(11) ?? 'es',
  call: (name, ...args) => (METHODS.includes(name) ? ipcRenderer.invoke(name, ...args) : Promise.reject(new Error('Método desconocido'))),
  on: (name, fn) => { if (EVENTS.includes(name)) ipcRenderer.on(name, (_e, data) => fn(data)); },
});
