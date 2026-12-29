/** Ventana de ayuda (F1) y la guía «Mi primer addon», que mira lo que pasa en el proyecto para pasar de paso. */
import { h, api, button, dialog, fillWith, fail, listen, state, toast, confirmBox } from './core.js';
import { comboText } from './keys.js';
import { topics, findTopics, topicFor } from '../shared/help.js';
import { STEPS, begin, restore, advance } from '../shared/firstaddon.js';

export async function helpDialog(where, go) {
  const list = topics((id) => comboText(id) || '—'); let cur = topicFor(list, where), q = '';
  const to = await dialog('Ayuda', (close) => {
    const nav = h('div.helpnav'), page = h('div.helppage', { tabindex: 0, 'aria-live': 'polite' });
    const draw = () => {
      const l = findTopics(list, q); if (!l.some((t) => t.id === cur)) cur = l[0]?.id ?? cur; const t = l.find((x) => x.id === cur);
      fillWith(nav, l.map((x) => h('button', { type: 'button', 'aria-current': String(x.id === cur), onclick: () => { cur = x.id; draw(); nav.querySelector('[aria-current=true]')?.focus(); } }, x.title)));
      fillWith(page, t ? [h('h3', {}, t.title), t.lines.map((x) => h('p', {}, x)), t.go && button(t.act, () => close(t.go), { ic: 'chevron', cls: 'primary' })] : h('p.empty', {}, 'Nada coincide. Prueba con otra palabra.'));
    };
    draw();
    return h('div.help', {}, h('input', { type: 'search', placeholder: 'Buscar en la ayuda', 'aria-label': 'Buscar en la ayuda', autofocus: true, oninput: (e) => { q = e.target.value; draw(); } }), h('div.helpcols', {}, nav, page), h('p.hint', {}, h('button.link', { type: 'button', onclick: () => api('external', 'https://github.com/Neoferi/funis-addon-creator/blob/main/docs/MANUAL.md').catch(fail) }, 'Manual completo (en español)')));
  }, { wide: true });
  if (to) await go(to);
}

const KEY = 'firstAddon';
/** La tarjeta de la guía. go(id) abre lo que pide cada paso. */
export function coach(go) {
  const el = h('section.coach', { hidden: true, role: 'region', 'aria-label': 'Mi primer addon' }); document.body.append(el); let s = null, pid = null, last = '';
  const bp = () => state.project?.bp, files = () => state.files.get(bp()?.id)?.files ?? [];
  const keep = () => { try { if (s) localStorage.setItem(KEY, JSON.stringify({ ...s, pid })); else localStorage.removeItem(KEY); } catch { /* solo esta sesión */ } };
  function draw() {
    el.hidden = !s || !bp() || bp().id !== pid; if (el.hidden) return;
    const step = STEPS[s.step];
    fillWith(el, h('header', {}, h('strong', {}, s.done ? '¡Tu primer addon está hecho!' : step.title), h('span.grow'), !s.done && h('small', {}, `${s.step + 1} de ${STEPS.length}`), button('', () => stop(), { ic: 'close', cls: 'ghost small', title: 'Cerrar la guía' })),
      h('progress', { max: STEPS.length, value: s.done ? STEPS.length : s.step, 'aria-label': 'Avance de la guía' }),
      h('p', { role: 'status' }, s.done ? 'Prueba ahora a darle un modelo propio, una animación o un ataque. La ayuda (F1) explica cada parte.' : step.text),
      h('footer', {}, s.done ? button('Terminar', () => stop(true), { cls: 'primary' }) : [step.go && button(step.act, () => go(step.go, s.entity), { cls: 'primary', ic: 'chevron' }), button(step.go ? 'Saltar' : 'Ya la he visto', () => move({ skip: true }), { cls: step.go ? 'ghost' : 'primary' })]));
  }
  function move(ev) { if (!s || bp()?.id !== pid) return; const n = advance(s, ev); if (n === s) return; const skipped = ev.skip; s = n; keep(); draw(); if (!skipped && !s.done) toast('Hecho. Siguiente paso de la guía.', 'info', 2500); }
  async function stop(sure) { if (!sure && !s?.done && !(await confirmBox('Cerrar la guía', 'Puedes volver a empezarla desde la ayuda.', 'Cerrar la guía'))) return; s = null; keep(); draw(); }
  listen('files', (id) => { if (id === bp()?.id) move({ files: files() }); }); listen('fsChange', ({ id }) => { if (id === bp()?.id) move({ files: files() }); });
  listen('saved', ({ rel }) => move({ saved: rel })); listen('checked', (n) => move({ checked: n })); listen('projectClosed', () => { el.hidden = true; });
  return {
    start() { if (!bp()) throw new Error('La guía necesita un proyecto con paquete de comportamiento'); pid = bp().id; s = begin(files()); keep(); draw(); el.querySelector('button.primary')?.focus(); },
    /** Al abrir un proyecto sigue donde se quedó. */
    resume() { let v = null; try { v = JSON.parse(localStorage.getItem(KEY)); } catch { /* sin guía guardada */ } last = typeof v?.pid === 'string' ? v.pid : ''; s = last && last === bp()?.id ? restore(v) : null; pid = last; draw(); if (s) move({ files: files() }); },
  };
}
