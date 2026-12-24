import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CLI = path.join(HERE, 'cycle.mjs')

const milestone = {
  version: 1,
  slug: 'payments',
  title: 'Card payments',
  base: 'main',
  branch: 'milestone/payments',
  scenarioPrefix: 'PAY',
  install: 'yarn install',
  gate: ['yarn build', 'yarn test', 'yarn lint'],
  land: 'merge',
}

const tickets = [
  { id: 'T01', title: 'Card form', body: 'Build the card form.', scenarios: ['PAY-001'] },
  { id: 'T02', title: 'Charge API', body: 'Charge a card.', blockedBy: ['T01'], scenarios: ['PAY-002'], type: 'feature' },
  { id: 'T03', title: 'Refunds', body: 'Refund a charge.', scenarios: ['PAY-003'], type: 'fix' },
]

let dir
let leaseDir
let state
let env

const readState = () => JSON.parse(readFileSync(state, 'utf8'))
const writeState = (s) => writeFileSync(state, JSON.stringify(s))

const cli = (args, extraEnv = {}, cwd = dir) => {
  const r = spawnSync('node', [CLI, ...args], { cwd, env: { ...env, ...extraEnv }, encoding: 'utf8' })
  return { code: r.status, out: r.stdout.trim() ? JSON.parse(r.stdout) : null, err: r.stderr }
}

const cliAsync = (args, cwd = dir) =>
  new Promise((resolve) => {
    const child = spawn('node', [CLI, ...args], { cwd, env })
    let stdout = ''
    child.stdout.on('data', (d) => (stdout += d))
    child.on('close', (code) => resolve({ code, out: JSON.parse(stdout) }))
  })

const issueById = (id) => readState().issues.find((i) => i.body.includes(`"id":"${id}"`))

before(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'jmr-cycle-'))
  state = path.join(dir, 'gh-state.json')
  const wrapper = path.join(dir, 'gh')
  writeFileSync(wrapper, `#!/bin/sh\nexec node "${path.join(HERE, 'fake-gh.mjs')}" "$@"\n`)
  chmodSync(wrapper, 0o755)
  writeState({
    counter: 0,
    commentCounter: 0,
    issues: [],
    comments: [],
    prs: [],
    permissions: { owner: 'admin', teammate: 'write', stranger: 'read' },
    repo: { nameWithOwner: 'o/r', url: 'https://github.com/o/r', viewerPermission: 'WRITE', defaultBranchRef: { name: 'main' } },
  })
  env = { ...process.env, JMR_CYCLE_GH: wrapper, FAKE_GH_STATE: state, JMR_CYCLE_SETTLE_MS: '300' }

  mkdirSync(path.join(dir, 'docs/milestones/payments'), { recursive: true })
  writeFileSync(path.join(dir, 'docs/milestones/payments/milestone.json'), JSON.stringify(milestone))
  writeFileSync(path.join(dir, 'tickets.json'), JSON.stringify({ tickets }))
  mkdirSync(path.join(dir, 'src'))
  writeFileSync(path.join(dir, 'src/card.test.ts'), "it('PAY-001 shows the card form', () => {})\n")
  execFileSync('git', ['init', '-q'], { cwd: dir })

  // The lease needs a real remote for its compare-and-swap push.
  const origin = path.join(dir, 'origin.git')
  leaseDir = path.join(dir, 'lease-checkout')
  execFileSync('git', ['init', '-q', '--bare', origin])
  execFileSync('git', ['init', '-q', leaseDir])
  execFileSync('git', ['remote', 'add', 'origin', origin], { cwd: leaseDir })
})

after(() => rmSync(dir, { recursive: true, force: true }))

describe('cycle CLI', () => {
  it('rejects a tickets file with a broken graph', () => {
    writeFileSync(path.join(dir, 'bad.json'), JSON.stringify([{ ...tickets[0], blockedBy: ['T09'] }]))
    const r = cli(['validate', '--milestone', 'payments', '--tickets', 'bad.json'])
    assert.equal(r.code, 2)
    assert.match(r.err, /unknown ticket T09/)
  })

  it('keeps old ticket types on committed tickets and rejects them on new ones', () => {
    const repo = mkdtempSync(path.join(tmpdir(), 'jmr-cycle-legacy-'))
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo })
    mkdirSync(path.join(repo, 'docs/milestones/payments'), { recursive: true })
    writeFileSync(path.join(repo, 'docs/milestones/payments/milestone.json'), JSON.stringify(milestone))
    const write = (list) => writeFileSync(path.join(repo, 'tickets.json'), JSON.stringify({ tickets: list }))
    const validate = () => cli(['validate', '--milestone', 'payments', '--tickets', 'tickets.json'], {}, repo)
    const refactor = { ...tickets[0], type: 'refactor' }
    const chore = { ...tickets[2], id: 'T02', type: 'chore' }
    git('init', '-q')

    write([refactor])
    assert.match(validate().err, /T01 type must be one of feature, fix/)

    git('add', '.')
    git('commit', '-qm', 'plan')
    assert.equal(validate().code, 0)

    write([refactor, chore])
    const r = validate()
    assert.equal(r.code, 2)
    assert.match(r.err, /T02 type must be one of feature, fix/)
    assert.doesNotMatch(r.err, /T01 type/)
    rmSync(repo, { recursive: true, force: true })
  })

  it('fails preflight with the GitHub message when origin is missing', () => {
    const r = cli(['preflight'])
    assert.equal(r.code, 5)
    assert.match(r.err, /no "origin" remote[\s\S]*need a GitHub repository/)
  })

  it('passes preflight on a GitHub repo with write access', () => {
    execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/o/r.git'], { cwd: dir })
    const r = cli(['preflight'])
    assert.equal(r.code, 0)
    assert.equal(r.out.defaultBranch, 'main')
  })

  it('publishes tickets and a status issue, then republishes without duplicates', () => {
    const first = cli(['publish', '--milestone', 'payments', '--tickets', 'tickets.json'])
    assert.equal(first.code, 0)
    assert.equal(first.out.created.length, 3)
    assert.ok(first.out.statusIssue)

    const changed = tickets.map((t) => (t.id === 'T03' ? { ...t, body: 'Refund a charge in full.' } : t))
    writeFileSync(path.join(dir, 'tickets.json'), JSON.stringify({ tickets: changed }))
    const second = cli(['publish', '--milestone', 'payments', '--tickets', 'tickets.json'])
    assert.equal(second.out.created.length, 0)
    assert.deepEqual(second.out.updated.map((u) => u.id), ['T03'])
    assert.equal(second.out.statusIssue, first.out.statusIssue)

    writeFileSync(path.join(dir, 'fewer.json'), JSON.stringify({ tickets: changed.slice(0, 2) }))
    const third = cli(['publish', '--milestone', 'payments', '--tickets', 'fewer.json'])
    assert.deepEqual(third.out.orphans.map((o) => o.id), ['T03'])
    assert.equal(readState().issues.length, 4)
  })

  it('uploads a picture the ticket body embeds and skips it the next time', () => {
    const saved = readFileSync(path.join(dir, 'tickets.json'), 'utf8')
    const visual = path.join(dir, 'docs/milestones/payments/visuals')
    mkdirSync(visual, { recursive: true })
    writeFileSync(path.join(visual, 'T01-card.png'), 'png')
    const withPicture = JSON.parse(saved).tickets.map((ticket) =>
      ticket.id === 'T01'
        ? { ...ticket, body: 'Build the card form.\n\n![card form](docs/milestones/payments/visuals/T01-card.png)\n\n![missing](docs/nope.png)' }
        : ticket,
    )
    writeFileSync(path.join(dir, 'tickets.json'), JSON.stringify({ tickets: withPicture }))
    const first = cli(['publish', '--milestone', 'payments', '--tickets', 'tickets.json'])
    assert.equal(first.code, 0)
    assert.deepEqual(first.out.updated.map((row) => row.id), ['T01'])
    const notes = readState().comments.filter((entry) => entry.issue === issueById('T01').number && entry.attachments)
    assert.equal(notes.length, 1)
    assert.match(notes[0].attachments[0], /T01-card\.png$/)
    assert.equal(notes[0].attachments.length, 1)
    const again = cli(['publish', '--milestone', 'payments', '--tickets', 'tickets.json'])
    assert.equal(again.out.updated.length, 0)
    assert.equal(again.out.attached.length, 0)
    const notesAfter = readState().comments.filter((entry) => entry.issue === issueById('T01').number && entry.attachments)
    assert.equal(notesAfter.length, 1)
    writeFileSync(path.join(dir, 'tickets.json'), saved)
  })

  it('reports the frontier and finds the scenario test in the repo', () => {
    const r = cli(['status', '--milestone', 'payments', '--json'])
    assert.deepEqual(r.out.frontier, ['T01', 'T03'])
    assert.equal(r.out.scenarios.tested, 1)
  })

  it('lets exactly one of two racing runs claim a ticket', async () => {
    const [a, b] = await Promise.all([
      cliAsync(['claim', '--milestone', 'payments', '--ticket', 'T01', '--run', 'run-a']),
      cliAsync(['claim', '--milestone', 'payments', '--ticket', 'T01', '--run', 'run-b']),
    ])
    assert.deepEqual([a.code, b.code].sort(), [0, 3])
    const winner = a.code === 0 ? a : b
    assert.equal(winner.out.branch, 'feature/payments-t01-card-form')
    const claims = readState().comments.filter((c) => c.issue === issueById('T01').number && c.body.startsWith('jmr-cycle claim'))
    assert.equal(claims.length, 1)
    assert.ok(issueById('T01').labels.includes('jmr:in-progress'))
  })

  it('ignores claim comments from accounts without write access', () => {
    const s = readState()
    const t03 = s.issues.find((i) => i.body.includes('"id":"T03"'))
    s.comments.push({ id: ++s.commentCounter, issue: t03.number, author: 'stranger', body: 'jmr-cycle claim evil x', createdAt: new Date(Date.now() - 60e3).toISOString() })
    t03.labels.push('jmr:in-progress')
    writeState(s)
    const r = cli(['claim', '--milestone', 'payments', '--ticket', 'T03', '--run', 'run-a'])
    assert.equal(r.code, 3)
    assert.equal(r.out.holder, null)
    const cleaned = readState()
    cleaned.issues.find((i) => i.number === t03.number).labels = ['milestone:payments', 'jmr:ticket']
    writeState(cleaned)
  })

  it('refuses a third run while the claim is fresh', () => {
    const r = cli(['claim', '--milestone', 'payments', '--ticket', 'T01', '--run', 'run-c'])
    assert.equal(r.code, 3)
    assert.equal(r.out.result, 'taken')
  })

  it('names a fix ticket branch by its type', () => {
    const r = cli(['claim', '--milestone', 'payments', '--ticket', 'T03', '--run', 'run-a'])
    assert.equal(r.code, 0)
    assert.equal(r.out.branch, 'fix/payments-t03-refunds')
  })

  it('releases a claim with no progress in 30 minutes', () => {
    const s = readState()
    const t03 = s.issues.find((i) => i.body.includes('"id":"T03"'))
    for (const c of s.comments) if (c.issue === t03.number) c.createdAt = new Date(Date.now() - 30 * 3600e3).toISOString()
    writeState(s)
    const r = cli(['release-stale', '--milestone', 'payments', '--run', 'run-z'])
    assert.deepEqual(r.out.released.map((x) => x.id), ['T03'])
    assert.ok(!issueById('T03').labels.includes('jmr:in-progress'))
  })

  it('closes a merged ticket and moves its dependants to the frontier', () => {
    const r = cli(['close', '--milestone', 'payments', '--ticket', 'T01', '--pr', '42'])
    assert.equal(r.code, 0)
    const status = cli(['status', '--milestone', 'payments', '--json'])
    assert.ok(status.out.frontier.includes('T02'))
    assert.equal(issueById('T01').state, 'CLOSED')
    assert.ok(!issueById('T01').labels.includes('jmr:in-progress'))
  })

  it('escalates once and leaves the ticket out of the frontier', () => {
    writeFileSync(path.join(dir, 'q.md'), 'Which provider? Options: A or B. Recommend A.')
    const first = cli(['escalate', '--milestone', 'payments', '--ticket', 'T02', '--question-file', 'q.md'])
    const second = cli(['escalate', '--milestone', 'payments', '--ticket', 'T02', '--question-file', 'q.md'])
    assert.equal(first.out.result, 'escalated')
    assert.equal(second.out.result, 'already')
    const status = cli(['status', '--milestone', 'payments', '--json'])
    assert.ok(!status.out.frontier.includes('T02'))
    assert.equal(status.out.owner[0].id, 'T02')
  })

  it('writes the status issue body with the run id', () => {
    const r = spawnSync('node', [CLI, 'status', '--milestone', 'payments', '--write', '--run', 'run-q'], { cwd: dir, env, encoding: 'utf8' })
    assert.equal(r.status, 0)
    const statusIssue = readState().issues.find((i) => i.labels.includes('jmr:status'))
    assert.match(statusIssue.body, /run-q/)
    assert.match(statusIssue.body, /jmr-status/)
  })

  it('lists open milestones from status issues', () => {
    const r = cli(['milestones'])
    assert.deepEqual(r.out.map((m) => [m.milestone, m.branch, m.base]), [['payments', 'milestone/payments', 'main']])
  })

  it('gives the lease to one of two racing holders through a compare-and-swap push', async () => {
    const lease = (run, holder, extra = []) => ['lease', '--milestone', 'payments', '--run', run, '--holder', holder, ...extra]
    const [a, b] = await Promise.all([cliAsync(lease('r1', 'mac-a'), leaseDir), cliAsync(lease('r2', 'mac-b'), leaseDir)])
    assert.deepEqual([a.code, b.code].sort(), [0, 3])
    const [winner, loser] = a.code === 0 ? [['r1', 'mac-a'], ['r2', 'mac-b']] : [['r2', 'mac-b'], ['r1', 'mac-a']]

    assert.equal(cli(lease(...winner), {}, leaseDir).out.result, 'renewed')
    assert.equal(cli(lease(...loser), {}, leaseDir).code, 3)
    assert.equal(cli(lease('r9', winner[1]), {}, leaseDir).out.result, 'took-over')
    assert.equal(cli(['unlease', '--milestone', 'payments', '--run', winner[0]], {}, leaseDir).out.result, 'not-held')
    assert.equal(cli(['unlease', '--milestone', 'payments', '--run', 'r9'], {}, leaseDir).out.result, 'released')
    assert.equal(cli(lease(...loser, ['--minutes', '0']), {}, leaseDir).out.result, 'won')
    assert.equal(cli(lease('r5', 'mac-c'), {}, leaseDir).out.result, 'won')
  })

  it('reads review verdicts only from accounts with write access', () => {
    const s = readState()
    const at = (m) => new Date(Date.now() - m * 60e3).toISOString()
    s.prs.push({
      number: 70, state: 'OPEN', baseRefName: 'milestone/payments', headRefOid: 'abc1234ffff',
      commits: [{ committedDate: at(30) }],
      comments: [
        { author: 'owner', body: 'jmr-cycle review round 1: changes\n- fix naming', createdAt: at(20) },
        { author: 'stranger', body: 'jmr-cycle review round 2: approve abc1234', createdAt: at(10) },
      ],
    })
    writeState(s)
    const r = cli(['marks', '--pr', '70'])
    assert.deepEqual([r.out.approved, r.out.needsFix, r.out.nextRound], [false, true, 2])
  })

  it('reads final review and gate verdicts from the status issue', () => {
    const s = readState()
    const statusIssue = s.issues.find((i) => i.labels.includes('jmr:status'))
    s.comments.push({ id: ++s.commentCounter, issue: statusIssue.number, author: 'owner', body: 'jmr-cycle gate pass abc1234', createdAt: new Date().toISOString() })
    s.comments.push({ id: ++s.commentCounter, issue: statusIssue.number, author: 'stranger', body: 'jmr-cycle final review abc1234: 0 findings', createdAt: new Date().toISOString() })
    writeState(s)
    assert.deepEqual(cli(['marks', '--milestone', 'payments']).out, { finalReview: null, gatePass: ['abc1234'], gateFail: [] })
  })

  it('reports CI as none, pending, fail or pass', () => {
    assert.equal(cli(['checks', '--pr', '9']).out.verdict, 'none')
    const s = readState()
    s.checks = { 9: [{ name: 'ci', bucket: 'pending' }], 10: [{ name: 'ci', bucket: 'fail' }], 11: [{ name: 'ci', bucket: 'pass' }] }
    writeState(s)
    assert.equal(cli(['checks', '--pr', '9']).out.verdict, 'pending')
    assert.deepEqual(cli(['checks', '--pr', '10']).out, { verdict: 'fail', failing: ['ci'] })
    assert.equal(cli(['checks', '--pr', '11']).out.verdict, 'pass')
  })

  it('tracks the landing pull request and finishes the milestone once it merges', () => {
    assert.equal(cli(['landing', '--milestone', 'payments']).out.state, 'none')
    const early = readState()
    early.prs.push({ number: 49, url: 'u49', state: 'MERGED', baseRefName: 'main', headRefName: 'milestone/payments', headRefOid: 'part', isCrossRepository: false, body: 'ship the landing page early' })
    writeState(early)
    assert.equal(cli(['landing', '--milestone', 'payments']).out.state, 'none')
    const land = '<!-- jmr-land {"milestone":"payments"} -->'
    const s = readState()
    s.prs.push({ number: 50, url: 'u50', state: 'OPEN', baseRefName: 'main', headRefName: 'milestone/payments', headRefOid: 'abc', isCrossRepository: false, body: land })
    s.prs.push({ number: 51, url: 'u51', state: 'OPEN', baseRefName: 'main', headRefName: 'milestone/payments', headRefOid: 'evil', isCrossRepository: true, body: land })
    writeState(s)
    assert.deepEqual(cli(['landing', '--milestone', 'payments']).out.number, 50)
    const merged = readState()
    merged.prs.find((p) => p.number === 50).state = 'MERGED'
    writeState(merged)
    assert.equal(cli(['landing', '--milestone', 'payments']).out.state, 'merged')
    assert.equal(cli(['finish', '--milestone', 'payments', '--pr', '50']).code, 0)
    assert.ok(readState().issues.find((i) => i.labels.includes('jmr:status')).state === 'CLOSED')
    assert.deepEqual(cli(['milestones']).out, [])
    assert.equal(cli(['landing', '--milestone', 'payments']).out.state, 'merged')
  })

  it('ignores pull requests from accounts without write access', () => {
    const s = readState()
    s.prs.push({
      number: 60, url: 'u60', state: 'OPEN', baseRefName: 'milestone/payments', headRefName: 'feature/x',
      isCrossRepository: false, author: { login: 'stranger' },
      body: '<!-- jmr-pr {"milestone":"payments","id":"T03"} -->',
    })
    writeState(s)
    const status = cli(['status', '--milestone', 'payments', '--json'])
    assert.equal(status.out.tickets.find((t) => t.id === 'T03').pr, null)

    const teammate = readState()
    teammate.prs.find((p) => p.number === 60).author.login = 'teammate'
    writeState(teammate)
    const after = cli(['status', '--milestone', 'payments', '--json'])
    assert.equal(after.out.tickets.find((t) => t.id === 'T03').pr, 60)
  })
})

// A run can die between any two side effects. These replay the gaps that
// matter and check that the next run picks up from GitHub state alone.
describe('crash recovery', () => {
  it('finishes a ticket whose pull request merged before close ran', () => {
    const s = readState()
    s.prs.find((p) => p.number === 60).state = 'MERGED'
    s.issues.find((i) => i.body.includes('"id":"T03"')).labels.push('jmr:in-progress')
    writeState(s)

    const status = cli(['status', '--milestone', 'payments', '--json'])
    assert.equal(status.out.tickets.find((t) => t.id === 'T03').state, 'done')
    assert.deepEqual(status.out.unclosed.map((u) => [u.id, u.pr]), [['T03', 60]])

    const repaired = cli(['repair', '--milestone', 'payments'])
    assert.deepEqual(repaired.out.closed.map((c) => [c.id, c.pr]), [['T03', 60]])
    assert.equal(issueById('T03').state, 'CLOSED')
    assert.ok(!issueById('T03').labels.includes('jmr:in-progress'))
    assert.deepEqual(cli(['repair', '--milestone', 'payments']).out.closed, [])
  })

  it('lets the next run from the same checkout adopt a crashed run claim at once', () => {
    const t04 = { id: 'T04', title: 'Receipts', body: 'Email a receipt.', scenarios: ['PAY-004'] }
    writeFileSync(path.join(dir, 'more.json'), JSON.stringify({ tickets: [...tickets, t04] }))
    assert.equal(cli(['publish', '--milestone', 'payments', '--tickets', 'more.json']).code, 0)
    const claim = (run, holder) => cli(['claim', '--milestone', 'payments', '--ticket', 'T04', '--run', run, '--holder', holder])

    assert.equal(claim('run-a', 'mac:/my repo').out.result, 'won')
    const adopted = claim('run-b', 'mac:/my repo')
    assert.equal(adopted.code, 0)
    assert.deepEqual(
      [adopted.out.result, adopted.out.previousRun, adopted.out.resumeBranch],
      ['adopted', 'run-a', 'feature/payments-t04-receipts'],
    )
    const lines = readState().comments.filter((c) => c.issue === issueById('T04').number).map((c) => c.body)
    assert.deepEqual(lines, [
      'jmr-cycle claim run-a feature/payments-t04-receipts holder=mac%3A%2Fmy%20repo',
      'jmr-cycle claim run-b feature/payments-t04-receipts holder=mac%3A%2Fmy%20repo',
    ])
    assert.equal(claim('run-c', 'pc:/repo').code, 3)
  })

  describe('deploy', () => {
    let deployDir
    let log
    const writeDeploy = (deploy) =>
      writeFileSync(path.join(deployDir, 'docs/milestones/payments/milestone.json'), JSON.stringify({ ...milestone, deploy }))
    const deploy = (pr) => cli(['deploy', '--milestone', 'payments', '--pr', String(pr), '--dir', deployDir])
    const logged = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [])
    const ownerMark = (body) => {
      const s = readState()
      // The T04 publish above opened a fresh status issue; deploy reads the open one.
      const statusIssue = s.issues.find((i) => i.labels.includes('jmr:status') && i.state === 'OPEN')
      s.comments.push({ id: ++s.commentCounter, issue: statusIssue.number, author: 'owner', body, createdAt: new Date().toISOString() })
      writeState(s)
    }

    before(() => {
      deployDir = mkdtempSync(path.join(tmpdir(), 'jmr-cycle-deploy-'))
      log = path.join(deployDir, 'deploy.log')
      mkdirSync(path.join(deployDir, 'docs/milestones/payments'), { recursive: true })
      writeDeploy([`echo web >> "${log}"`, { run: `echo seed >> "${log}"`, once: true }])
    })
    after(() => rmSync(deployDir, { recursive: true, force: true }))

    it('runs each step once per landing and skips finished steps on a rerun', () => {
      const first = deploy(50)
      assert.equal(first.code, 0)
      assert.deepEqual(first.out.steps.map((s) => s.result), ['done', 'done'])
      assert.deepEqual(deploy(50).out.steps.map((s) => s.result), ['skipped', 'skipped'])
      assert.deepEqual(logged(), ['web', 'seed'])
    })

    it('reruns a cut-off step but stops at a cut-off once step until the owner settles it', () => {
      ownerMark('jmr-cycle deploy start 51 0')
      ownerMark('jmr-cycle deploy start 51 1')
      const held = deploy(51)
      assert.equal(held.code, 4)
      assert.deepEqual(held.out.steps.map((s) => s.result), ['done', 'unknown'])
      assert.deepEqual(logged(), ['web', 'seed', 'web'])

      ownerMark('jmr-cycle deploy fail 51 1')
      const settled = deploy(51)
      assert.equal(settled.code, 0)
      assert.deepEqual(settled.out.steps.map((s) => s.result), ['skipped', 'done'])
      assert.deepEqual(logged(), ['web', 'seed', 'web', 'seed'])
    })

    it('stops at a failing step and marks it failed', () => {
      writeDeploy(['exit 3', `echo never >> "${log}"`])
      const r = deploy(52)
      assert.equal(r.code, 1)
      assert.deepEqual([r.out.result, r.out.steps[0].exitCode, r.out.steps.length], ['failed', 3, 1])
      assert.ok(!logged().includes('never'))
      assert.ok(readState().comments.some((c) => c.body === 'jmr-cycle deploy fail 52 0'))
    })
  })

  it('prunes worktrees and folders left by earlier runs of the same holder only', () => {
    const repo = mkdtempSync(path.join(tmpdir(), 'jmr-cycle-prune-'))
    const runs = mkdtempSync(path.join(tmpdir(), 'jmr-cycle-tmp-'))
    const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, encoding: 'utf8' })
    git('init', '-q')
    git('commit', '-q', '--allow-empty', '-m', 'start')
    const workspace = (holder, run, extra = []) =>
      cli(['workspace', '--milestone', 'payments', '--holder', holder, '--run', run, ...extra], { TMPDIR: runs }, repo)

    const crashed = workspace('mac:/repo', 'old').out.runDir
    const other = workspace('pc:/repo', 'live').out.runDir
    git('worktree', 'add', '-q', '--detach', path.join(crashed, 'orchestrator'), 'HEAD')
    git('worktree', 'add', '-q', '--detach', path.join(other, 'orchestrator'), 'HEAD')

    const next = workspace('mac:/repo', 'new', ['--prune'])
    assert.equal(next.code, 0)
    assert.ok(existsSync(path.join(next.out.runDir, 'results')))
    assert.ok(!existsSync(crashed))
    assert.ok(existsSync(path.join(other, 'orchestrator')))
    const listed = git('worktree', 'list', '--porcelain')
    assert.ok(!listed.includes(path.join(realpathSync(path.dirname(crashed)), 'old')))
    assert.ok(listed.includes(realpathSync(path.join(other, 'orchestrator'))))
    assert.equal(workspace('mac:/repo', '../escape').code, 2)

    rmSync(repo, { recursive: true, force: true })
    rmSync(runs, { recursive: true, force: true })
  })
})

describe('context budget', () => {
  it('prints a brief status with no ticket bodies or scenario lists', () => {
    const r = cli(['status', '--milestone', 'payments', '--brief'])
    assert.equal(r.code, 0)
    assert.deepEqual(Object.keys(r.out).sort(), ['building', 'busySerials', 'counts', 'frontier', 'owner', 'phase', 'review', 'risk', 'scenarios', 'statusIssue', 'total', 'unclosed'])
    assert.ok(JSON.stringify(r.out).length < 1000)
  })

  it('plans the cycle with step files that exist', () => {
    const r = cli(['next', '--milestone', 'payments'])
    assert.equal(r.code, 0)
    // The landing pull request merged in an earlier test, so only close-out is left.
    assert.equal(r.out.phase, 'landed')
    assert.deepEqual(r.out.read.map((f) => path.basename(f)), ['9-closeout.md', '10-report.md'])
    for (const file of r.out.read) assert.ok(existsSync(file), `${file} is missing`)
    assert.deepEqual(r.out.state.building, ['T04'])
    assert.deepEqual(cli(['next', '--milestone', 'payments', '--status']).out.read.map((f) => path.basename(f)), ['10-report.md'])
  })

  it('names every step file the plan can list', () => {
    const steps = path.join(HERE, '..', 'steps')
    for (const name of ['1-sync', '2-repair', '4-claim', '5-fix', '6-build', '7-review', '8-merge', '9-closeout', '10-report', 'adding-tickets', 'running']) {
      assert.ok(existsSync(path.join(steps, `${name}.md`)), name)
    }
    for (const name of ['implementer', 'fixer', 'reviewer', 'standards']) assert.ok(existsSync(path.join(HERE, '..', 'briefs', `${name}.md`)), name)
  })

  describe('loop', () => {
    let agentDir
    let agent
    const loop = (extra = []) =>
      spawnSync('node', [CLI, 'loop', '--milestone', 'payments', '--no-precheck', '--continue-seconds', '0', '--wait-minutes', '0', '--retry-minutes', '0', ...extra, '--', 'node', agent], {
        cwd: dir, env, encoding: 'utf8',
      })
    const lines = (r) => r.stdout.trim().split('\n').map((l) => JSON.parse(l))

    before(() => {
      agentDir = mkdtempSync(path.join(tmpdir(), 'jmr-cycle-agent-'))
      agent = path.join(agentDir, 'agent.mjs')
      // A stand-in agent: each run is a new process, like a fresh session. It
      // logs the prompt it got and prints the next scripted result.
      writeFileSync(agent, `
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
const dir = ${JSON.stringify(agentDir)}
const script = JSON.parse(readFileSync(dir + '/script.json', 'utf8'))
const n = existsSync(dir + '/runs.log') ? readFileSync(dir + '/runs.log', 'utf8').split('\\n').filter(Boolean).length : 0
appendFileSync(dir + '/runs.log', process.argv.at(-1) + '\\n')
const out = script[Math.min(n, script.length - 1)]
console.log('merged #' + n)
if (out) console.log('CYCLE_PROGRESS: ' + n + '/4 build')
if (out) console.log('CYCLE_RESULT: ' + out)
`)
    })
    after(() => rmSync(agentDir, { recursive: true, force: true }))

    const script = (results) => {
      writeFileSync(path.join(agentDir, 'script.json'), JSON.stringify(results))
      rmSync(path.join(agentDir, 'runs.log'), { force: true })
    }
    const prompts = () => readFileSync(path.join(agentDir, 'runs.log'), 'utf8').trim().split('\n')

    it('runs one fresh process per cycle until a cycle reports complete', () => {
      script(['continue', null, 'waiting', 'complete'])
      const r = loop()
      assert.equal(r.status, 0)
      assert.deepEqual(lines(r).map((l) => l.result), ['continue', null, 'waiting', 'complete'])
      assert.deepEqual(lines(r)[0].report, ['merged #0', 'CYCLE_PROGRESS: 0/4 build', 'CYCLE_RESULT: continue'])
      assert.deepEqual(lines(r).map((l) => l.progress?.done ?? null), [0, null, 2, 3])
      assert.deepEqual(lines(r)[3].progress, { done: 3, total: 4, phase: 'build' })
      assert.deepEqual(prompts(), Array(4).fill('/jmr-cycle payments'))
    })

    it('stops after too many cycles end without a result line', () => {
      script([null])
      const r = loop(['--max-failures', '2'])
      assert.equal(r.status, 1)
      assert.equal(lines(r).length, 2)
      assert.match(r.stderr, /2 cycles in a row ended without a CYCLE_RESULT line/)
    })

    it('stops at --max-cycles and passes a custom prompt', () => {
      script(['continue'])
      const r = loop(['--max-cycles', '2', '--prompt', 'run the cycle'])
      assert.equal(r.status, 0)
      assert.deepEqual(prompts(), ['run the cycle', 'run the cycle'])
    })
  })
})

describe('install', () => {
  const checkout = (root, name, lock) => {
    const d = path.join(root, name)
    mkdirSync(path.join(d, 'docs', 'milestones', 'payments'), { recursive: true })
    mkdirSync(path.join(d, 'packages', 'a'), { recursive: true })
    writeFileSync(
      path.join(d, 'docs', 'milestones', 'payments', 'milestone.json'),
      JSON.stringify({ ...milestone, install: 'mkdir -p node_modules && echo ran > node_modules/ran' }),
    )
    writeFileSync(path.join(d, 'yarn.lock'), lock)
    return d
  }
  const inode = (p) => execFileSync('stat', ['-c', '%i', p], { encoding: 'utf8' }).trim()

  it('links node_modules from a checkout with the same lockfile, then skips until the lockfile changes', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'jmr-install-'))
    const from = checkout(root, 'from', 'lock-a')
    mkdirSync(path.join(from, 'node_modules', 'left-pad'), { recursive: true })
    writeFileSync(path.join(from, 'node_modules', 'left-pad', 'index.js'), 'x')
    mkdirSync(path.join(from, 'packages', 'a', 'node_modules'), { recursive: true })
    writeFileSync(path.join(from, 'packages', 'a', 'node_modules', 'dep.js'), 'y')
    const to = checkout(root, 'to', 'lock-a')

    const linked = cli(['install', '--milestone', 'payments', '--to', to, '--from', from], {}, root)
    assert.equal(linked.out.install, 'linked')
    assert.equal(inode(path.join(to, 'node_modules', 'left-pad', 'index.js')), inode(path.join(from, 'node_modules', 'left-pad', 'index.js')))
    assert.ok(existsSync(path.join(to, 'packages', 'a', 'node_modules', 'dep.js')))
    assert.equal(cli(['install', '--milestone', 'payments', '--to', to, '--from', from], {}, root).out.install, 'skip')

    writeFileSync(path.join(to, 'yarn.lock'), 'lock-b')
    assert.equal(cli(['install', '--milestone', 'payments', '--to', to, '--from', from], {}, root).out.install, 'ran')
    assert.ok(existsSync(path.join(to, 'node_modules', 'ran')))
    rmSync(root, { recursive: true, force: true })
  })
})

describe('tick, merge and the loop pre-check', () => {
  let root
  let origin
  let owner
  let gstate
  let genv
  const ms = { ...milestone, install: undefined, check: ['true'], gate: ['true'] }
  const g = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }).trim()
  const run = (args, cwd = owner, extra = {}) => {
    const r = spawnSync('node', [CLI, ...args], { cwd, env: { ...genv, ...extra }, encoding: 'utf8' })
    return { code: r.status, out: r.stdout.trim() ? JSON.parse(r.stdout) : null, err: r.stderr }
  }
  const gs = () => JSON.parse(readFileSync(gstate, 'utf8'))
  const setGs = (s) => writeFileSync(gstate, JSON.stringify(s))
  const ticketIssue = (id) => gs().issues.find((i) => i.body.includes(`"id":"${id}"`))

  before(() => {
    root = realpathSync(mkdtempSync(path.join(tmpdir(), 'jmr-tick-')))
    origin = path.join(root, 'origin.git')
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin])
    const seed = path.join(root, 'seed')
    execFileSync('git', ['clone', '-q', origin, seed])
    writeFileSync(path.join(seed, 'README.md'), 'app\n')
    g(seed, 'add', '.')
    g(seed, 'commit', '-qm', 'start')
    g(seed, 'push', '-q', 'origin', 'HEAD:main')
    g(seed, 'checkout', '-qb', 'milestone/payments')
    mkdirSync(path.join(seed, 'docs/milestones/payments'), { recursive: true })
    writeFileSync(path.join(seed, 'docs/milestones/payments/milestone.json'), JSON.stringify(ms))
    writeFileSync(path.join(seed, 'docs/milestones/payments/tickets.json'), JSON.stringify({ tickets: [...tickets.slice(0, 2), { ...tickets[2], risk: true }] }))
    g(seed, 'add', '.')
    g(seed, 'commit', '-qm', 'plan')
    g(seed, 'push', '-q', 'origin', 'milestone/payments')
    owner = path.join(root, 'owner')
    execFileSync('git', ['clone', '-q', origin, owner])

    gstate = path.join(root, 'gh-state.json')
    const wrapper = path.join(root, 'gh')
    writeFileSync(wrapper, `#!/bin/sh\nexec node "${path.join(HERE, 'fake-gh.mjs')}" "$@"\n`)
    chmodSync(wrapper, 0o755)
    setGs({
      counter: 0, commentCounter: 0, issues: [], comments: [], prs: [],
      permissions: { owner: 'admin' },
      repo: { nameWithOwner: 'o/r', url: 'https://github.com/o/r', viewerPermission: 'WRITE', defaultBranchRef: { name: 'main' } },
    })
    genv = {
      ...process.env, JMR_CYCLE_GH: wrapper, FAKE_GH_STATE: gstate, JMR_CYCLE_SETTLE_MS: '50', JMR_CYCLE_NO_KEEPALIVE: '1',
      GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', TMPDIR: root,
    }
    const r = run(['publish', '--milestone', 'payments', '--tickets', 'docs/milestones/payments/tickets.json'], seed)
    assert.equal(r.code, 0, r.err)
  })
  after(() => rmSync(root, { recursive: true, force: true }))

  let first
  it('does the fixed part of a cycle in one call and prints the work list', () => {
    first = run(['tick', '--milestone', 'payments', '--holder', 'h1', '--run', 'r1'])
    assert.equal(first.code, 0, first.err)
    assert.equal(first.out.phase, 'build')
    assert.equal(first.out.sync.result, 'current')
    assert.deepEqual(first.out.build.map((b) => [b.ticket, b.tier]), [['T01', 'worker'], ['T03', 'planner']])
    assert.match(first.out.build[0].branch, /^feature\/payments-t01-card-form$/)
    assert.ok(existsSync(path.join(first.out.orchestrator, 'docs/milestones/payments/milestone.json')))
    assert.deepEqual(first.out.read.map((f) => path.basename(f)), ['6-build.md', '7-review.md', '8-merge.md', '10-report.md'])
    assert.ok(ticketIssue('T01').labels.includes('jmr:in-progress'))
  })

  it('refuses a tick from another holder while the lease is held', () => {
    const r = run(['tick', '--milestone', 'payments', '--holder', 'h2', '--run', 'x1'])
    assert.equal(r.code, 3)
    assert.equal(r.out.result, 'waiting')
  })

  it('syncs a moved base, prunes the last run and adopts its claims on the next tick', () => {
    const seed = path.join(root, 'seed')
    g(seed, 'checkout', '-q', 'main')
    writeFileSync(path.join(seed, 'base.txt'), 'new on main\n')
    g(seed, 'add', '.')
    g(seed, 'commit', '-qm', 'base moved')
    g(seed, 'push', '-q', 'origin', 'main')
    const second = run(['tick', '--milestone', 'payments', '--holder', 'h1', '--run', 'r2'])
    assert.equal(second.code, 0, second.err)
    assert.equal(second.out.sync.result, 'pushed')
    assert.ok(second.out.pruned >= 1)
    assert.ok(!existsSync(first.out.runDir))
    assert.deepEqual(second.out.build.map((b) => [b.ticket, b.result, b.tier]), [['T01', 'adopted', 'planner'], ['T03', 'adopted', 'planner']])
    g(owner, 'fetch', '-q', 'origin')
    assert.equal(g(owner, 'show', 'origin/milestone/payments:base.txt'), 'new on main')
    first = second
  })

  it('merges an approved pull request that fell behind: catches up, carries the approval and closes the ticket', () => {
    const wt = path.join(root, 't01')
    g(owner, 'worktree', 'add', '-q', '-b', 'feature/payments-t01-card-form', wt, 'origin/milestone/payments')
    writeFileSync(path.join(wt, 'card.txt'), 'card form\n')
    g(wt, 'add', '.')
    g(wt, 'commit', '-qm', 'card form')
    g(wt, 'push', '-q', 'origin', 'HEAD:feature/payments-t01-card-form')
    const sha = g(wt, 'rev-parse', 'HEAD')
    // The milestone moves on after the review, so the branch is behind.
    const seed = path.join(root, 'seed')
    g(seed, 'fetch', '-q', 'origin')
    g(seed, 'checkout', '-q', '-B', 'milestone/payments', 'origin/milestone/payments')
    writeFileSync(path.join(seed, 'other.txt'), 'another ticket\n')
    g(seed, 'add', '.')
    g(seed, 'commit', '-qm', 'another ticket merged')
    g(seed, 'push', '-q', 'origin', 'milestone/payments')
    const s = gs()
    s.prs.push({
      number: 50, url: 'https://github.com/o/r/pull/50', state: 'OPEN', isCrossRepository: false, author: { login: 'owner' },
      baseRefName: 'milestone/payments', headRefName: 'feature/payments-t01-card-form', headRefOid: sha, title: 'Card form',
      body: '<!-- jmr-pr {"milestone":"payments","id":"T01"} -->\nCard form',
      comments: [{ author: 'owner', body: `jmr-cycle review round 1: approve ${sha}`, createdAt: new Date(Date.now() - 60e3).toISOString() }],
      commits: [{ committedDate: new Date(Date.now() - 120e3).toISOString() }],
    })
    setGs(s)

    const refill = run(['refill', '--milestone', 'payments', '--holder', 'h1', '--run', 'r2', '--dir', first.out.orchestrator])
    assert.equal(refill.code, 0, refill.err)
    assert.deepEqual(refill.out.merge.map((m) => m.pr), [50])

    const r = run(['merge', '--milestone', 'payments', '--pr', '50', '--run-dir', first.out.runDir], first.out.orchestrator, { JMR_CYCLE_CHECKS_POLL_MS: '10' })
    assert.equal(r.code, 0, r.err)
    assert.equal(r.out.result, 'merged')
    assert.equal(r.out.caughtUp, true)
    const pr = gs().prs.find((p) => p.number === 50)
    assert.equal(pr.state, 'MERGED')
    assert.equal(pr.mergedWith, 'squash')
    assert.match(pr.comments.at(-1).body, new RegExp(`^jmr-cycle review round 1: approve ${r.out.head}`))
    g(owner, 'fetch', '-q', 'origin')
    assert.equal(g(owner, 'show', 'origin/feature/payments-t01-card-form:other.txt'), 'another ticket')
    assert.equal(ticketIssue('T01').state, 'CLOSED')
  })

  it('refuses to merge a pull request that is not approved and reports a conflict at merge', () => {
    const s = gs()
    s.prs.push({
      number: 51, url: 'u', state: 'OPEN', isCrossRepository: false, author: { login: 'owner' }, baseRefName: 'milestone/payments',
      headRefName: 'milestone/payments', headRefOid: 'abc1234', body: '<!-- jmr-pr {"milestone":"payments","id":"T03"} -->', comments: [], commits: [],
    })
    setGs(s)
    const r = run(['merge', '--milestone', 'payments', '--pr', '51', '--run-dir', first.out.runDir], first.out.orchestrator)
    assert.equal(r.code, 4)
    assert.equal(r.out.result, 'not-approved')
  })

  it('posts a heartbeat that keeps a claim fresh', () => {
    const r = run(['heartbeat', '--milestone', 'payments', '--ticket', 'T03', '--run', 'r2'])
    assert.equal(r.code, 0, r.err)
    assert.ok(gs().comments.some((c) => c.issue === ticketIssue('T03').number && c.body === 'jmr-cycle heartbeat r2'))
  })

  it('lists milestones to resume and branches whose publish never ran', () => {
    g(owner, 'push', '-q', 'origin', 'origin/main:refs/heads/milestone/ghost')
    const r = run(['resume'])
    assert.equal(r.code, 0, r.err)
    assert.deepEqual(r.out.resume.map((m) => m.milestone), ['payments'])
    assert.deepEqual(r.out.unpublished, ['ghost'])
  })

  it('renews the lease while the run folder exists, then stops', async () => {
    const runDir = path.join(root, 'keepalive-run')
    mkdirSync(runDir)
    const leaseOf = () => JSON.parse(g(owner, 'log', '-1', '--format=%B', g(owner, 'ls-remote', 'origin', 'refs/jmr-leases/payments').split(/\s+/)[0]))
    g(owner, 'fetch', '-q', 'origin', 'refs/jmr-leases/payments')
    const before = leaseOf().expiresAt
    const child = spawn('node', [CLI, 'keepalive', '--milestone', 'payments', '--run', 'r2', '--holder', 'h1', '--run-dir', runDir], {
      cwd: owner, env: { ...genv, JMR_CYCLE_KEEPALIVE_MS: '200' },
    })
    await new Promise((resolve) => setTimeout(resolve, 1500))
    rmSync(runDir, { recursive: true, force: true })
    const code = await new Promise((resolve) => child.on('close', resolve))
    assert.equal(code, 0)
    g(owner, 'fetch', '-q', 'origin', 'refs/jmr-leases/payments')
    assert.ok(leaseOf().expiresAt > before)
  })

  describe('loop pre-check', () => {
    let agentDir
    before(() => {
      agentDir = mkdtempSync(path.join(root, 'agent-'))
      writeFileSync(path.join(agentDir, 'agent.mjs'), `
import { appendFileSync } from 'node:fs'
appendFileSync(${JSON.stringify(path.join(agentDir, 'runs.log'))}, 'ran\\n')
if (process.env.AGENT_SLEEP) await new Promise((r) => setTimeout(r, Number(process.env.AGENT_SLEEP)))
console.log('CYCLE_RESULT: ' + (process.env.AGENT_RESULT || 'continue'))
`)
    })
    const loop = (extra, env = {}) =>
      spawnSync('node', [CLI, 'loop', '--milestone', 'payments', '--continue-seconds', '0', '--retry-minutes', '0', '--poll-minutes', '0', ...extra, '--', 'node', path.join(agentDir, 'agent.mjs')], {
        cwd: owner, env: { ...genv, ...env }, encoding: 'utf8',
      })
    const lines = (r) => r.stdout.trim().split('\n').map((l) => JSON.parse(l))
    const runs = () => (existsSync(path.join(agentDir, 'runs.log')) ? readFileSync(path.join(agentDir, 'runs.log'), 'utf8').trim().split('\n').length : 0)

    it('starts no agent while everything left waits on the owner, and parks after repeated waiting cycles', () => {
      const s = gs()
      for (const issue of s.issues) {
        if (issue.labels.includes('jmr:ticket') && issue.state === 'OPEN') issue.labels = [...issue.labels.filter((l) => l !== 'jmr:in-progress'), 'needs:owner']
      }
      for (const pr of s.prs) if (pr.state === 'OPEN') pr.state = 'CLOSED'
      setGs(s)
      const r = loop(['--max-cycles', '3', '--max-hours', '0.0005'])
      assert.equal(r.status, 0, r.stderr)
      assert.equal(runs(), 0)
      assert.ok(lines(r).some((l) => l.result === 'idle' && l.gate === 'idle-owner'))
      assert.equal(lines(r).at(-1).result, 'stopped')
    })

    it('kills a cycle that runs past --cycle-hours and counts it as a failed cycle', () => {
      const r = loop(['--no-precheck', '--max-cycles', '1', '--cycle-hours', '0.0002'], { AGENT_SLEEP: '5000' })
      assert.equal(r.status, 0, r.stderr)
      const first = lines(r)[0]
      assert.equal(first.timedOut, true)
      assert.equal(first.result, null)
    })

    it('stops without an agent once the milestone landed and its status issue closed', () => {
      const s = gs()
      s.prs.push({
        number: 90, url: 'u', state: 'MERGED', isCrossRepository: false, author: { login: 'owner' }, baseRefName: 'main',
        headRefName: 'milestone/payments', headRefOid: 'f00', body: '<!-- jmr-land {"milestone":"payments"} -->',
      })
      s.issues.find((i) => i.labels.includes('jmr:status')).state = 'CLOSED'
      setGs(s)
      const before = runs()
      const r = loop([])
      assert.equal(r.status, 0, r.stderr)
      assert.equal(runs(), before)
      assert.equal(lines(r).at(-1).result, 'complete')
    })
  })
})
