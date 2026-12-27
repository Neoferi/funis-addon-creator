/** Único puente entre la interfaz y el sistema: una lista cerrada de funciones. */
import { contextBridge, ipcRenderer } from 'electron';
import { IPC, EVENTS } from '../shared/ipc.js';


contextBridge.exposeInMainWorld('funis', {
  // El error viaja como dato: contextBridge no conserva propiedades de Error.
  lang: process.argv.find((x) => x.startsWith('--fac-lang='))?.slice(11) ?? 'es',
  call: (name, ...args) => (Object.hasOwn(IPC, name) ? ipcRenderer.invoke(name, ...args) : Promise.reject(new Error('Método desconocido'))),
  on: (name, fn) => { if (EVENTS.includes(name)) ipcRenderer.on(name, (_e, data) => fn(data)); },
});
