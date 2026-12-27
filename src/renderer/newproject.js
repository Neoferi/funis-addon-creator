/** Formulario «Crear proyecto»: packs, experimentos, archivos iniciales y datos. */
import { h, api, button, icon, dialog, lib, fail, toast, packLabel } from './core.js';
import { PACKS, EXPERIMENTS, FILES, targets, checkProject } from '../shared/project.js';

/** Convierte cualquier imagen en un PNG cuadrado de hasta 256 px. */
async function squarePng(file) {
  const img = await createImageBitmap(file), side = Math.min(img.width, img.height), n = Math.min(256, side);
  if (!side) throw new Error('imagen vacía');
  const c = h('canvas', { width: n, height: n }), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, n, n);
  img.close();
  return new Uint8Array(await (await new Promise((y) => c.toBlob(y, 'image/png'))).arrayBuffer());
}

/** @returns {Promise<string|null>} id del proyecto creado */
export async function newProject({ users, user }) {
  const [meta, types, worlds] = await Promise.all([lib('meta.json').catch(() => null), lib('types/index.json').catch(() => null), api('worlds').catch(() => [])]);
  const versions = targets(meta, types);
  const on = { packs: new Set(['BP', 'RP']), experiments: new Set(), files: new Set(FILES.filter((f) => f.on).map((f) => f.id)) };
  const opt = { rpInBp: true, bpInRp: true, direct: false, bds: false };
  let png = null, typedNs = false;

  const id = await dialog('Crear proyecto', (close) => {
    const err = h('p.error', { role: 'alert' });
    const toggles = [];
    /** Tarjeta que se activa o desactiva. enabled() indica si su pack está activo. */
    const card = (group, x, { sub, enabled = () => true, extra } = {}) => {
      const mark = h('span.mark'), b = h('button.optmain', { type: 'button', role: 'switch', onclick: () => { const s = on[group]; if (!s.delete(x.id)) s.add(x.id); sync(); } },
        h('strong', {}, h('span', { style: { color: x.color ?? '' } }, icon(x.ic ?? 'file', 18)), x.label ?? x.path.split('/').pop()), sub && h('small', {}, sub), mark, h('p', {}, x.desc));
      const el = h('div.opt', {}, b, extra);
      toggles.push(() => {
        const can = enabled(), a = can && on[group].has(x.id);
        b.disabled = !can; b.setAttribute('aria-checked', String(a)); el.classList.toggle('on', a);
        mark.replaceChildren(icon(a ? 'check' : 'close', 13), can ? (a ? 'Activo' : 'Inactivo') : `Necesita el ${sub?.toLowerCase() ?? 'pack'}`);
        if (extra) extra.hidden = !a;
      });
      return el;
    };
    const check = (key, label, hint) => { const i = h('input', { type: 'checkbox', role: 'switch', checked: opt[key], onchange: () => { opt[key] = i.checked; sync(); } }); return h('label.check', { title: hint }, i, h('span', {}, label)); };
    const link = (key, label) => { const el = check(key, label); toggles.push(() => { el.classList.toggle('off', !(on.packs.has('BP') && on.packs.has('RP'))); el.querySelector('input').disabled = el.classList.contains('off'); }); return h('div.optextra', {}, el); };
    const world = h('select', {}, h('option', { value: '' }, 'Sin mundo (lo añado después)'), worlds.map((w) => h('option', { value: w.id }, w.name)));
    const extras = { BP: link('bpInRp', 'Registrar como dependencia del resource pack'), RP: link('rpInBp', 'Registrar como dependencia del behavior pack'), WT: h('div.optextra', {}, h('label.field', {}, 'Copiar este mundo', world)) };
    const expHint = h('p.hint');
    toggles.push(() => {
      const list = EXPERIMENTS.filter((e) => e.key && (on.experiments.has(e.id) || (e.id === 'beta' && opt.bds))).map((e) => `«${e.label}»`);
      expHint.textContent = !list.length ? 'Los experimentos también se activan en los ajustes de cada mundo.' : on.packs.has('WT') && world.value ? 'Se activarán en la copia del mundo elegido.' : `Recuerda activar en tu mundo de pruebas: ${list.join(', ')}.`;
    });
    world.addEventListener('change', () => sync());

    const name = h('input', { value: '', placeholder: 'Mi addon', spellcheck: false, maxLength: 60, autofocus: true, oninput: () => { if (!typedNs) ns.value = name.value.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '').slice(0, 24); } });
    const desc = h('input', { maxLength: 500, oninput: () => { count.textContent = desc.value.length + ' / 500'; } }), count = h('small.count', {}, '0 / 500');
    const ns = h('input', { placeholder: 'miaddon', spellcheck: false, maxLength: 32, oninput: () => { typedNs = true; } }), author = h('input', { value: localStorage.getItem('author') ?? '', maxLength: 80, spellcheck: false });
    const target = h('select', {}, versions.map((v) => h('option', {}, v.v))), who = h('select', {}, users.map((u) => h('option', { selected: u === user }, u)));
    const pic = h('img', { src: './icon.png', alt: '', width: 40, height: 40 }), picName = h('span', {}, 'Elegir imagen (opcional)');
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true, onchange: async () => {
      const f = file.files[0];
      if (!f) return;
      try { png = await squarePng(f); if (pic.src.startsWith('blob:')) URL.revokeObjectURL(pic.src); pic.src = URL.createObjectURL(new Blob([png])); picName.textContent = f.name; } catch { fail(new Error('Esa imagen no se puede leer')); }
    } });
    const fields = { name, namespace: ns, description: desc, author, target, user: who, world };

    const go = async (e) => {
      e.preventDefault();
      const o = { name: name.value.trim(), description: desc.value.trim(), namespace: ns.value, author: author.value.trim(), target: target.value, user: who.value, packs: [...on.packs], experiments: [...on.experiments], files: [...on.files], world: world.value || null, icon: png, ...opt };
      const bad = checkProject(o);
      err.textContent = bad?.message ?? '';
      for (const [k, f] of Object.entries(fields)) f.setAttribute('aria-invalid', String(bad?.field === k));
      if (bad) { fields[bad.field]?.focus(); return; }
      submit.disabled = true;
      try { const r = await api('createProject', o); localStorage.setItem('author', o.author); close(r); } catch (x) { err.textContent = x.message; } finally { submit.disabled = false; }
    };
    const submit = h('button.btn.primary', { type: 'submit' }, icon('plus'), h('span', {}, 'Crear'));
    const sync = () => toggles.forEach((f) => f());
    const body = h('form.create', { onsubmit: go, oninput: (e) => { err.textContent = ''; e.target.removeAttribute('aria-invalid'); } },
      h('div.opts', {}, PACKS.map((p) => card('packs', p, { extra: extras[p.id] }))),
      h('details.fold', { open: true }, h('summary', {}, 'Funciones experimentales'), h('div.opts', {}, EXPERIMENTS.map((x) => card('experiments', x))), expHint),
      h('details.fold', { open: true }, h('summary', {}, 'Archivos iniciales'), h('div.opts', {}, FILES.map((f) => card('files', f, { sub: packLabel(f.pack), enabled: () => on.packs.has(f.pack) })))),
      h('div.formgrid', {},
        h('div.field', {}, 'Icono del proyecto', button('', () => file.click(), { cls: 'iconpick', 'aria-label': 'Elegir icono' }), file), h('label.field.w2', {}, 'Nombre del proyecto', name),
        h('label.field.w3', {}, 'Descripción (opcional)', desc, count),
        h('label.field', {}, 'Prefijo del proyecto', ns), h('label.field', {}, 'Autor (opcional)', author), h('label.field', {}, 'Versión del juego', target),
        users.length > 1 && h('label.field.w3', {}, 'Usuario de Minecraft', who)),
      check('direct', 'Escribir el nombre y la descripción directamente en el manifest', 'Si no, van en texts/*.lang y se pueden traducir'),
      check('bds', 'Preparar para Bedrock Dedicated Server (añade server-net y server-admin, que usan la API beta)'),
      h('footer.sticky', {}, err, button('Cancelar', () => close()), submit));
    body.querySelector('.iconpick').append(pic, picName);
    sync();
    return body;
  }, { wide: 'huge' });
  if (id) toast('Proyecto creado');
  return id ?? null;
}
