import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  classifyTask,
  effectiveHarnesses,
  loadOverrides,
  normalizeHarness,
  parseArgs,
  resolveModel,
} from './route.mjs'

test('normalizeHarness maps known aliases', () => {
  assert.equal(normalizeHarness('Antigravity'), 'agy')
  assert.equal(normalizeHarness('claude-code'), 'claude')
  assert.equal(normalizeHarness('gemini-cli'), 'gemini')
  assert.equal(normalizeHarness('codex'), 'codex')
})

test('resolveModel returns defaults for claude and agy tiers', () => {
  assert.deepEqual(resolveModel({ harness: 'claude', tier: 'planner' }), {
    harness: 'claude',
    tier: 'planner',
    model: 'opus',
    subagentParam: { model: 'opus' },
    cliFlags: ['--model', 'opus'],
    configSource: 'default',
  })
  assert.deepEqual(resolveModel({ harness: 'antigravity', tier: 'scout' }), {
    harness: 'agy',
    tier: 'scout',
    model: 'gemini-3.8-flash-low',
    subagentParam: { Model: 'flash_lite' },
    cliFlags: ['--model', 'gemini-3.8-flash-low'],
    configSource: 'default',
  })
  assert.deepEqual(resolveModel({ harness: 'agy', tier: 'planner' }), {
    harness: 'agy',
    tier: 'planner',
    model: 'gemini-4-neon-high',
    subagentParam: { Model: 'pro' },
    cliFlags: ['--model', 'gemini-4-neon-high'],
    configSource: 'default',
  })
  assert.deepEqual(resolveModel({ harness: 'codex', tier: 'worker' }).cliFlags, ['-m', 'gpt-5.4-mini'])
})

test('resolveModel applies local overrides while keeping untouched tiers', () => {
  const overrides = { claude: { worker: 'claude-sonnet-4-6' } }
  const worker = resolveModel({
    harness: 'claude',
    tier: 'worker',
    overrides,
    configPath: '/tmp/models.json',
  })
  assert.equal(worker.model, 'claude-sonnet-4-6')
  assert.equal(worker.configSource, '/tmp/models.json')

  const planner = resolveModel({
    harness: 'claude',
    tier: 'planner',
    overrides,
    configPath: '/tmp/models.json',
  })
  assert.equal(planner.model, 'opus')
  assert.equal(planner.configSource, 'default')
})

test('resolveModel rejects unknown tiers and harnesses', () => {
  assert.throws(() => resolveModel({ harness: 'claude', tier: 'turbo' }), /Unknown tier/)
  assert.throws(() => resolveModel({ harness: 'unknown-agent', tier: 'worker' }), /Unknown harness/)
})

test('resolveModel uses neon for gemini planner and blocks carbon models', () => {
  assert.equal(resolveModel({ harness: 'gemini', tier: 'planner' }).model, 'neon')
  assert.throws(
    () => resolveModel({ harness: 'gemini', tier: 'planner', overrides: { gemini: { planner: 'gemini-4-carbon' } } }),
    /never use Gemini carbon models/i,
  )
  assert.throws(
    () => resolveModel({ harness: 'agy', tier: 'planner', overrides: { agy: { planner: 'carbon' } } }),
    /never use Gemini carbon models/i,
  )
})

test('classifyTask maps planning, execution, lookups and escalations', () => {
  assert.equal(classifyTask('plan').tier, 'planner')
  assert.equal(classifyTask('escalate').tier, 'planner')
  assert.equal(classifyTask('review-risky').tier, 'planner')
  assert.equal(classifyTask('implement').tier, 'worker')
  assert.equal(classifyTask('test').tier, 'worker')
  assert.equal(classifyTask('lookup').tier, 'scout')
  assert.throws(() => classifyTask('mystery'), /Unknown task/)
})

test('loadOverrides reads JSON file and reports missing files cleanly', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jmr-credit-saver-'))
  try {
    const missing = loadOverrides(path.join(dir, 'none.json'))
    assert.deepEqual(missing, { overrides: {}, exists: false })

    const file = path.join(dir, 'models.json')
    fs.writeFileSync(file, JSON.stringify({ codex: { planner: 'o3' } }))
    const loaded = loadOverrides(file)
    assert.equal(loaded.exists, true)
    assert.equal(effectiveHarnesses(loaded.overrides).codex.tiers.planner, 'o3')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('parseArgs handles flags and inline values', () => {
  assert.deepEqual(parseArgs(['resolve', '--harness', 'claude', '--tier=worker']), {
    command: 'resolve',
    positional: [],
    flags: { harness: 'claude', tier: 'worker' },
  })
})
