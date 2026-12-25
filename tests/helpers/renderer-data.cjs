/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- CommonJS Electron test bootstrap. */
const { readFileSync } = require('node:fs')
const ts = require('typescript')
module.exports = function rendererDataBootstrap() {
  const compile = (path) =>
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText
  return `(() => {
    // Os textos saem em português, direto do arquivo de referência.
    const i18n = (() => { const exports = {}; ${compile('src/shared/i18n/locales/pt-BR.ts')};
      const tr = (key, values) => key.split('.').reduce((node, part) => node?.[part], exports.ptBR)?.replace(/{{(\\w+)}}/g, (_, name) => String(values?.[name] ?? '')) ?? key;
      return { tr, language: () => 'pt-BR', displayName: (name) => name } })();
    const client = (() => { const exports = {}; const require = () => i18n; ${compile('src/renderer/src/api/client.ts')}; return exports })();
    const workspace = (() => { const exports = {}; const require = () => i18n; ${compile('src/shared/workspace.ts')}; return exports })();
    const module = (() => { const exports = {}; const require = (id) => String(id).includes('i18n') ? i18n : String(id).includes('shared/workspace') ? workspace : client; ${compile('src/renderer/src/api/data.ts')}; return exports })();
    window.__testData = module.data; window.__testClient = client;
  })()`
}
