/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- CommonJS Electron test bootstrap. */
const { readFileSync } = require('node:fs')
const ts = require('typescript')
module.exports = function rendererDataBootstrap() {
  const compile = (path) =>
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText
  return `(() => {
    const client = (() => { const exports = {}; ${compile('src/renderer/src/api/client.ts')}; return exports })();
    const workspace = (() => { const exports = {}; ${compile('src/shared/workspace.ts')}; return exports })();
    const module = (() => { const exports = {}; const require = (id) => String(id).includes('shared/workspace') ? workspace : client; ${compile('src/renderer/src/api/data.ts')}; return exports })();
    window.__testData = module.data; window.__testClient = client;
  })()`
}
