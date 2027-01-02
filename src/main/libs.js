/**
 * Librerías de Minecraft Bedrock: comprobación de versiones, descarga verificada e
 * instalación atómica.
 *
 * Fuentes:
 *  - npm @minecraft/*            API de scripts (.d.ts) y esquemas oficiales de Microsoft
 *  - Mojang/bedrock-samples      Molang, comandos, documentación, datos y recursos vanilla
 *  - Blockception (comunidad)    esquemas JSON usados para validar
 *
 * Nada de lo descargado se ejecuta: son .json, .d.ts y texturas.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { extractZip, bufferSource, readTgz, safeEntryName } from './archive.js';
import { parseJsonc } from '../shared/jsonc.js';
import { createCalibration } from '../shared/calibrate.js';
import { indexFile, needsContent, mergeIndex } from '../shared/indexer.js';
import { componentsOf } from '../shared/apiversion.js';

export const FORMAT = 2;
const HOSTS = new Set([
  'registry.npmjs.org', 'api.github.com', 'codeload.github.com', 'github.com',
  'release-assets.githubusercontent.com', 'objects.githubusercontent.com',
]);
export const MODULES = ['server', 'server-ui', 'server-net', 'server-admin', 'server-gametest', 'server-graphics', 'server-editor', 'common', 'debug-utilities', 'diagnostics', 'math', 'vanilla-data'];
const BC = 'Blockception/Minecraft-bedrock-json-schemas';
const SAMPLES = 'Mojang/bedrock-samples';

/** Partes de bedrock-samples que se guardan. */
const SAMPLE_FILES = /^(metadata\/(molang_modules|command_modules|vanilladata_modules|doc_modules)\/[^/]+\.json|resource_pack\/(blocks|biomes_client|sounds)\.json|resource_pack\/textures\/(terrain_texture|item_texture|flipbook_textures)\.json|resource_pack\/textures\/(blocks|items|entity)\/.+\.(png|tga)|resource_pack\/textures\/((particles?|misc|colormap|environment)\/.+|flame_atlas)\.png|resource_pack\/(models|entity|render_controllers|animations|animation_controllers|attachables|particles|fogs|biomes|lighting|atmospherics|color_grading|shadows|water|point_lights|local_lighting|pbr|cameras)\/.+\.json|resource_pack\/sounds\/(sound_definitions|music_definitions)\.json|behavior_pack\/(entities|items|blocks|biomes|loot_tables|recipes|spawn_rules|trading)\/.+\.json)$/;

/** Cambia el nombre de una carpeta. En Windows el antivirus puede tenerla ocupada un momento tras escribirla: se reintenta. */
export async function renameHeld(a, b, { tries = 8, wait = 250, rename = fsp.rename } = {}) {
  for (let i = 1; ; i++) try { return await rename(a, b); } catch (e) {
    if (i >= tries || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
    await new Promise((r) => setTimeout(r, wait * i));
  }
}

export function createLibs({ fetch, dir, bundled }) {
  let busy = false;

  /** Termina o limpia una actualización que se cortó (apagón, cierre forzado). Solo toca carpetas propias. */
  async function recover() {
    if (busy) return;
    const old = dir + '.old', name = path.basename(dir) + '.new-';
    if (!fs.existsSync(dir) && fs.existsSync(old)) await fsp.rename(old, dir).catch(() => {});
    if (fs.existsSync(dir)) await fsp.rm(old, { recursive: true, force: true }).catch(() => {});
    for (const d of await fsp.readdir(path.dirname(dir)).catch(() => [])) if (d.startsWith(name) && /^[0-9a-f]{8}$/.test(d.slice(name.length))) await fsp.rm(path.join(path.dirname(dir), d), { recursive: true, force: true }).catch(() => {});
  }

  async function get(url, { headers = {}, max = 80 * 1024 * 1024, timeout = 120000 } = {}) {
    const check = (u) => {
      const x = new URL(u);
      if (x.protocol !== 'https:' || !HOSTS.has(x.hostname)) throw new Error('Servidor no permitido: ' + x.hostname);
    };
    check(url);
    try { return await download(url, { headers, max, timeout, check }); } catch (e) {
      if (e.name === 'TimeoutError' || e.name === 'AbortError') throw new Error('El servidor tardó demasiado en responder');
      if (/net::ERR_|fetch failed|ECONN|ENOTFOUND|terminated/.test(e.message)) throw new Error('No hay conexión con ' + new URL(url).hostname);
      throw e;
    }
  }
  async function download(url, { headers, max, timeout, check }) {
    const res = await fetch(url, { headers: { 'User-Agent': 'bedrock-addon-editor', ...headers }, redirect: 'follow', credentials: 'omit', signal: AbortSignal.timeout(timeout) });
    if (res.url) check(res.url);
    if (!res.ok) throw Object.assign(new Error(res.status === 403 || res.status === 429 ? 'GitHub ha limitado las peticiones; inténtalo en una hora' : `Error ${res.status} al descargar ${new URL(url).hostname}`), { status: res.status });
    if (Number(res.headers.get('content-length') ?? 0) > max) throw new Error('Descarga demasiado grande');
    const chunks = [];
    let n = 0;
    for await (const c of res.body) {
      n += c.length;
      if (n > max) throw new Error('Descarga demasiado grande');
      chunks.push(c);
    }
    return { res, buf: Buffer.concat(chunks, n) };
  }
  const getJson = async (url, headers) => JSON.parse((await get(url, { headers })).buf.toString('utf8'));

  const packument = (name) => getJson(`https://registry.npmjs.org/@minecraft%2f${name}`, { Accept: 'application/vnd.npm.install-v1+json' });

  /** Descarga un paquete npm comprobando su SHA-512 publicado. */
  async function npmTarball(info) {
    const { buf } = await get(info.dist.tarball);
    const m = /^sha512-(.+)$/.exec(info.dist.integrity ?? '');
    if (!m) throw new Error('Paquete sin firma SHA-512');
    if (crypto.createHash('sha512').update(buf).digest('base64') !== m[1]) throw new Error('La firma del paquete no coincide: ' + info.name);
    return buf;
  }

  async function latest() {
    const [npm, schemas, release, sha] = await Promise.all([
      Promise.all(MODULES.map(async (m) => [m, await packument(m)])),
      packument('bedrock-schemas'),
      getJson(`https://api.github.com/repos/${SAMPLES}/releases/latest`),
      get(`https://api.github.com/repos/${BC}/commits/main`, { headers: { Accept: 'application/vnd.github.sha' } }).then((r) => r.buf.toString('utf8').trim()),
    ]);
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('Respuesta inesperada de GitHub');
    return { npm: new Map(npm), schemas, release, sha };
  }

  /** "1.18.0-beta" del manifest -> la publicación estable más reciente de esa beta en npm. */
  function resolveVersion(p, v) {
    if (Object.hasOwn(p.versions, v)) return v;
    if (!/^\d+\.\d+\.\d+-beta$/.test(v)) return null;
    const c = Object.keys(p.versions).filter((x) => x.startsWith(v + '.') && x.endsWith('-stable'));
    return c.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop() ?? null;
  }

  const tagsOf = (p) => [...new Set([p['dist-tags'].latest, p['dist-tags'].beta].filter(Boolean))];

  function versionsOf(l) {
    const v = { 'Vanilla (bedrock-samples)': l.release.tag_name, 'Esquemas de Microsoft': l.schemas['dist-tags'].latest, 'Esquemas de validación': l.sha.slice(0, 7) };
    for (const [m, p] of l.npm) v['@minecraft/' + m] = tagsOf(p).join(' · ');
    return v;
  }

  const readMeta = async (d) => {
    try { const m = JSON.parse(await fsp.readFile(path.join(d, 'meta.json'), 'utf8')); return m.format === FORMAT ? m : null; } catch { return null; }
  };

  /** Carpeta activa: la actualizada por el usuario si es válida y no más vieja que la incluida. */
  async function activeDir() {
    const [u, b] = await Promise.all([readMeta(dir), bundled ? readMeta(bundled) : null]);
    if (u && (!b || u.date >= b.date)) return { dir, meta: u };
    if (b) return { dir: bundled, meta: b };
    return { dir, meta: null };
  }

  async function check(wanted = []) {
    const [{ meta }, l] = await Promise.all([activeDir(), latest()]);
    const next = versionsOf(l);
    const changes = Object.entries(next).filter(([k, v]) => meta?.versions?.[k] !== v).map(([name, to]) => ({ name, from: meta?.versions?.[name] ?? '—', to }));
    for (const w of wanted) {
      const p = l.npm.get(w.name);
      const v = p && resolveVersion(p, w.version);
      if (v && !meta?.types?.[w.name]?.includes(v)) changes.push({ name: '@minecraft/' + w.name, from: 'usada por tus packs', to: w.version });
    }
    return { changes, current: meta };
  }

  /** @param {{name:string,version:string}[]} wanted versiones exactas usadas por los manifests del usuario */
  async function update(wanted = [], progress = () => {}) {
    if (busy) throw new Error('Ya hay una actualización en curso');
    busy = true;
    const tmp = dir + '.new-' + crypto.randomBytes(4).toString('hex');
    const put = async (rel, data) => {
      if (!safeEntryName(rel)) throw new Error('Ruta no permitida: ' + rel);
      const p = path.join(tmp, rel);
      await fsp.mkdir(path.dirname(p), { recursive: true });
      await fsp.writeFile(p, data);
    };
    try {
      progress('Consultando las versiones más recientes…', 0.01);
      const l = await latest();
      const types = {};

      const jobs = [];
      for (const [m, p] of l.npm) {
        const vs = new Set(tagsOf(p));
        for (const w of wanted) { const v = w.name === m && resolveVersion(p, w.version); if (v) vs.add(v); }
        types[m] = [...vs];
        for (const v of vs) jobs.push([m, v, p.versions[v]]);
      }
      const files = {};
      let done = 0;
      const total = jobs.length;
      await Promise.all(Array.from({ length: 6 }, async () => {
        while (jobs.length) {
          const [m, v, info] = jobs.shift();
          const list = [];
          for await (const e of readTgz(await npmTarball(info))) {
            const rel = e.name.split('/').slice(1).join('/');
            if (!/\.d\.ts$/.test(rel) && rel !== 'package.json') continue;
            await put(`types/${m}/${v}/${rel}`, e.data);
            list.push(rel);
          }
          (files[m] ??= {})[v] = list;
          progress(`API de scripts: @minecraft/${m} ${v}`, 0.03 + 0.12 * (++done / total));
        }
      }));
      await put('types/index.json', JSON.stringify({ tags: Object.fromEntries([...l.npm].map(([m, p]) => [m, { latest: p['dist-tags'].latest, beta: p['dist-tags'].beta ?? null }])), files }));

      progress('Esquemas oficiales de Microsoft…', 0.18);
      const ms = l.schemas.versions[l.schemas['dist-tags'].latest];
      for await (const e of readTgz(await npmTarball(ms))) {
        const rel = e.name.split('/').slice(1).join('/');
        if (!rel.startsWith('schemas/') || !rel.endsWith('.json')) continue;
        const s = JSON.parse(e.data.toString('utf8'));
        delete s.$id; // su $id rompe las referencias relativas
        await put('schemas/ms/' + rel.slice(8), JSON.stringify(s));
      }

      progress('Esquemas de validación…', 0.25);
      const zip = (await get(`https://codeload.github.com/${BC}/zip/${l.sha}`)).buf;
      await extractZip(bufferSource(zip), (n) => /^[^/]+\/(behavior|resource|general|language|skinpacks)\/.+\.json$/.test(n), async (name, data) => {
        const s = JSON.parse(data.toString('utf8'));
        delete s.$id;
        await put('schemas/bc/' + name.split('/').slice(1).join('/'), JSON.stringify(s));
      });
      await mergeLegacyComponents(tmp);

      progress('Recursos vanilla de Mojang…', 0.3);
      const asset = l.release.assets.find((a) => /-full\.zip$/.test(a.name));
      if (!asset) throw new Error('La última versión de bedrock-samples no trae el paquete completo');
      const vanilla = [];
      const ids = { BP: new Map(), RP: new Map() };
      const calibration = createCalibration();
      await extractZip(rangeSource(asset.browser_download_url, asset.size), (n) => SAMPLE_FILES.test(n), async (name, data) => {
        if (/metadata\//.test(name) || /textures\/\w+\.json$/.test(name) || /resource_pack\/\w+\.json$/.test(name)) data = Buffer.from(JSON.stringify(parseJsonc(data.toString('utf8'))));
        if (!name.startsWith('metadata/')) {
          vanilla.push(name);
          const kind = name.startsWith('behavior_pack/') ? 'BP' : 'RP', rel = name.slice(14);
          ids[kind].set(rel, indexFile(kind, rel, needsContent(rel) ? data.toString('utf8') : null));
          if (rel.endsWith('.json')) { try { calibration.addVanilla(kind, rel, parseJsonc(data.toString('utf8'))); } catch { /* ejemplo vanilla no válido */ } }
        }
        await put('vanilla/' + name, data);
      }, (f) => progress('Recursos vanilla de Mojang…', 0.3 + 0.62 * f));
      vanilla.sort();
      await put('vanilla/index.json', JSON.stringify(vanilla));

      await put('vanilla/ids.json', JSON.stringify(mergeIndex(Object.entries(ids))));

      calibration.addMicrosoft((p) => { try { return JSON.parse(fs.readFileSync(path.join(tmp, 'schemas/ms', p), 'utf8')); } catch { return null; } });
      await put('schemas/known.json', JSON.stringify(calibration));

      progress('Comprobando la instalación…', 0.95);
      await validate(tmp);
      const meta = { format: FORMAT, date: new Date().toISOString(), versions: versionsOf(l), types, minecraft: l.release.tag_name.replace(/^v/, '') };
      await put('meta.json', JSON.stringify(meta, null, 2));

      const old = dir + '.old';
      await fsp.rm(old, { recursive: true, force: true });
      if (fs.existsSync(dir)) await renameHeld(dir, old);
      try { await renameHeld(tmp, dir); } catch (e) {
        if (fs.existsSync(old)) await renameHeld(old, dir);
        throw e;
      }
      await fsp.rm(old, { recursive: true, force: true }).catch(() => {});
      progress('Librerías actualizadas', 1);
      return meta;
    } finally {
      busy = false;
      await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
    }
  }

  /** Lectura parcial por HTTP Range con reintentos. */
  function rangeSource(url, size) {
    return {
      size,
      async read(offset, length) {
        for (let attempt = 0; ; attempt++) {
          try {
            const { res, buf } = await get(url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` }, max: length });
            if (res.status !== 206 || buf.length !== length) throw new Error('El servidor no permite descargas parciales');
            return buf;
          } catch (e) {
            if (attempt >= 3 || e.status === 404) throw e;
            await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
          }
        }
      },
    };
  }

  /**
   * Componentes que existían en una versión del juego, sacados de los esquemas que Microsoft publicó para ella.
   * Solo se descarga si download es verdadero. @returns {{ then, now } | { ask: true } | null} null: no hay datos oficiales
   */
  async function components(version, download) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) return null;
    const own = await activeDir(), root = path.join(own.dir, 'schemas', 'ms', 'bp'), extra = path.join(path.dirname(dir), 'versiones'), file = path.join(extra, `componentes-${version}.json`);
    if (!own.meta) return null;
    const read = async () => { const out = []; for (const f of await fsp.readdir(root, { recursive: true }).catch(() => [])) if (/^(entities|items|blocks|biomes)[\\/].+\.json$/.test(f)) out.push(['bp/' + f.replaceAll('\\', '/'), JSON.parse(await fsp.readFile(path.join(root, f), 'utf8'))]); return componentsOf(out); };
    const saved = await fsp.readFile(file, 'utf8').then(JSON.parse).catch(() => null);
    if (saved) return saved.none ? null : { then: saved, now: await read() };
    if (!download) return { ask: true };
    const p = await packument('bedrock-schemas'), v = Object.hasOwn(p.versions, version) ? version : null, put = async (d) => { await fsp.mkdir(extra, { recursive: true }); await fsp.writeFile(file + '.tmp', JSON.stringify(d)); await fsp.rename(file + '.tmp', file); };
    if (!v) return null;
    const list = [];
    for await (const e of readTgz(await npmTarball(p.versions[v]))) { const rel = e.name.split('/').slice(1).join('/'); if (/^schemas\/bp\/(entities|items|blocks|biomes)\/.+\.json$/.test(rel)) list.push([rel.slice(8), JSON.parse(e.data.toString('utf8'))]); }
    const then = componentsOf(list);
    if (!Object.keys(then).length) throw new Error('Los datos de esa versión no tienen el formato esperado');
    await put(then);
    return { then, now: await read() };
  }

  return { check, update, activeDir, recover, components };
}

/** Localiza el objeto "properties" con más claves minecraft:* del esquema. */
function componentMap(schema) {
  let best = null, n = 0;
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (o.properties && !Array.isArray(o)) {
      const k = Object.keys(o.properties).filter((x) => x.startsWith('minecraft:')).length;
      if (k > n) { n = k; best = o.properties; }
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(schema);
  return best ?? {};
}

/**
 * El esquema de validación solo conoce los componentes de la última versión. Se añaden los
 * que Microsoft sigue documentando para format_version anteriores, para no marcarlos como error.
 */
async function mergeLegacyComponents(root) {
  const bcFile = path.join(root, 'schemas/bc/behavior/entities/entities.json');
  const msFile = path.join(root, 'schemas/ms/bp/entities/entity_entity_component_definitions.schema.json');
  if (!fs.existsSync(bcFile) || !fs.existsSync(msFile)) return;
  const bc = JSON.parse(await fsp.readFile(bcFile, 'utf8'));
  const to = componentMap(bc), from = componentMap(JSON.parse(await fsp.readFile(msFile, 'utf8')));
  for (const [k, v] of Object.entries(from)) {
    if (!k.startsWith('minecraft:') || Object.hasOwn(to, k)) continue;
    to[k] = { title: v.title ?? k, description: (v.description ?? '') + '\n\nSolo disponible según la format_version.' };
  }
  await fsp.writeFile(bcFile, JSON.stringify(bc));
}

/** Evita activar una descarga incompleta. */
async function validate(root) {
  const need = [
    'types/index.json', 'schemas/bc/behavior/entities/entities.json', 'schemas/bc/resource/entity/entity.json',
    'schemas/ms/bp/entities/index.schema.json', 'schemas/known.json', 'vanilla/ids.json', 'vanilla/metadata/molang_modules/mojang-molang-queries.json',
    'vanilla/metadata/command_modules/mojang-commands.json', 'vanilla/metadata/vanilladata_modules/mojang-blocks.json',
    'vanilla/resource_pack/blocks.json', 'vanilla/resource_pack/textures/terrain_texture.json',
  ];
  for (const f of need) {
    try { JSON.parse(await fsp.readFile(path.join(root, f), 'utf8')); } catch { throw new Error('La descarga está incompleta (' + f + '). Se conservan las librerías anteriores.'); }
  }
}
