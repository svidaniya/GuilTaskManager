/* eslint-disable @typescript-eslint/explicit-function-return-type -- Test loader. */
import { readFileSync, existsSync, statSync } from 'node:fs'
import { dirname, resolve, join } from 'node:path'
import Module, { createRequire } from 'node:module'
import ts from 'typescript'

const modules = new Map()
export function load(entry) {
  const filename = resolve(entry)
  if (modules.has(filename)) return modules.get(filename).exports
  const module = new Module(filename)
  module.filename = filename
  module.paths = Module._nodeModulePaths(dirname(filename))
  modules.set(filename, module)
  const external = createRequire(filename)
  module.require = (name) => {
    if (!name.startsWith('.')) return external(name)
    const path = resolve(dirname(filename), name)
    const found = [`${path}.ts`, path.replace(/\.js$/, '.ts'), join(path, 'index.ts')].find(
      (file) => existsSync(file) && statSync(file).isFile()
    )
    return found ? load(found) : external(name)
  }
  module._compile(
    ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true
      }
    }).outputText,
    filename
  )
  return module.exports
}
