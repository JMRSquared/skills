#!/usr/bin/env node
// List installed skills with their last use, token cost and overlaps. Reads only, changes nothing.
//
//   node skills.mjs [--days 60] [--json] [--dir <skills folder>]...

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const DAY_MS = 86_400_000
const CHARS_PER_TOKEN = 4
const OVERLAP_THRESHOLD = 0.3
const SKILL_FILE_RE = /\/skills\/(?:[^/"\s]+\/)*?([^/"\s]+)\/SKILL\.md/g
const STOP_WORDS = new Set(
  'a an and any are as at be before by for from in into is it its no not of on only or other the this that to use used user using when with without asks code files file skill'.split(' '),
)

export const tokensOf = (text) => Math.ceil(text.length / CHARS_PER_TOKEN)

export const parseSkill = (text) => {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
  const field = (name) => {
    const match = new RegExp(`^${name}:[ \\t]*(.*(?:\\r?\\n[ \\t]+.*)*)`, 'm').exec(front)
    return (match?.[1] ?? '').replace(/^[>|][+-]?\s*/, '').replace(/\s+/g, ' ').trim().replace(/^(["'])(.*)\1$/, '$2')
  }
  return { name: field('name'), description: field('description') }
}

// The same skill is often linked or copied into several folders. Each agent lists it once, so it counts once.
export const findSkills = (dirs) => {
  const found = new Map()
  const visit = (dir, depth) => {
    if (!fs.existsSync(dir)) return
    for (const entry of fs.readdirSync(dir)) {
      if (entry.startsWith('.') || entry === 'node_modules') continue
      const folder = path.join(dir, entry)
      const file = path.join(folder, 'SKILL.md')
      if (fs.existsSync(file)) {
        const text = fs.readFileSync(file, 'utf8')
        if (found.has(text)) continue
        const { name, description } = parseSkill(text)
        found.set(text, {
          name: name || entry,
          folder: fs.realpathSync(folder),
          description,
          listTokens: tokensOf(`${name || entry}: ${description}`),
          loadTokens: tokensOf(text),
        })
      } else if (depth > 0 && fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) {
        visit(folder, depth - 1)
      }
    }
  }
  for (const dir of dirs) visit(dir, 2)
  return [...found.values()]
}

/** Names switched off in Claude Code's settings, without the plugin prefix. */
export const switchedOff = (settingsFile) => {
  if (!fs.existsSync(settingsFile)) return new Set()
  const { skillOverrides = {} } = JSON.parse(fs.readFileSync(settingsFile, 'utf8'))
  return new Set(Object.entries(skillOverrides).flatMap(([name, state]) => (state === 'off' ? [name.split(':').pop()] : [])))
}

const wordsOf = (text) =>
  new Set((text.toLowerCase().match(/[a-z][a-z0-9-]+/g) ?? []).filter((word) => !STOP_WORDS.has(word)))

export const findOverlaps = (skills) => {
  const words = skills.map((skill) => wordsOf(skill.description))
  const pairs = []
  for (let i = 0; i < skills.length; i++) {
    for (let j = i + 1; j < skills.length; j++) {
      const shared = [...words[i]].filter((word) => words[j].has(word)).length
      const smaller = Math.min(words[i].size, words[j].size)
      const score = smaller ? shared / smaller : 0
      const [a, b] = [skills[i].name, skills[j].name]
      if (score >= OVERLAP_THRESHOLD || a.endsWith(`-${b}`) || b.endsWith(`-${a}`)) {
        pairs.push({ a, b, score: Math.round(score * 100) / 100 })
      }
    }
  }
  return pairs.sort((x, y) => y.score - x.score)
}

/** Every skill or connected server one transcript line shows being used. */
export const usesInLine = (line) => {
  if (!line.includes('"tool_use"') && !line.includes('"tool_calls"')) return []
  let row
  try {
    row = JSON.parse(line)
  } catch {
    return []
  }
  const isClaude = row.type === 'assistant' && Array.isArray(row.message?.content)
  const calls = isClaude
    ? row.message.content.filter((block) => block?.type === 'tool_use').map((block) => ({ name: block.name, args: block.input }))
    : Array.isArray(row.tool_calls)
      ? row.tool_calls
      : []
  const at = Date.parse(row.timestamp ?? row.created_at ?? '')
  const uses = []
  for (const call of calls) {
    const name = String(call.name ?? '')
    const server = /^mcp__(.+?)__/.exec(name)?.[1]
    if (server) uses.push({ kind: 'server', name: server, at })
    if (name === 'Skill' && call.args?.skill) uses.push({ kind: 'skill', name: String(call.args.skill), at })
    if (/read|view|bash|command/i.test(name)) {
      for (const match of JSON.stringify(call.args ?? {}).matchAll(SKILL_FILE_RE)) uses.push({ kind: 'skill', name: match[1], at })
    }
  }
  return uses
}

const addUse = (map, name, at, session) => {
  const entry = map.get(name) ?? { last: 0, sessions: new Set(), counted: 0 }
  if (at > entry.last) entry.last = at
  if (session) entry.sessions.add(session)
  map.set(name, entry)
}

export const walk = (dir, test, out = []) => {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, test, out)
    else if (test(full)) out.push(full)
  }
  return out
}

export const readUsage = async ({ transcripts, claudeState }) => {
  const skills = new Map()
  const servers = new Map()
  if (claudeState && fs.existsSync(claudeState)) {
    const { skillUsage = {} } = JSON.parse(fs.readFileSync(claudeState, 'utf8'))
    for (const [name, use] of Object.entries(skillUsage)) {
      addUse(skills, name, use.lastUsedAt ?? 0)
      skills.get(name).counted = use.usageCount ?? 0
    }
  }
  for (const file of transcripts) {
    const lines = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Number.POSITIVE_INFINITY })
    for await (const line of lines) {
      for (const use of usesInLine(line)) addUse(use.kind === 'server' ? servers : skills, use.name, use.at || 0, file)
    }
  }
  return { skills, servers }
}

export const review = ({ skills, usage, days, now = Date.now() }) => {
  const overlaps = findOverlaps(skills)
  const rows = skills.map((skill) => {
    const uses = [...usage.entries()].filter(([name]) => name === skill.name || name.endsWith(`:${skill.name}`)).map(([, use]) => use)
    const last = Math.max(0, ...uses.map((use) => use.last))
    const isRecent = last > now - days * DAY_MS
    const isAlwaysOn = /\balways-(on|applicable)\b/i.test(skill.description)
    return {
      name: skill.name,
      folder: skill.folder,
      lastUsed: last ? new Date(last).toISOString().slice(0, 10) : null,
      uses: Math.max(0, ...uses.map((use) => Math.max(use.counted, use.sessions.size))),
      listTokens: skill.listTokens,
      loadTokens: skill.loadTokens,
      overlaps: overlaps.filter((pair) => pair.a === skill.name || pair.b === skill.name).map((pair) => (pair.a === skill.name ? pair.b : pair.a)),
      suggestion: isRecent ? 'keep' : isAlwaysOn ? 'keep (always on)' : 'ask: no recent use on record',
    }
  })
  return rows.sort((a, b) => a.suggestion.localeCompare(b.suggestion) || b.listTokens - a.listTokens)
}

const main = async () => {
  const argv = process.argv.slice(2)
  const valuesOf = (flag) => argv.flatMap((arg, i) => (arg === flag && argv[i + 1] ? [argv[i + 1]] : []))
  const days = Number(valuesOf('--days')[0] ?? 60)
  if (!(days > 0)) throw new Error('--days needs a number above 0, for example --days 60.')
  const home = os.homedir()
  const claude = process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude')
  const off = switchedOff(path.join(claude, 'settings.json'))
  const skills = findSkills([path.join(claude, 'skills'), path.join(home, '.agents', 'skills'), ...valuesOf('--dir')]).filter((skill) => !off.has(skill.name))

  // Work on the skills themselves opens their files, which is not use. Old transcripts cannot show recent use.
  const since = Date.now() - days * DAY_MS
  const isRecent = (file) => fs.statSync(file).mtimeMs > since
  const transcripts = [
    ...walk(path.join(claude, 'projects'), (file) => file.endsWith('.jsonl') && !file.includes('jmrsquared-skills')),
    ...walk(path.join(home, '.gemini', 'antigravity-cli', 'brain'), (file) => file.endsWith('/logs/transcript.jsonl')),
  ].filter(isRecent)
  const usage = await readUsage({ transcripts, claudeState: path.join(home, '.claude.json') })
  const rows = review({ skills, usage: usage.skills, days })
  const servers = [...usage.servers].map(([name, use]) => ({ name, sessions: use.sessions.size, lastUsed: use.last ? new Date(use.last).toISOString().slice(0, 10) : null }))
  const overlaps = findOverlaps(skills)

  if (argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify({ days, transcripts: transcripts.length, switchedOff: [...off], skills: rows, servers, overlaps }, null, 2)}\n`)
    return
  }
  const out = [`${rows.length} skills, ${transcripts.length} transcripts from the last ${days} days.`]
  out.push(`Names and descriptions: about ${rows.reduce((sum, row) => sum + row.listTokens, 0)} tokens if listed in full.`, '')
  if (off.size) out.push(`Switched off, not counted: ${[...off].join(', ')}`, '')
  for (const row of rows) {
    out.push(`${row.suggestion.padEnd(30)} ${row.name.padEnd(28)} last ${row.lastUsed ?? 'never'}  uses ${row.uses}  list ${row.listTokens}  load ${row.loadTokens}`)
  }
  out.push('', 'Similar descriptions:', ...overlaps.map((pair) => `  ${pair.a} / ${pair.b} (${pair.score})`))
  out.push('', 'Connected tools used:', ...servers.map((server) => `  ${server.name}: ${server.sessions} sessions, last ${server.lastUsed}`))
  out.push('', 'No record does not prove a skill is unused. Ask the user before switching anything off.')
  process.stdout.write(`${out.join('\n')}\n`)
}

const isEntry = process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntry) {
  main().catch((error) => {
    process.stderr.write(`jmr-credit-saver: ${error.message}\n`)
    process.exit(1)
  })
}
