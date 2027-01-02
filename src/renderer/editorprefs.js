/** Preferencias del editor de código. Se recuerdan en este equipo y se aplican al momento. */
import { emit } from './core.js';
import { cleanEditor } from '../shared/editorprefs.js';
const read = () => { try { return JSON.parse(localStorage.getItem('editor') ?? '{}'); } catch { return {}; } };
export const edPrefs = cleanEditor(read());
export function setEdPref(k, v) { Object.assign(edPrefs, cleanEditor({ ...edPrefs, [k]: v })); try { localStorage.setItem('editor', JSON.stringify(edPrefs)); } catch { /* solo esta sesión */ } emit('editorPrefs', edPrefs); }
