// Checks that hold the pack together: descriptions, lists, links and the size of the always-on rules.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MAX_DESCRIPTION_CHARS = 450
const MAX_RULES_CHARS = 9_800
const RETIRED = [
  'trpc-procedure', 'bdd-router-tests', 'tanstack-trpc-query', 'knex-migration', 'kysley-db',
  'supabase-auth', 'better-auth', 'react-native-skia', 'naming-imports-exports', 'react-tsx-component',
  'jmr-build-test-lint-gate', 'jmr-image', 'gltf-assets',
]
// Names that also mean something else: an npm package, a script file and the old commands jmr-assets answers to.
const ALLOWED = [/@shopify\/react-native-skia/g, /jmr-image\.sh/g, /`better-auth` imports/g, /\/jmr-image or \/gltf-assets/g]

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8')
const skills = fs.readdirSync(path.join(ROOT, 'skills')).filter((name) => fs.existsSync(path.join(ROOT, 'skills', name, 'SKILL.md')))

const markdownIn = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return ['node_modules', 'demos', 'assets'].includes(entry.name) ? [] : markdownIn(full)
    return entry.name.endsWith('.md') ? [full] : []
  })
const docs = [...markdownIn(path.join(ROOT, 'skills')), path.join(ROOT, 'rules/jmrsquared-activate.md'), path.join(ROOT, 'CLAUDE.md')]

test('each skill names its own folder and has a short description', () => {
  for (const name of skills) {
    const text = read(`skills/${name}/SKILL.md`)
    assert.equal(/^name: (.+)$/m.exec(text)?.[1], name)
    const description = /^description: (.+)$/m.exec(text)?.[1] ?? ''
    assert.ok(description.length > 0 && description.length <= MAX_DESCRIPTION_CHARS, `${name}: ${description.length} characters`)
  }
})

test('README and jmr-help list exactly the skills that exist', () => {
  const readme = read('README.md')
  const table = readme.slice(readme.indexOf('## What You Get'), readme.indexOf('### Moved in version 2'))
  const listed = [...table.matchAll(/^\| `([\w-]+)` \|/gm)].map((match) => match[1])
  assert.deepEqual(listed.sort(), [...skills].sort())
  const help = read('skills/jmr-help/SKILL.md')
  for (const name of skills.filter((skill) => skill !== 'jmr-help')) assert.ok(help.includes(`\`${name}\``) || help.includes(`\`/${name}\``), name)
})

test('no document points to a retired skill', () => {
  for (const file of docs) {
    const text = ALLOWED.reduce((rest, pattern) => rest.replace(pattern, ''), fs.readFileSync(file, 'utf8'))
    for (const name of RETIRED) assert.ok(!new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(text), `${path.relative(ROOT, file)} mentions ${name}`)
  }
})

test('relative links lead to files that exist', () => {
  for (const file of docs) {
    const text = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```|`[^`\n]*`/g, '')
    for (const [, target] of text.matchAll(/\]\((?!https?:|#|mailto:)([^)\s#]+)[^)]*\)/g)) {
      if (/[<>{}$]/.test(target) || target.startsWith('/')) continue
      assert.ok(fs.existsSync(path.resolve(path.dirname(file), target)), `${path.relative(ROOT, file)} -> ${target}`)
    }
  }
})

test('files a SKILL.md names in backticks exist', () => {
  for (const name of skills) {
    const text = read(`skills/${name}/SKILL.md`)
    for (const [, target] of text.matchAll(/`(?:<skill-dir>\/)?((?:scripts|references|templates|briefs|steps)\/[\w./-]+\.\w+)`/g)) {
      const own = path.join(ROOT, 'skills', name, target)
      assert.ok(fs.existsSync(own) || skills.some((other) => fs.existsSync(path.join(ROOT, 'skills', other, target))), `${name}: ${target}`)
    }
  }
})

test('the always-on rules fit in what Claude Code keeps from a hook', () => {
  assert.ok(read('rules/jmrsquared-activate.md').length <= MAX_RULES_CHARS)
})
