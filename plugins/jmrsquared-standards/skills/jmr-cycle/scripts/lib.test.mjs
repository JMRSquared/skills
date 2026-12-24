import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  briefStatus,
  buildIssueBody,
  contextMediaRefs,
  cyclePlan,
  loopDelay,
  parseCycleProgress,
  parseCycleResult,
  checksVerdict,
  claimLine,
  deployPlan,
  deploySteps,
  latestClaim,
  leaseDecision,
  reviewState,
  statusMarks,
  computeStatus,
  decideClaim,
  installDecision,
  lockKey,
  findScenarioTitles,
  isStaleClaim,
  parseMarker,
  parseResults,
  renderStatusMarkdown,
  ticketBranch,
  validateMilestone,
  validateTickets,
  heartbeatLine,
  loopGate,
  loopStop,
  tierFor,
} from './lib.mjs'

const HOUR = 3600 * 1000
const NOW = Date.parse('2026-10-10T12:00:00Z')
const ago = (hours) => new Date(NOW - hours * HOUR).toISOString()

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

const ticket = (id, extra = {}) => ({
  id,
  title: `ticket ${id}`,
  body: 'Do the thing.',
  blockedBy: [],
  scenarios: [],
  ...extra,
})

const issue = (t, extra = {}) => ({
  number: Number(t.id.slice(1)) + 100,
  title: `[payments] ${t.id} ${t.title}`,
  body: buildIssueBody('payments', t),
  state: 'OPEN',
  labels: [{ name: 'milestone:payments' }, { name: 'jmr:ticket' }],
  url: `https://github.com/o/r/issues/${Number(t.id.slice(1)) + 100}`,
  ...extra,
})

describe('validateMilestone', () => {
  it('accepts a complete milestone', () => {
    assert.deepEqual(validateMilestone(milestone), [])
  })

  it('requires the milestone branch to be milestone/<slug>', () => {
    const errors = validateMilestone({ ...milestone, branch: 'feature/payments' })
    assert.ok(errors.some((e) => e.includes('milestone/payments')))
  })

  it('accepts deploy steps as commands or once objects and rejects anything else', () => {
    assert.deepEqual(validateMilestone({ ...milestone, deploy: ['yarn deploy', { run: 'yarn seed', once: true }] }), [])
    assert.equal(validateMilestone({ ...milestone, deploy: [{ once: true }] }).length, 1)
    assert.equal(validateMilestone({ ...milestone, deploy: [{ run: 'x', once: 'yes' }] }).length, 1)
  })

  it('accepts fix commands and rejects a fix that is not a list', () => {
    assert.deepEqual(validateMilestone({ ...milestone, fix: ['yarn lint:fix'] }), [])
    assert.equal(validateMilestone({ ...milestone, fix: 'yarn lint:fix' }).length, 1)
  })

  it('rejects an unknown land mode and a lowercase scenario prefix', () => {
    const errors = validateMilestone({ ...milestone, land: 'none', scenarioPrefix: 'pay' })
    assert.equal(errors.length, 2)
  })
})

describe('validateTickets', () => {
  it('accepts a valid graph', () => {
    const tickets = [ticket('T01', { scenarios: ['PAY-001'] }), ticket('T02', { blockedBy: ['T01'] })]
    assert.deepEqual(validateTickets(milestone, tickets), [])
  })

  it('reports unknown blockers, duplicate ids and duplicate scenarios', () => {
    const tickets = [
      ticket('T01', { scenarios: ['PAY-001'] }),
      ticket('T01', { scenarios: ['PAY-001'] }),
      ticket('T03', { blockedBy: ['T09'] }),
    ]
    const errors = validateTickets(milestone, tickets)
    assert.ok(errors.some((e) => e.includes('duplicate ticket id T01')))
    assert.ok(errors.some((e) => e.includes('PAY-001')))
    assert.ok(errors.some((e) => e.includes('T09')))
  })

  it('reports a dependency cycle', () => {
    const tickets = [ticket('T01', { blockedBy: ['T02'] }), ticket('T02', { blockedBy: ['T01'] })]
    assert.ok(validateTickets(milestone, tickets).some((e) => e.includes('cycle')))
  })

  it('reports an unknown ticket type', () => {
    const errors = validateTickets(milestone, [ticket('T01', { type: 'feat' })])
    assert.ok(errors.some((e) => e.includes('type')))
  })

  it('rejects ticket types that ship no user-visible change', () => {
    for (const type of ['refactor', 'chore', 'docs', 'test', 'perf']) {
      const errors = validateTickets(milestone, [ticket('T01', { type })])
      assert.ok(errors.some((e) => e.includes('type must be one of feature, fix')), type)
    }
  })

  it('reports a scenario id with the wrong prefix', () => {
    const errors = validateTickets(milestone, [ticket('T01', { scenarios: ['AT-001'] })])
    assert.ok(errors.some((e) => e.includes('AT-001')))
  })
})

describe('markers', () => {
  it('round-trips ticket data through the issue body', () => {
    const t = ticket('T02', { blockedBy: ['T01'], scenarios: ['PAY-002'], serial: 'db' })
    const marker = parseMarker('jmr-ticket', buildIssueBody('payments', t))
    assert.deepEqual(marker, {
      milestone: 'payments',
      id: 'T02',
      blockedBy: ['T01'],
      type: 'feature',
      scenarios: ['PAY-002'],
      serial: 'db',
    })
  })

  it('returns null when the marker is missing or broken', () => {
    assert.equal(parseMarker('jmr-ticket', 'plain body'), null)
    assert.equal(parseMarker('jmr-ticket', '<!-- jmr-ticket {broken -->'), null)
  })
})

describe('contextMediaRefs', () => {
  it('keeps local pictures and videos and drops remote or non-media links', () => {
    const body = [
      '![card form](docs/milestones/payments/visuals/T01-card.png)',
      '![same](docs/milestones/payments/visuals/T01-card.png)',
      '![titled](docs/flow.webp "the refund flow")',
      '![spaced](<docs/my pic.gif>)',
      '![remote](https://example.com/a.png)',
      '![spec](docs/milestones/payments/spec.md)',
      'A walkthrough: ![clip](docs/walk.mp4)',
    ].join('\n')
    assert.deepEqual(contextMediaRefs(body), [
      'docs/milestones/payments/visuals/T01-card.png',
      'docs/flow.webp',
      'docs/my pic.gif',
      'docs/walk.mp4',
    ])
  })
})

describe('ticketBranch', () => {
  it('names the branch by ticket type so it never nests under milestone/<slug>', () => {
    assert.equal(ticketBranch('payments', { id: 'T03', title: 'Refund API!', type: 'fix' }), 'fix/payments-t03-refund-api')
    assert.equal(ticketBranch('payments', { id: 'T04', title: 'Card form' }), 'feature/payments-t04-card-form')
  })
})

describe('computeStatus', () => {
  const t1 = ticket('T01', { scenarios: ['PAY-001'] })
  const t2 = ticket('T02', { blockedBy: ['T01'], scenarios: ['PAY-002'] })
  const t3 = ticket('T03', { scenarios: ['PAY-003'] })
  const t4 = ticket('T04')

  it('derives each ticket state and the frontier', () => {
    const issues = [
      issue(t1, { state: 'CLOSED' }),
      issue(t2),
      issue(t3, { labels: [{ name: 'milestone:payments' }, { name: 'jmr:in-progress' }] }),
      issue(t4, { labels: [{ name: 'milestone:payments' }, { name: 'needs:owner' }] }),
    ]
    const status = computeStatus({ milestone, issues, prs: [], titles: {}, results: null })
    const states = Object.fromEntries(status.tickets.map((t) => [t.id, t.state]))
    assert.deepEqual(states, { T01: 'done', T02: 'ready', T03: 'building', T04: 'owner' })
    assert.deepEqual(status.frontier, ['T02'])
    assert.equal(status.phase, 'build')
  })

  it('marks a ticket with an open pull request as in review', () => {
    const pr = {
      number: 7,
      url: 'u',
      state: 'OPEN',
      headRefName: 'feature/payments-t03-x',
      body: '<!-- jmr-pr {"milestone":"payments","id":"T03"} -->',
    }
    const status = computeStatus({ milestone, issues: [issue(t3)], prs: [pr], titles: {}, results: null })
    assert.equal(status.tickets[0].state, 'review')
    assert.equal(status.tickets[0].pr, 7)
  })

  it('keeps a ticket blocked while a blocker is open', () => {
    const status = computeStatus({ milestone, issues: [issue(t1), issue(t2)], prs: [], titles: {}, results: null })
    assert.equal(status.tickets.find((t) => t.id === 'T02').state, 'blocked')
    assert.deepEqual(status.frontier, ['T01'])
  })

  it('reaches closeout only when every ticket is done', () => {
    const issues = [issue(t1, { state: 'CLOSED' }), issue(t2, { state: 'CLOSED' })]
    const titles = { 'PAY-001': ['a.test.ts'], 'PAY-002': ['b.test.ts'] }
    const results = { 'PAY-001': 'passed', 'PAY-002': 'failed' }
    const status = computeStatus({ milestone, issues, prs: [], titles, results })
    assert.equal(status.phase, 'closeout')
    assert.equal(status.scenarios.tested, 2)
    assert.equal(status.scenarios.passed, 1)
    assert.equal(status.scenarios.failing.length, 1)
  })

  it('ignores issues from other milestones and issues without a marker', () => {
    const other = { ...issue(t1), body: buildIssueBody('search', t1) }
    const bare = { ...issue(t2), body: 'no marker' }
    const status = computeStatus({ milestone, issues: [other, bare], prs: [], titles: {}, results: null })
    assert.equal(status.tickets.length, 0)
  })

  it('ignores pull requests from forks', () => {
    const pr = {
      number: 8,
      url: 'u',
      state: 'OPEN',
      isCrossRepository: true,
      body: '<!-- jmr-pr {"milestone":"payments","id":"T03"} -->',
    }
    const status = computeStatus({ milestone, issues: [issue(t3)], prs: [pr], titles: {}, results: null })
    assert.equal(status.tickets[0].state, 'ready')
  })

  it('counts a ticket whose pull request merged as done while its issue is still open', () => {
    const pr = {
      number: 9,
      url: 'u',
      state: 'MERGED',
      body: '<!-- jmr-pr {"milestone":"payments","id":"T01"} -->',
    }
    const claimed = { labels: [{ name: 'milestone:payments' }, { name: 'jmr:in-progress' }] }
    const status = computeStatus({ milestone, issues: [issue(t1, claimed), issue(t2)], prs: [pr], titles: {}, results: null })
    const states = Object.fromEntries(status.tickets.map((t) => [t.id, t.state]))
    assert.deepEqual(states, { T01: 'done', T02: 'ready' })
    assert.deepEqual(status.unclosed, [{ id: 'T01', number: 101, pr: 9 }])
    assert.equal(status.tickets[0].pr, null)
  })

  it('does not list a closed ticket with a merged pull request as unclosed', () => {
    const pr = { number: 9, url: 'u', state: 'MERGED', body: '<!-- jmr-pr {"milestone":"payments","id":"T01"} -->' }
    const status = computeStatus({ milestone, issues: [issue(t1, { state: 'CLOSED' })], prs: [pr], titles: {}, results: null })
    assert.deepEqual(status.unclosed, [])
  })

  it('sorts the frontier by ticket number, not string order', () => {
    const issues = [issue(ticket('T10')), issue(ticket('T09'))]
    const status = computeStatus({ milestone, issues, prs: [], titles: {}, results: null })
    assert.deepEqual(status.frontier, ['T09', 'T10'])
  })
})

describe('decideClaim', () => {
  const claim = (run, hours, id) => ({
    body: `jmr-cycle claim ${run} feature/payments-t01-x`,
    createdAt: ago(hours),
    url: `https://github.com/o/r/issues/1#issuecomment-${id}`,
  })

  it('gives the claim to the earliest fresh comment', () => {
    const comments = [claim('b', 0.1, 20), claim('a', 0.2, 10)]
    assert.equal(decideClaim(comments, 'a', NOW).won, true)
    const lost = decideClaim(comments, 'b', NOW)
    assert.equal(lost.won, false)
    assert.deepEqual(lost.mine, ['20'])
  })

  it('ignores claims older than 60 minutes', () => {
    const comments = [claim('old', 1, 5), claim('new', 0.1, 6)]
    assert.equal(decideClaim(comments, 'new', NOW).won, true)
  })

  it('breaks a same-second tie by comment id', () => {
    const comments = [claim('b', 0.05, 12), claim('a', 0.05, 11)]
    assert.equal(decideClaim(comments, 'a', NOW).won, true)
  })

  const held = (run, holder, hours, id) => ({
    body: claimLine(run, 'feature/payments-t01-x', holder),
    createdAt: ago(hours),
    url: `https://github.com/o/r/issues/1#issuecomment-${id}`,
  })

  it('lets a later run with the same holder adopt the claim and keep its comments', () => {
    const comments = [held('crashed', 'mac:/my repo', 0.2, 10)]
    const decision = decideClaim(comments, 'next', NOW, 'mac:/my repo')
    assert.deepEqual([decision.won, decision.adopted, decision.winner.run, decision.mine], [false, true, 'crashed', []])
  })

  it('refuses adoption to another holder and to claims that name no holder', () => {
    assert.equal(decideClaim([held('a', 'mac:/repo', 0.1, 10)], 'b', NOW, 'pc:/repo').adopted, false)
    assert.equal(decideClaim([claim('a', 0.1, 10)], 'b', NOW, 'mac:/repo').adopted, false)
    assert.equal(decideClaim([held('a', 'mac:/repo', 0.1, 10)], 'b', NOW).adopted, false)
  })

  it('reads the holder back from the newest claim', () => {
    const comments = [held('a', 'mac:/my repo', 3, 10), held('b', 'mac:/my repo', 1, 11)]
    assert.deepEqual(latestClaim(comments), { run: 'b', branch: 'feature/payments-t01-x', holder: 'mac:/my repo', at: Date.parse(ago(1)) })
  })
})

describe('deployPlan', () => {
  const steps = deploySteps({ deploy: ['yarn deploy:web', { run: 'yarn db:seed', once: true }, { run: 'yarn notify' }] })
  const mark = (body, minutes, id) => ({
    body,
    createdAt: new Date(NOW - minutes * 60e3).toISOString(),
    url: `https://github.com/o/r/issues/1#issuecomment-${id}`,
  })
  const actions = (comments) => deployPlan(steps, comments, 50).map((s) => s.action)

  it('reads plain and once steps from milestone.json', () => {
    assert.deepEqual(steps.map((s) => s.once), [false, true, false])
  })

  it('runs every step of a landing with no marks', () => {
    assert.deepEqual(actions([]), ['run', 'run', 'run'])
  })

  it('skips finished steps, reruns a failed or cut-off plain step and holds a cut-off once step', () => {
    const comments = [
      mark('jmr-cycle deploy start 50 0', 9, 1),
      mark('jmr-cycle deploy done 50 0', 8, 2),
      mark('jmr-cycle deploy start 50 1', 7, 3),
      mark('jmr-cycle deploy start 50 2', 6, 4),
    ]
    assert.deepEqual(actions(comments), ['skip', 'unknown', 'run'])
  })

  it('lets the owner settle a cut-off once step with a done or fail mark', () => {
    const cut = [mark('jmr-cycle deploy start 50 1', 9, 1)]
    assert.equal(actions([...cut, mark('jmr-cycle deploy done 50 1', 1, 2)])[1], 'skip')
    assert.equal(actions([...cut, mark('jmr-cycle deploy fail 50 1', 1, 2)])[1], 'run')
  })

  it('ignores marks from another landing pull request', () => {
    assert.deepEqual(actions([mark('jmr-cycle deploy done 49 0', 1, 1)]), ['run', 'run', 'run'])
  })
})

describe('leaseDecision', () => {
  const lease = { run: 'r1', holder: 'mac:/repo', expiresAt: NOW + 60e3 }

  it('lets anyone take a missing or expired lease', () => {
    assert.equal(leaseDecision(null, 'other', NOW), 'free')
    assert.equal(leaseDecision({ ...lease, expiresAt: NOW - 1 }, 'other', NOW), 'expired')
  })

  it('lets the same holder renew or take over after a crash', () => {
    assert.equal(leaseDecision(lease, 'mac:/repo', NOW), 'mine')
  })

  it('refuses a live lease held by someone else', () => {
    assert.equal(leaseDecision(lease, 'other', NOW), 'held')
  })
})

describe('reviewState', () => {
  const mark = (body, minutesAgo) => ({ body, createdAt: new Date(NOW - minutesAgo * 60e3).toISOString() })

  it('approves only the reviewed head', () => {
    const marks = [mark('jmr-cycle review round 1: approve abc1234', 5)]
    assert.equal(reviewState({ comments: marks, headSha: 'abc1234def', lastCommitAt: ago(1) }).approved, true)
    assert.equal(reviewState({ comments: marks, headSha: 'fff0000', lastCommitAt: ago(0) }).approved, false)
  })

  it('needs a fix when the newest verdict asks for changes and nothing was pushed since', () => {
    const marks = [mark('jmr-cycle review round 1: changes\n- rename x', 30)]
    const waiting = reviewState({ comments: marks, headSha: 'a1b2c3d', lastCommitAt: ago(1) })
    assert.deepEqual([waiting.needsFix, waiting.nextRound], [true, 2])
    const pushed = reviewState({ comments: marks, headSha: 'a1b2c3d', lastCommitAt: new Date(NOW - 5 * 60e3).toISOString() })
    assert.equal(pushed.needsFix, false)
  })

  it('counts rounds and ignores other comments', () => {
    const marks = [
      mark('jmr-cycle review round 1: changes', 50),
      mark('looks good to me', 40),
      mark('jmr-cycle review round 2: changes', 30),
    ]
    assert.equal(reviewState({ comments: marks, headSha: 'a', lastCommitAt: ago(0) }).nextRound, 3)
  })
})

describe('statusMarks', () => {
  it('reads final review and gate verdicts', () => {
    const comments = [
      { body: 'jmr-cycle final review abc1234: 2 findings', createdAt: ago(3) },
      { body: 'jmr-cycle gate fail abc1234', createdAt: ago(2) },
      { body: 'jmr-cycle gate pass def5678', createdAt: ago(1) },
    ]
    assert.deepEqual(statusMarks(comments), { finalReview: 'abc1234', gatePass: ['def5678'], gateFail: ['abc1234'] })
  })
})

describe('checksVerdict', () => {
  it('reads gh pr checks buckets', () => {
    assert.equal(checksVerdict([]), 'none')
    assert.equal(checksVerdict([{ bucket: 'pass' }, { bucket: 'skipping' }]), 'pass')
    assert.equal(checksVerdict([{ bucket: 'pass' }, { bucket: 'pending' }]), 'pending')
    assert.equal(checksVerdict([{ bucket: 'pending' }, { bucket: 'fail' }]), 'fail')
    assert.equal(checksVerdict([{ bucket: 'cancel' }]), 'fail')
  })
})

describe('isStaleClaim', () => {
  const comments = [{ body: 'jmr-cycle claim r1 b', createdAt: ago(30), url: 'x#issuecomment-1' }]

  it('releases a claim with no recent claim, commit or pull request', () => {
    assert.equal(isStaleClaim({ comments, lastCommitAt: ago(26), hasOpenPr: false, now: NOW }), true)
  })

  it('keeps a claim whose branch has a recent commit', () => {
    assert.equal(isStaleClaim({ comments, lastCommitAt: ago(0.1), hasOpenPr: false, now: NOW }), false)
  })

  it('keeps a claim with an open pull request', () => {
    assert.equal(isStaleClaim({ comments, lastCommitAt: null, hasOpenPr: true, now: NOW }), false)
  })
})

describe('findScenarioTitles', () => {
  it('counts ids in test titles and ignores comments and fixtures', () => {
    const source = [
      "// PAY-009 is not a title",
      "const fixture = 'PAY-008'",
      "it('PAY-001 refuses an expired card', () => {})",
      'test("PAY-002 charges once", async () => {})',
      'describe.each([1])(`PAY-003 handles %s`, () => {})',
    ].join('\n')
    const found = findScenarioTitles('PAY', 'pay.test.ts', source)
    assert.deepEqual(found.sort(), ['PAY-001', 'PAY-002', 'PAY-003'])
  })

  it('reads a title that a formatter moved onto the next line', () => {
    const source = "it(\n  'PAY-004 retries a timeout',\n  () => {},\n)"
    assert.deepEqual(findScenarioTitles('PAY', 'x.spec.ts', source), ['PAY-004'])
  })

  it('reads Gherkin scenarios and Python or Go test names', () => {
    assert.deepEqual(findScenarioTitles('PAY', 'a.feature', 'Scenario: PAY-005 refund'), ['PAY-005'])
    assert.deepEqual(findScenarioTitles('PAY', 'test_pay.py', 'def test_pay_006_refund():'), ['PAY-006'])
    assert.deepEqual(findScenarioTitles('PAY', 'pay_test.go', 'func TestPAY_007Refund(t *testing.T) {'), ['PAY-007'])
  })

  it('skips files that are not tests', () => {
    assert.deepEqual(findScenarioTitles('PAY', 'pay.ts', "it('PAY-001 x', () => {})"), [])
  })
})

describe('parseResults', () => {
  it('reads Jest and Vitest JSON reports', () => {
    const report = JSON.stringify({
      testResults: [
        {
          assertionResults: [
            { fullName: 'pay PAY-001 refuses', status: 'passed' },
            { fullName: 'pay PAY-002 charges', status: 'failed' },
            { fullName: 'pay PAY-003 later', status: 'skipped' },
          ],
        },
      ],
    })
    assert.deepEqual(parseResults('PAY', 'vitest.json', report), {
      'PAY-001': 'passed',
      'PAY-002': 'failed',
      'PAY-003': 'skipped',
    })
  })

  it('reads JUnit XML and lets a failure win over a pass', () => {
    const xml = `<testsuite>
      <testcase classname="pay" name="PAY-001 refuses"/>
      <testcase classname="pay" name="PAY-001 refuses again"><failure message="x"/></testcase>
      <testcase classname="pay" name="test_pay_002_charges"></testcase>
      <testcase classname="pay" name="PAY-003 later"><skipped/></testcase>
    </testsuite>`
    assert.deepEqual(parseResults('PAY', 'junit.xml', xml), {
      'PAY-001': 'failed',
      'PAY-002': 'passed',
      'PAY-003': 'skipped',
    })
  })
})

describe('renderStatusMarkdown', () => {
  it('lists the frontier, owner items and scenario counts', () => {
    const t1 = ticket('T01', { scenarios: ['PAY-001'] })
    const t2 = ticket('T02', { blockedBy: ['T01'] })
    const status = computeStatus({
      milestone,
      issues: [issue(t1, { labels: [{ name: 'needs:owner' }] }), issue(t2)],
      prs: [],
      titles: {},
      results: null,
    })
    const md = renderStatusMarkdown(status, { runId: 'r1', now: NOW })
    assert.match(md, /Card payments/)
    assert.match(md, /Waiting on the owner/)
    assert.match(md, /0 of 1 scenarios have a test/)
    assert.match(md, /r1/)
    assert.match(md, /"base":"main"/)
  })
})

describe('briefStatus', () => {
  it('keeps only what a cycle acts on', () => {
    const t1 = ticket('T01', { scenarios: ['PAY-001'] })
    const t2 = ticket('T02', { scenarios: ['PAY-002'] })
    const t3 = ticket('T03')
    const pr = { number: 7, url: 'u', state: 'OPEN', body: '<!-- jmr-pr {"milestone":"payments","id":"T03"} -->' }
    const issues = [issue(t1), issue(t2, { labels: [{ name: 'milestone:payments' }, { name: 'jmr:in-progress' }] }), issue(t3)]
    const status = computeStatus({ milestone, issues, prs: [pr], titles: {}, results: { 'PAY-002': 'failed' } })
    const brief = briefStatus({ ...status, statusIssue: { number: 1, url: 'https://github.com/o/r/issues/1' } })
    assert.deepEqual(brief, {
      phase: 'build',
      counts: status.counts,
      total: 3,
      frontier: ['T01'],
      busySerials: [],
      building: ['T02'],
      risk: [],
      review: [{ id: 'T03', pr: 7 }],
      owner: [],
      unclosed: [],
      scenarios: { total: 2, tested: 1, failing: ['PAY-002'] },
      statusIssue: 'https://github.com/o/r/issues/1',
    })
  })
})

describe('cyclePlan', () => {
  const brief = (extra = {}) => ({ phase: 'build', frontier: [], building: [], review: [], ...extra })
  const steps = (input) => cyclePlan({ mode: 'cycle', landing: 'none', syncOpen: false, ...input }).steps

  it('reads every build step when tickets are ready', () => {
    assert.deepEqual(steps({ brief: brief({ frontier: ['T01'], review: [{ id: 'T02', pr: 5 }] }) }), [
      'sync', 'repair', 'claim', 'fix', 'build', 'review', 'merge', 'report',
    ])
  })

  it('leaves out claim when nothing is ready or held, but keeps the pipeline for open pull requests', () => {
    assert.deepEqual(steps({ brief: brief({ review: [{ id: 'T02', pr: 5 }] }) }), ['sync', 'repair', 'fix', 'build', 'review', 'merge', 'report'])
  })

  it('adopts held tickets even with an empty frontier', () => {
    assert.ok(steps({ brief: brief({ building: ['T03'] }) }).includes('claim'))
  })

  it('keeps building while a sync pull request is open', () => {
    assert.deepEqual(steps({ syncOpen: true, brief: brief({ frontier: ['T01'] }) }), [
      'sync', 'repair', 'claim', 'build', 'review', 'merge', 'report',
    ])
  })

  it('routes close-out, a merged landing, status mode and an empty milestone', () => {
    assert.deepEqual(steps({ brief: brief({ phase: 'closeout' }) }), ['repair', 'closeout', 'report'])
    assert.deepEqual(cyclePlan({ mode: 'cycle', landing: 'merged', brief: brief({ phase: 'closeout' }) }), {
      phase: 'landed',
      steps: ['closeout', 'report'],
      actions: [{ do: 'closeout-fix' }, { do: 'gate' }, { do: 'land' }],
    })
    assert.deepEqual(steps({ mode: 'status', brief: brief({ frontier: ['T01'] }) }), ['report'])
    assert.equal(cyclePlan({ mode: 'cycle', landing: 'none', brief: brief({ phase: 'empty' }) }).publish, true)
  })
})

describe('loop pacing', () => {
  it('reads the last CYCLE_RESULT line of a report', () => {
    assert.equal(parseCycleResult('merged #4\nCYCLE_RESULT: continue\n'), 'continue')
    assert.equal(parseCycleResult('CYCLE_RESULT: waiting\nnotes\nCYCLE_RESULT: complete'), 'complete')
    assert.equal(parseCycleResult('crashed half way'), null)
    assert.equal(parseCycleResult('CYCLE_RESULT: maybe'), null)
  })

  it('reads the last progress line a cycle printed', () => {
    assert.deepEqual(parseCycleProgress('CYCLE_PROGRESS: 2/5 build\nCYCLE_RESULT: continue'), { done: 2, total: 5, phase: 'build' })
    assert.deepEqual(parseCycleProgress('CYCLE_PROGRESS: 1/5\nCYCLE_PROGRESS: 5/5 closeout'), { done: 5, total: 5, phase: 'closeout' })
    assert.deepEqual(parseCycleProgress('CYCLE_PROGRESS: 0/3'), { done: 0, total: 3, phase: null })
    assert.equal(parseCycleProgress('CYCLE_RESULT: continue'), null)
    assert.equal(parseCycleProgress('CYCLE_PROGRESS: lots'), null)
  })

  it('waits by result and retries a cycle that printed none', () => {
    const delays = { continueMs: 1, waitMs: 2, retryMs: 3 }
    assert.deepEqual(['continue', 'waiting', null].map((r) => loopDelay(r, delays)), [1, 2, 3])
  })
})

describe('install reuse', () => {
  it('skips install when the lock key matches and modules are present', () => {
    const key = lockKey([{ name: 'yarn.lock', body: 'a' }, { name: 'README.md', body: 'no' }])
    assert.equal(key, lockKey([{ name: 'yarn.lock', body: 'a' }]))
    assert.notEqual(key, lockKey([{ name: 'yarn.lock', body: 'b' }]))
    assert.equal(lockKey([]), 'none')
    assert.equal(installDecision({ previousKey: key, currentKey: key, hasModules: true }), 'skip')
    assert.equal(installDecision({ previousKey: key, currentKey: key, hasModules: false }), 'run')
    assert.equal(installDecision({ previousKey: '', currentKey: key, hasModules: true }), 'run')
  })

  it('plans a review as soon as a pull request exists, a merge as each one is approved and a sync that blocks nothing', () => {
    const brief = { frontier: ['T02'], building: ['T01'], review: [{ id: 'T03', pr: 9 }] }
    const plan = cyclePlan({ mode: 'cycle', landing: 'none', syncOpen: true, brief })
    assert.deepEqual(plan.actions.find((action) => action.do === 'review'), { do: 'review', prs: [9], when: 'as-each-pr-opens' })
    assert.deepEqual(plan.actions.find((action) => action.do === 'merge'), { do: 'merge', prs: [9], when: 'as-each-review-approves' })
    assert.deepEqual(plan.actions.find((action) => action.do === 'sync'), { do: 'sync', blocks: 'nothing', open: true })
    assert.equal(plan.actions.at(-1).do, 'wave-gate')
  })
})

describe('heartbeats', () => {
  const claim = { body: 'jmr-cycle claim r1 b', createdAt: ago(2), url: 'x#issuecomment-1' }
  const beat = (run, hours) => ({ body: heartbeatLine(run), createdAt: ago(hours), url: 'x#issuecomment-9' })

  it('keeps a claim fresh while its run posts heartbeats', () => {
    assert.equal(isStaleClaim({ comments: [claim, beat('r1', 0.2)], lastCommitAt: null, hasOpenPr: false, now: NOW }), false)
    assert.equal(decideClaim([claim, beat('r1', 0.2)], 'r1', NOW).won, true)
  })

  it('ignores a heartbeat from another run or an old one', () => {
    assert.equal(isStaleClaim({ comments: [claim, beat('r2', 0.2)], lastCommitAt: null, hasOpenPr: false, now: NOW }), true)
    assert.equal(isStaleClaim({ comments: [claim, beat('r1', 1.5)], lastCommitAt: null, hasOpenPr: false, now: NOW }), true)
  })
})

describe('risk', () => {
  it('accepts true or false and carries it to the issue and the brief', () => {
    const t = { id: 'T01', title: 'Charge a card', body: 'b', risk: true }
    assert.deepEqual(validateTickets(milestone, [t]), [])
    assert.match(validateTickets(milestone, [{ ...t, risk: 'yes' }]).join(), /risk must be true or false/)
    const body = buildIssueBody('payments', t)
    assert.equal(parseMarker('jmr-ticket', body).risk, true)
    const issue = { number: 1, title: '[payments] T01 Charge a card', body, state: 'OPEN', labels: [], url: 'u' }
    const status = computeStatus({ milestone, issues: [issue], prs: [], titles: {}, results: null })
    assert.deepEqual(briefStatus(status).risk, ['T01'])
  })
})

describe('tierFor', () => {
  it('keeps routine work on worker and sends risky, retried and third-round work to planner', () => {
    assert.equal(tierFor({ role: 'build' }), 'worker')
    assert.equal(tierFor({ role: 'build', risk: true }), 'planner')
    assert.equal(tierFor({ role: 'build', retry: true }), 'planner')
    assert.equal(tierFor({ role: 'fix', round: 1 }), 'worker')
    assert.equal(tierFor({ role: 'fix', round: 2 }), 'worker')
    assert.equal(tierFor({ role: 'fix', round: 3 }), 'planner')
    assert.equal(tierFor({ role: 'review' }), 'worker')
    assert.equal(tierFor({ role: 'review', risk: true }), 'planner')
    assert.equal(tierFor({ role: 'spec-check' }), 'worker')
  })
})

describe('loopGate', () => {
  const brief = (over = {}) => ({ phase: 'build', frontier: [], building: [], review: [], owner: [], ...over })

  it('starts an agent only when one can act', () => {
    assert.equal(loopGate({ brief: brief({ frontier: ['T01'] }), landing: 'none', statusOpen: true }), 'run')
    assert.equal(loopGate({ brief: brief({ building: ['T01'] }), landing: 'none', statusOpen: true }), 'run')
    assert.equal(loopGate({ brief: brief({ review: [{ id: 'T01', pr: 5 }] }), landing: 'none', statusOpen: true }), 'run')
    assert.equal(loopGate({ brief: brief({ phase: 'closeout' }), landing: 'none', statusOpen: true }), 'run')
    assert.equal(loopGate({ brief: brief({ phase: 'empty' }), landing: 'none', statusOpen: true }), 'run')
  })

  it('waits without an agent on CI, on the owner and after the milestone finished', () => {
    const review = brief({ review: [{ id: 'T01', pr: 5 }] })
    assert.equal(loopGate({ brief: review, landing: 'none', statusOpen: true, ciPending: new Set([5]) }), 'idle-ci')
    assert.equal(loopGate({ brief: brief({ owner: [{ id: 'T02' }] }), landing: 'none', statusOpen: true }), 'idle-owner')
    assert.equal(loopGate({ brief: brief(), landing: 'merged', statusOpen: false }), 'complete')
    assert.equal(loopGate({ brief: brief(), landing: 'merged', statusOpen: true }), 'run')
  })
})

describe('loopStop', () => {
  it('stops at the cycle and hour caps and never with both off', () => {
    const at = Date.parse('2026-10-10T00:00:00Z')
    assert.equal(loopStop({ cycle: 41, startedAt: at, now: at, maxCycles: 40, maxHours: 12 }), 'reached --max-cycles 40')
    assert.equal(loopStop({ cycle: 2, startedAt: at, now: at + 12 * HOUR, maxCycles: 40, maxHours: 12 }), 'reached --max-hours 12')
    assert.equal(loopStop({ cycle: 2, startedAt: at, now: at + HOUR, maxCycles: 40, maxHours: 12 }), null)
    assert.equal(loopStop({ cycle: 999, startedAt: at, now: at + 99 * HOUR, maxCycles: 0, maxHours: 0 }), null)
  })
})

describe('carried-over approvals', () => {
  it('counts rounds by number so a carried-over approval is not a new round', () => {
    const c = (body, hours) => ({ body, createdAt: ago(hours) })
    const comments = [c('jmr-cycle review round 1: approve aaaaaaa', 0.5), c('jmr-cycle review round 1: approve bbbbbbb', 0.1)]
    const state = reviewState({ comments, headSha: 'bbbbbbb', lastCommitAt: ago(0.2) })
    assert.equal(state.rounds, 1)
    assert.equal(state.nextRound, 2)
    assert.equal(state.approved, true)
  })
})
