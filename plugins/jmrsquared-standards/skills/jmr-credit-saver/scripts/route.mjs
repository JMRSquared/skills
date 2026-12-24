#!/usr/bin/env node
// Resolve model tiers and CLI flags for jmr-credit-saver across agent harnesses.
//
//   node route.mjs resolve --harness claude --tier worker
//   node route.mjs classify --task escalate
//   node route.mjs config

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const TIERS = ['planner', 'worker', 'scout']

export const DEFAULT_HARNESSES = {
  claude: {
    cliFlag: '--model',
    subagentField: 'model',
    tiers: { planner: 'opus', worker: 'sonnet', scout: 'haiku' },
  },
  agy: {
    cliFlag: '--model',
    subagentField: 'Model',
    subagentTiers: { planner: 'pro', worker: 'flash', scout: 'flash_lite' },
    tiers: {
      planner: 'gemini-4-neon-high',
      worker: 'gemini-3.8-flash-medium',
      scout: 'gemini-3.8-flash-low',
    },
  },
  codex: {
    cliFlag: '-m',
    subagentField: null,
    tiers: { planner: 'gpt-5.4', worker: 'gpt-5.4-mini', scout: 'gpt-5.4-mini' },
  },
  gemini: {
    cliFlag: '-m',
    subagentField: null,
    tiers: { planner: 'neon', worker: 'gemini-2.5-flash', scout: 'gemini-2.5-flash-lite' },
  },
  opencode: {
    cliFlag: '-m',
    subagentField: null,
    tiers: {
      planner: 'anthropic/claude-opus-4-6',
      worker: 'anthropic/claude-sonnet-4-6',
      scout: 'anthropic/claude-haiku-4-5',
    },
  },
  cursor: {
    cliFlag: '--model',
    subagentField: null,
    tiers: {
      planner: 'claude-opus-4-6',
      worker: 'claude-sonnet-4-6',
      scout: 'claude-haiku-4-5',
    },
  },
}

const HARNESS_ALIASES = {
  antigravity: 'agy',
  'claude-code': 'claude',
  'gemini-cli': 'gemini',
}

const TASK_TIERS = {
  plan: { tier: 'planner', reason: 'Planning and architecture belong on the top model.' },
  architect: { tier: 'planner', reason: 'Architecture decisions belong on the top model.' },
  escalate: { tier: 'planner', reason: 'A stuck worker escalates to the top model for review and correction.' },
  'review-risky': { tier: 'planner', reason: 'Auth, payment, migration and infra reviews belong on the top model.' },
  debug: { tier: 'planner', reason: 'Ambiguous or cross-cutting bugs belong on the top model.' },
  implement: { tier: 'worker', reason: 'Scoped implementation from a clear plan runs on the worker tier.' },
  test: { tier: 'worker', reason: 'Writing and running tests runs on the worker tier.' },
  refactor: { tier: 'worker', reason: 'Mechanical refactoring with a clear target runs on the worker tier.' },
  fix: { tier: 'worker', reason: 'Clear lint, type or single-file fixes run on the worker tier.' },
  review: { tier: 'worker', reason: 'Routine diff checks run on the worker tier.' },
  lookup: { tier: 'scout', reason: 'Read-only file lookups run on the lightest model.' },
  search: { tier: 'scout', reason: 'Codebase discovery runs on the lightest model.' },
  summarize: { tier: 'scout', reason: 'Summarizing logs or docs runs on the lightest model.' },
  format: { tier: 'scout', reason: 'Trivial mechanical edits run on the lightest model.' },
}

export const defaultConfigPath = (env = process.env) =>
  env.JMR_CREDIT_SAVER_CONFIG || path.join(os.homedir(), '.config', 'jmr-credit-saver', 'models.json')

export const normalizeHarness = (value) => {
  const key = String(value || '').trim().toLowerCase()
  return HARNESS_ALIASES[key] ?? key
}

export const loadOverrides = (configPath) => {
  if (!configPath || !fs.existsSync(configPath)) return { overrides: {}, exists: false }
  const raw = fs.readFileSync(configPath, 'utf8')
  const parsed = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid config in ${configPath}: expected a JSON object keyed by harness name.`)
  }
  return { overrides: parsed, exists: true }
}

export const effectiveHarnesses = (overrides = {}) => {
  const out = {}
  const keys = new Set([...Object.keys(DEFAULT_HARNESSES), ...Object.keys(overrides)])
  for (const rawKey of keys) {
    const key = normalizeHarness(rawKey)
    const base = DEFAULT_HARNESSES[key] ?? { cliFlag: '--model', subagentField: null, tiers: {} }
    const custom = overrides[rawKey] ?? overrides[key] ?? {}
    const customTiers = custom.tiers && typeof custom.tiers === 'object' ? custom.tiers : custom
    const mergedTiers = { ...base.tiers }
    for (const tier of TIERS) {
      if (typeof customTiers[tier] === 'string' && customTiers[tier].trim()) {
        mergedTiers[tier] = customTiers[tier].trim()
      }
    }
    out[key] = {
      cliFlag: typeof custom.cliFlag === 'string' ? custom.cliFlag : base.cliFlag,
      subagentField: custom.subagentField !== undefined ? custom.subagentField : base.subagentField,
      subagentTiers: base.subagentTiers ?? null,
      tiers: mergedTiers,
    }
  }
  return out
}

export const resolveModel = ({ harness, tier, overrides = {}, configPath = null }) => {
  const normalizedHarness = normalizeHarness(harness)
  if (!TIERS.includes(tier)) {
    throw new Error(`Unknown tier "${tier}". Use one of: ${TIERS.join(', ')}.`)
  }
  const table = effectiveHarnesses(overrides)
  const entry = table[normalizedHarness]
  if (!entry) {
    throw new Error(`Unknown harness "${harness}". Known harnesses: ${Object.keys(DEFAULT_HARNESSES).join(', ')}.`)
  }
  const model = entry.tiers[tier]
  if (!model) {
    throw new Error(`No model configured for harness "${normalizedHarness}" tier "${tier}".`)
  }
  if (/\bcarbon\b/i.test(model) || /carbon/i.test(model)) {
    throw new Error(
      `Model "${model}" is blocked: never use Gemini carbon models. Use "neon" as the stronger model instead.`,
    )
  }
  const overridden = Boolean(
    overrides[normalizedHarness]?.[tier] || overrides[normalizedHarness]?.tiers?.[tier],
  )
  const subagentModel = entry.subagentTiers?.[tier] ?? model
  return {
    harness: normalizedHarness,
    tier,
    model,
    subagentParam: entry.subagentField ? { [entry.subagentField]: subagentModel } : null,
    cliFlags: entry.cliFlag ? [entry.cliFlag, model] : [],
    configSource: overridden ? configPath || 'override' : 'default',
  }
}

export const classifyTask = (task) => {
  const key = String(task || '').trim().toLowerCase()
  const match = TASK_TIERS[key]
  if (!match) {
    throw new Error(`Unknown task "${task}". Known tasks: ${Object.keys(TASK_TIERS).join(', ')}.`)
  }
  return { task: key, ...match }
}

export const parseArgs = (argv) => {
  const flags = {}
  const positional = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const [name, inline] = arg.slice(2).split(/=(.*)/s)
      if (inline !== undefined) flags[name] = inline
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) flags[name] = argv[++i]
      else flags[name] = true
    } else {
      positional.push(arg)
    }
  }
  return { command: positional[0] || '', positional: positional.slice(1), flags }
}

const main = () => {
  const { command, flags } = parseArgs(process.argv.slice(2))
  const configPath = typeof flags.config === 'string' ? flags.config : defaultConfigPath()

  if (command === 'resolve') {
    const { overrides } = loadOverrides(configPath)
    const result = resolveModel({
      harness: flags.harness,
      tier: flags.tier,
      overrides,
      configPath,
    })
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    return
  }

  if (command === 'classify') {
    const result = classifyTask(flags.task)
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    return
  }

  if (command === 'config') {
    const { overrides, exists } = loadOverrides(configPath)
    process.stdout.write(
      `${JSON.stringify({ configPath, exists, harnesses: effectiveHarnesses(overrides) }, null, 2)}\n`,
    )
    return
  }

  process.stderr.write(
    'Usage:\n'
    + '  node route.mjs resolve --harness <claude|agy|codex|gemini|opencode|cursor> --tier <planner|worker|scout>\n'
    + '  node route.mjs classify --task <plan|architect|escalate|review-risky|debug|implement|test|refactor|fix|review|lookup|search|summarize|format>\n'
    + '  node route.mjs config\n',
  )
  process.exit(2)
}

const isEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isEntry) {
  try {
    main()
  } catch (error) {
    process.stderr.write(`jmr-credit-saver: ${error.message}\n`)
    process.exit(1)
  }
}
