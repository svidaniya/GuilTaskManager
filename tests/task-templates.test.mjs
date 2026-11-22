/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript test runner. */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { after, test } from 'node:test'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const directory = mkdtempSync(join(tmpdir(), 'guil-templates-'))
const modules = new Map()

function load(entry) {
  const filename = resolve(entry)
  if (modules.has(filename)) return modules.get(filename)
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const module = { exports: {} }
  runInNewContext(code, {
    module,
    exports: module.exports,
    require: (name) =>
      name === 'electron'
        ? { app: { getPath: () => directory } }
        : name.startsWith('.')
          ? load(resolve(dirname(filename), `${name}.ts`))
          : require(name)
  })
  modules.set(filename, module.exports)
  return module.exports
}

const db = load('src/main/database.ts')
db.selectDatabase(join(directory, 'templates.sqlite'))

after(() => {
  db.closeDatabase()
  assert.equal(dirname(resolve(directory)), resolve(tmpdir()))
  assert.ok(basename(directory).startsWith('guil-templates-'))
  rmSync(directory, { recursive: true, force: true })
})

const content = (tagId) => ({
  title: 'Planejar viagem',
  description: '**Organizar** a viagem.',
  estimatedSeconds: 7200,
  priority: 'Alta',
  tagIds: [tagId],
  subtasks: [{ title: 'Pesquisar destinos' }]
})

test('templates can be saved, edited, duplicated, persisted and deleted independently', () => {
  const tag = db.saveTag({ name: 'Pessoal', color: '#8b7cf6' })[0]
  const original = db.saveTaskTemplate({ name: 'Viagem', content: content(tag.id) })
  assert.equal(db.listTaskTemplates()[0].id, original.id)
  assert.equal(db.listTaskTemplates()[0].subtasks[0].title, 'Pesquisar destinos')

  db.closeDatabase()
  db.selectDatabase(join(directory, 'templates.sqlite'))
  assert.equal(db.listTaskTemplates()[0].name, 'Viagem')

  const edited = db.saveTaskTemplate(
    { name: 'Viagem de férias', content: { ...content(tag.id), title: 'Preparar férias' } },
    original.id
  )
  assert.equal(edited.title, 'Preparar férias')
  const duplicate = db.duplicateTaskTemplate(original.id)
  assert.notEqual(duplicate.id, original.id)
  assert.equal(duplicate.title, 'Preparar férias')
  assert.match(duplicate.name, /cópia/)

  assert.equal(db.deleteTaskTemplate(original.id), true)
  assert.equal(db.deleteTaskTemplate(original.id), false)
  assert.equal(db.listTaskTemplates().length, 1)
  assert.equal(db.listTaskTemplates()[0].id, duplicate.id)
})

test('migrates older template subtasks to title-only records', () => {
  const template = db.saveTaskTemplate({
    name: 'Legacy template',
    content: { ...content(db.listTags()[0].id), subtasks: [{ title: 'Legacy child' }] }
  })
  db.getDatabase()
    .prepare('UPDATE task_templates SET subtasks_json=? WHERE id=?')
    .run(
      JSON.stringify([{ title: 'Legacy child', description: 'remove', tagIds: [] }]),
      template.id
    )
  db.getDatabase().prepare('DELETE FROM schema_migrations WHERE version=6').run()
  db.closeDatabase()
  db.selectDatabase(join(directory, 'templates.sqlite'))

  db.listTaskTemplates()
  const stored = JSON.parse(
    db.getDatabase().prepare('SELECT subtasks_json FROM task_templates WHERE id=?').get(template.id)
      .subtasks_json
  )
  assert.equal(Object.keys(stored[0]).length, 1)
  assert.equal(stored[0].title, 'Legacy child')
})

test('using a template creates independent tasks and subtasks with new IDs and supported properties', () => {
  const tag = db.listTags()[0]
  const template = db.saveTaskTemplate({ name: 'Rotina semanal', content: content(tag.id) })
  const first = db.createTasksFromTemplate(template)
  const second = db.createTasksFromTemplate(template)

  assert.notEqual(first.id, second.id)
  assert.notEqual(first.subtasks[0].id, second.subtasks[0].id)
  assert.equal(first.title, template.title)
  assert.equal(first.description, template.description)
  assert.equal(first.priority, template.priority)
  assert.equal(first.estimatedSeconds, template.estimatedSeconds)
  assert.equal(first.tags[0].id, tag.id)
  assert.equal(first.subtasks[0].completedAt, null)
  assert.equal(first.subtasks[0].estimatedSeconds, null)
  assert.equal(first.completedAt, null)
  assert.equal(first.startAt, null)
  assert.equal(first.dueAt, null)
  assert.equal(first.subtasks[0].tags.length, 0)

  db.saveTaskTemplate(
    {
      name: template.name,
      content: { ...content(tag.id), title: 'Altered model' }
    },
    template.id
  )
  assert.equal(db.listTasks().find((item) => item.id === first.id).title, template.title)
  db.deleteTaskTemplate(template.id)
  assert.equal(db.listTasks().find((item) => item.id === second.id).title, template.title)

  db.updateTask(first.id, { title: 'Alteração independente', tagIds: [] })
  assert.equal(db.listTasks().find((item) => item.id === second.id).title, template.title)
  assert.equal(
    db.getDatabase().prepare('SELECT COUNT(*) AS count FROM time_entries').get().count,
    0
  )
})

test('deleting a tag removes its references from saved template content', () => {
  const tag = db.saveTag({ name: 'Temporária', color: '#3299aa' })[0]
  const template = db.saveTaskTemplate({ name: 'Modelo com tag', content: content(tag.id) })
  db.deleteTag(tag.id)
  const updated = db.listTaskTemplates().find((item) => item.id === template.id)
  assert.equal(updated.tagIds.length, 0)
  assert.equal(updated.subtasks[0].title, 'Pesquisar destinos')
})
