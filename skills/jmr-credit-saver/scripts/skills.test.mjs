import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { findOverlaps, findSkills, parseSkill, readUsage, review, switchedOff, usesInLine } from './skills.mjs'

const NOW = Date.parse('2026-12-26T12:00:00Z')
const skillText = (name, description) => `---\nname: ${name}\ndescription: ${description}\n---\n\n# Body\n`

const tempDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jmr-skills-'))
  t.after(() => fs.rmSync(dir, { recursive: true }))
  return dir
}

test('parseSkill reads plain, quoted and folded descriptions', () => {
  assert.equal(parseSkill(skillText('a', 'Prints things: fast.')).description, 'Prints things: fast.')
  assert.equal(parseSkill(skillText('a', '"Quoted one."')).description, 'Quoted one.')
  assert.equal(parseSkill('---\nname: a\ndescription: >-\n  Two\n  lines.\nversion: 1\n---\n').description, 'Two lines.')
})

test('findSkills counts a linked or copied skill once and looks inside grouped folders', (t) => {
  const root = tempDir(t)
  for (const [folder, name] of [['one/print', 'print'], ['two/group/pdf', 'pdf'], ['one/pdf', 'pdf']]) {
    fs.mkdirSync(path.join(root, folder), { recursive: true })
    fs.writeFileSync(path.join(root, folder, 'SKILL.md'), skillText(name, 'Does it.'))
  }
  fs.symlinkSync(path.join(root, 'one/print'), path.join(root, 'two/print'))
  const names = findSkills([path.join(root, 'one'), path.join(root, 'two'), path.join(root, 'missing')]).map((skill) => skill.name)
  assert.deepEqual(names.sort(), ['pdf', 'print'])
})

test('usesInLine reads both agents and ignores text that only mentions a skill', () => {
  const claude = (content) => JSON.stringify({ type: 'assistant', timestamp: '2026-12-20T00:00:00Z', message: { content } })
  const names = (line) => usesInLine(line).map((use) => `${use.kind}:${use.name}`)
  assert.deepEqual(names(claude([{ type: 'tool_use', name: 'Skill', input: { skill: 'herdr' } }])), ['skill:herdr'])
  assert.deepEqual(names(claude([{ type: 'tool_use', name: 'mcp__claude_ai_Gmail__reply', input: {} }])), ['server:claude_ai_Gmail'])
  assert.deepEqual(names(claude([{ type: 'text', text: '"tool_use" /skills/herdr/SKILL.md' }])), [])
  assert.deepEqual(names(claude([{ type: 'tool_use', name: 'Edit', input: { file_path: '/x/skills/herdr/SKILL.md' } }])), [])
  const agy = { created_at: '2026-12-20T00:00:00Z', tool_calls: [{ name: 'read_file', args: { Path: '"/x/skills/jmr-3d-print/SKILL.md"' } }] }
  assert.deepEqual(names(JSON.stringify(agy)), ['skill:jmr-3d-print'])
  assert.deepEqual(names('{"tool_use" broken'), [])
})

test('review keeps recent and always-on skills and asks about the rest', async (t) => {
  const root = tempDir(t)
  const state = path.join(root, 'state.json')
  const log = path.join(root, 'log.jsonl')
  fs.writeFileSync(state, JSON.stringify({ skillUsage: { old: { usageCount: 9, lastUsedAt: NOW - 90 * 86_400_000 } } }))
  fs.writeFileSync(log, `${JSON.stringify({ created_at: '2026-12-20T00:00:00Z', tool_calls: [{ name: 'read_file', args: { Path: '/skills/fresh/SKILL.md' } }] })}\n`)
  const usage = await readUsage({ transcripts: [log], claudeState: state })
  const skill = (name, description = name) => ({ name, description, folder: name, listTokens: 1, loadTokens: 1 })
  const rows = review({ skills: [skill('old'), skill('fresh'), skill('rules', 'Always-on rules')], usage: usage.skills, days: 60, now: NOW })
  const byName = Object.fromEntries(rows.map((row) => [row.name, row]))
  assert.equal(byName.fresh.suggestion, 'keep')
  assert.equal(byName.rules.suggestion, 'keep (always on)')
  assert.match(byName.old.suggestion, /^ask/)
  assert.equal(byName.old.uses, 9)
})

test('findOverlaps pairs an alias with its full name', () => {
  const pairs = findOverlaps([
    { name: 'generate-video', description: 'Short alias.' },
    { name: 'jmr-generate-video', description: 'Makes cinematic adverts.' },
    { name: 'supabase', description: 'Postgres policies.' },
  ])
  assert.deepEqual(pairs.map((pair) => [pair.a, pair.b]), [['generate-video', 'jmr-generate-video']])
})

test('switchedOff reads names with and without a plugin prefix', (t) => {
  const file = path.join(tempDir(t), 'settings.json')
  assert.deepEqual([...switchedOff(file)], [])
  fs.writeFileSync(file, JSON.stringify({ skillOverrides: { 'anthropic-skills:morning': 'off', figma: 'off', pdf: 'on' } }))
  assert.deepEqual([...switchedOff(file)], ['morning', 'figma'])
})
