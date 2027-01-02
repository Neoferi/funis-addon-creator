/** Trabajador de TypeScript con lo que necesita la programación visual: el árbol de bloques y qué se puede usar en cada sitio. */
import { initialize, TypeScriptWorker, ts as services } from '../../node_modules/monaco-editor/esm/vs/language/typescript/ts.worker.js';
import { readBlocks } from '../shared/blockast.js';
import { typesOf } from '../shared/blocktypes.js';

const ts = services.typescript;
class BlockWorker extends TypeScriptWorker {
  kit(file) { const program = this.getLanguageService().getProgram(), sf = program.getSourceFile(file); if (this._kitOf !== program) { this._kitOf = program; this._kit = typesOf(ts, program); } return { program, sf, kit: this._kit }; }
  /** Árbol de bloques de un archivo, con el texto del que sale. bad: primer error de sintaxis. */
  async blocks(file) {
    const { program, sf } = this.kit(file); if (!sf) return null; const d = program.getSyntacticDiagnostics(sf)[0];
    if (d) return { text: sf.text, bad: { at: d.start ?? 0, message: ts.flattenDiagnosticMessageText(d.messageText, '\n') } };
    const body = readBlocks(ts, sf, sf.text.length < 200000 ? program.getTypeChecker() : null); return { text: sf.text, body: { ...body, top: true } };
  }
  /** ¿Se entiende este código? Devuelve el primer error o null. */
  async check(code, tsx = false) { const sf = ts.createSourceFile('x.' + (tsx ? 'ts' : 'js'), code, ts.ScriptTarget.Latest, true), d = sf.parseDiagnostics?.[0]; return d ? { at: d.start, message: ts.flattenDiagnosticMessageText(d.messageText, '\n') } : null; }
  async blockNear(file, pos, s, e) { const { sf, kit } = this.kit(file); return sf ? { near: kit.near(sf, pos, s, e), choices: s >= 0 ? kit.choices(sf, s, e) : [], want: s >= 0 ? kit.wanted(sf, s, e) : '' } : null; }
  async blockMembers(file, s, e) { const { sf, kit } = this.kit(file); return sf ? kit.members(sf, s, e) : []; }
  async blockFill(file, pos, code) { const { sf, kit } = this.kit(file); const out = kit.fill(sf, pos, code); return { code: out, needs: kit.needs(sf, out) }; }
  async blockProps(file, s, e) { const { sf, kit } = this.kit(file); return sf ? kit.props(sf, s, e) : []; }
  async blockCatalog(file) { return this.kit(file).kit.catalog(); }
}
self.onmessage = () => { initialize((ctx, data) => new BlockWorker(ctx, data)); };
