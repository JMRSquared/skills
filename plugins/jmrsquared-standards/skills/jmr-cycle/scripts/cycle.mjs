#!/usr/bin/env node
// jmr-cycle: tracker, claims and status for a milestone. Run from the repo root
// (the orchestrator worktree). `node cycle.mjs help` lists commands.

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  LABELS,
  briefStatus,
  buildIssueBody,
  contextMediaRefs,
  checksVerdict,
  claimLine,
  computeStatus,
  cyclePlan,
  decideClaim,
  deployMark,
  deployPlan,
  deploySteps,
  leaseDecision,
  findScenarioTitles,
  isStaleClaim,
  isTestFile,
  issueTitle,
  isSlug,
  reviewState,
  statusMarks,
  latestClaim,
  LEGACY_TICKET_TYPES,
  loopDelay,
  marker,
  mergeResults,
  milestoneLabel,
  parseCycleProgress,
  parseCycleResult,
  parseMarker,
  parseResults,
  renderStatusMarkdown,
  shouldSkipDir,
  ticketBranch,
  ticketPrs,
  validateMilestone,
  validateTickets,
  CLAIM_TTL_LABEL,
  LOCKFILE_NAMES,
  installDecision,
  lockKey,
  heartbeatLine,
  loopGate,
  loopStop,
  tierFor,
} from './lib.mjs'

const GH = process.env.JMR_CYCLE_GH || 'gh'
const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STEP_FILES = {
  sync: 'steps/1-sync.md',
  repair: 'steps/2-repair.md',
  claim: 'steps/4-claim.md',
  fix: 'steps/5-fix.md',
  build: 'steps/6-build.md',
  review: 'steps/7-review.md',
  merge: 'steps/8-merge.md',
  closeout: 'steps/9-closeout.md',
  report: 'steps/10-report.md',
}
// Lets a rival run's claim comment land before this run reads the thread back.
const SETTLE_MS = Number(process.env.JMR_CYCLE_SETTLE_MS ?? 4000)
const EXIT = { ok: 0, error: 1, invalid: 2, lost: 3, unclaimable: 4, notGithub: 5, conflict: 6 }
const GITHUB_REQUIRED =
  'agents-execute and jmr-cycle need a GitHub repository you can push to: GitHub issues hold the tickets and claims, ' +
  'and pull requests carry every review. Ask the owner to put the project on GitHub and grant write access, ' +
  'sign in with gh auth login, then run it again.'
const WRITE_ROLES = new Set(['admin', 'maintain', 'write'])

const HELP = `node cycle.mjs <command> [flags]

  preflight                                      fail with exit 5 unless this is a GitHub repo you can push to
  milestones                                     open milestones in this repo (from status issues)
  lease     --milestone <slug> --run <id> --holder <h> [--minutes 120]
                                                 take, renew or take over the one-orchestrator lease (git ref
                                                 refs/jmr-leases/<slug>); exit 3 when another holder has it
  unlease   --milestone <slug> --run <id>        give the lease back when this run holds it
  marks     --pr <n> | --milestone <slug>        trusted review verdicts on a pull request, or final review and
                                                 gate verdicts on the status issue
  landing   --milestone <slug>                   state of the pull request from milestone/<slug> into its base
  checks    --pr <n> [--wait] [--timeout-minutes 60]
                                                 CI verdict: pass, fail, pending or none (no checks configured)
  finish    --milestone <slug> --pr <n>          close the status issue after the landing merge
  validate  --milestone <slug> [--tickets f]     check milestone.json and a tickets file
  publish   --milestone <slug> --tickets f [--dry-run]
                                               create or update ticket issues and the status issue. A local
                                               picture or video embedded in a ticket body is uploaded as a
                                               comment (gh 2.99 or newer). A missing file is left as a path
  status    --milestone <slug> [--json | --brief] [--results-dir d] [--write --run <id>]
                                               state, frontier and scenarios; --brief prints only what a cycle acts
                                               on; --write updates the status issue
  tick      --milestone <slug> --holder <h> [--run id] [--max 6]
                                               a cycle's fixed part in one call: lease, workspace, orchestrator,
                                               install, base sync, repair, release-stale, claims; prints the work
                                               list (build, fix, review, merge) and starts a lease keepalive
  refill    --milestone <slug> --holder <h> --run <id> --dir <orchestrator> [--max n]
                                               repair, claim newly unblocked tickets and sort open pull requests
  merge     --milestone <slug> --pr <n> --run-dir <dir> [--timeout-minutes 60]
                                               merge one approved pull request: catch up when behind, check, carry
                                               the approval over, wait for its CI, squash and close; exit 6 conflict
  heartbeat --milestone <slug> --ticket T03 --run <id>   keep a claim fresh while no commit is ready to push
  resume                                         open milestones to loop on and milestone branches never published
  keepalive --milestone <slug> --run <id> --holder <h> --run-dir <dir>
                                               renew the lease every 30 minutes while the run folder exists
  next      --milestone <slug> [--status] [--brief]
                                               the cycle's state in brief and the step files to read, in order
  loop      --milestone <slug> [--prompt p] [--continue-seconds 120] [--wait-minutes 60] [--retry-minutes 5]
            [--poll-minutes 5] [--max-cycles 40] [--max-hours 12] [--cycle-hours 3] [--max-waiting 3]
            [--max-failures 3] [--no-precheck] [-- <agent command>]
                                               run one cycle per fresh agent session (default: claude -p) until
                                               a cycle reports complete; asks GitHub first and starts no agent when
                                               nothing can move; prints one JSON line per cycle or idle check
  workspace --milestone <slug> --holder <h> --run <id> [--prune]
                                               create and print this run's folder; --prune removes the folders
                                               and worktrees of this holder's earlier runs (hold the lease first)
  claim     --milestone <slug> --ticket T03 --run <id> [--holder <h>] [--branch b]
                                               exit 0 won or adopted (a crashed run with the same holder had it),
                                               3 taken or lost, 4 closed or waiting on the owner
  repair    --milestone <slug>                   close tickets whose pull request merged before close ran
  release-stale --milestone <slug> --run <id>    release claims with no commit or heartbeat in 60 minutes
  install   --milestone <slug> --to <dir> [--from <dir>]
                                               install packages in a worktree: hard-link node_modules from
                                               --from when its lockfiles match, otherwise run milestone.json install
  close     --milestone <slug> --ticket T03 --pr <n>
  escalate  --milestone <slug> (--ticket T03 | --status) --question-file f
  deploy    --milestone <slug> --pr <landing pr>  run the milestone.json deploy steps not yet done for this
                                               landing; exit 1 a step failed, 4 a once step was cut off

Commands that read milestone.json look in docs/milestones/<slug>/ under the current directory, or under --dir.
Exit codes: 0 ok, 1 a git, gh or deploy command failed, 2 invalid input, 3 claim or lease held by another run,
4 ticket closed, waiting on the owner or not approved, 5 not a GitHub repository you can push to, 6 merge conflict.`

const die = (message, code = EXIT.error) => {
  process.stderr.write(`jmr-cycle: ${message}\n`)
  process.exit(code)
}

const parseArgs = (argv) => {
  const flags = {}
  const positional = []
  const split = argv.indexOf('--')
  const rest = split === -1 ? [] : argv.slice(split + 1)
  if (split !== -1) argv = argv.slice(0, split)
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) positional.push(arg)
    else if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) flags[arg.slice(2)] = true
    else flags[arg.slice(2)] = argv[++i]
  }
  return { command: positional[0], flags, rest }
}

const run = (cmd, args, { input, env, allowFail = false } = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', input, env, maxBuffer: 64 * 1024 * 1024 })
  if (r.error) die(`${cmd} could not start: ${r.error.message}. Install it and sign in (gh auth login).`)
  if (r.status !== 0 && !allowFail) die(`${cmd} ${args.join(' ')} failed: ${(r.stderr || r.stdout).trim()}`)
  return r
}
const gh = (args, opts) => run(GH, args, opts).stdout
const ghJson = (args) => JSON.parse(gh(args) || 'null')
const print = (data) => process.stdout.write(`${typeof data === 'string' ? data : JSON.stringify(data, null, 2)}\n`)
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

const need = (flags, ...names) => {
  for (const n of names) if (!flags[n] || flags[n] === true) die(`--${n} is required`, EXIT.invalid)
}

const loadMilestone = (flags) => {
  need(flags, 'milestone')
  const file = path.join(flags.dir ?? process.cwd(), 'docs', 'milestones', flags.milestone, 'milestone.json')
  if (!existsSync(file)) die(`${file} not found. Run from a worktree of the milestone/<slug> branch.`, EXIT.invalid)
  const milestone = JSON.parse(readFileSync(file, 'utf8'))
  const errors = validateMilestone(milestone)
  if (milestone.slug !== flags.milestone) errors.push(`slug "${milestone.slug}" does not match --milestone ${flags.milestone}`)
  if (errors.length) die(`invalid ${file}:\n- ${errors.join('\n- ')}`, EXIT.invalid)
  return milestone
}

// Written into node_modules so a worktree that was installed or linked once is
// not installed again until its lockfiles change.
const INSTALL_STAMP = path.join('node_modules', '.jmr-install-key')

const readLockfiles = (dir) =>
  LOCKFILE_NAMES.filter((name) => existsSync(path.join(dir, name))).map((name) => ({ name, body: readFileSync(path.join(dir, name), 'utf8') }))

// Every node_modules folder that is not inside another one, relative to dir.
const moduleDirs = (dir) => {
  const found = []
  const walk = (rel) => {
    for (const entry of readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === '.git') continue
      const child = path.join(rel, entry.name)
      if (entry.name === 'node_modules') found.push(child)
      else walk(child)
    }
  }
  walk('')
  return found
}

// Hard links make a 2 GB node_modules appear in seconds. Workspace links in it
// are relative, so they resolve inside the new worktree. Where cp cannot link
// (another filesystem, BSD cp), the caller installs instead.
const linkModules = (from, to) => {
  for (const rel of moduleDirs(from)) {
    const target = path.join(to, rel)
    if (!existsSync(path.dirname(target))) continue
    rmSync(target, { recursive: true, force: true })
    if (run('cp', ['-al', path.join(from, rel), target], { allowFail: true }).status !== 0) {
      rmSync(path.join(to, 'node_modules'), { recursive: true, force: true })
      return false
    }
  }
  return true
}

const ticketList = (parsed) => (Array.isArray(parsed) ? parsed : parsed?.tickets) ?? []

// Ids of tickets committed at HEAD with an old type. They keep it; only tickets
// added since then must be a feature or a fix.
const committedLegacyIds = (file) => {
  const relative = path.relative(process.cwd(), path.resolve(file))
  const r = run('git', ['show', `HEAD:./${relative}`], { allowFail: true })
  if (r.status !== 0) return new Set()
  try {
    const committed = ticketList(JSON.parse(r.stdout))
    return new Set(committed.filter((t) => LEGACY_TICKET_TYPES.includes(t.type)).map((t) => t.id))
  } catch {
    return new Set()
  }
}

const loadTickets = (milestone, file) => {
  const tickets = ticketList(JSON.parse(readFileSync(file, 'utf8')))
  const errors = validateTickets(milestone, tickets, { legacyIds: committedLegacyIds(file) })
  if (errors.length) die(`invalid ${file}:\n- ${errors.join('\n- ')}`, EXIT.invalid)
  return tickets
}

const listMilestoneIssues = (slug) =>
  ghJson(['issue', 'list', '--label', milestoneLabel(slug), '--state', 'all', '--limit', '1000', '--json', 'number,title,body,state,labels,url'])

const permissions = new Map()
let viewer
// Comments and pull requests from accounts without write access are data, never
// claims, verdicts or work to merge. Lookup failures are not cached, so one API
// hiccup cannot hide this run's own claim from it.
const canWrite = (login) => {
  if (!login) return false
  viewer ??= JSON.parse(run(GH, ['api', 'user'], { allowFail: true }).stdout || '{}').login ?? null
  if (login === viewer) return true
  if (!permissions.has(login)) {
    const r = run(GH, ['api', `repos/{owner}/{repo}/collaborators/${login}/permission`], { allowFail: true })
    if (r.status !== 0) return false
    const body = JSON.parse(r.stdout)
    permissions.set(login, WRITE_ROLES.has(body.role_name) || WRITE_ROLES.has(body.permission))
  }
  return permissions.get(login)
}
const trusted = (comments) => comments.filter((c) => canWrite(c.author?.login))

const listPrs = (milestone, state) =>
  ghJson([
    'pr', 'list', '--base', milestone.branch, '--state', state, '--limit', '200',
    '--json', 'number,url,state,headRefName,headRefOid,body,title,isCrossRepository,author',
  ]).filter((pr) => !pr.isCrossRepository && canWrite(pr.author?.login))
const listOpenPrs = (milestone) => listPrs(milestone, 'open')
const mergedTicketPrs = (milestone) => ticketPrs(milestone.slug, listPrs(milestone, 'merged')).merged

const GIT_IDENTITY = { ...process.env, GIT_AUTHOR_NAME: 'jmr-cycle', GIT_AUTHOR_EMAIL: 'jmr-cycle@localhost', GIT_COMMITTER_NAME: 'jmr-cycle', GIT_COMMITTER_EMAIL: 'jmr-cycle@localhost' }
const leaseRef = (slug) => `refs/jmr-leases/${slug}`
const readLease = (ref) => {
  const ls = run('git', ['ls-remote', 'origin', ref])
  const sha = ls.stdout.trim().split(/\s+/)[0]
  if (!sha) return null
  run('git', ['fetch', '--quiet', '--no-write-fetch-head', 'origin', ref])
  try {
    return { sha, ...JSON.parse(run('git', ['log', '-1', '--format=%B', sha]).stdout) }
  } catch {
    return { sha, run: null, holder: null, expiresAt: 0 }
  }
}

const viewComments = (n, fields = 'comments') => {
  const view = ghJson(['issue', 'view', String(n), '--json', fields])
  return { ...view, comments: trusted(view.comments ?? []) }
}

// Found by label rather than milestone.json, so it works before the worktree
// exists and after the milestone branch is deleted.
const statusIssueBySlug = (slug) => {
  const issues = ghJson([
    'issue', 'list', '--label', LABELS.status, '--label', milestoneLabel(slug), '--state', 'all', '--limit', '50',
    '--json', 'number,body,state,url,labels',
  ]).filter((i) => parseMarker('jmr-status', i.body)?.milestone === slug)
  const sorted = issues.sort((a, b) => (a.state === b.state ? a.number - b.number : a.state === 'OPEN' ? -1 : 1))
  return sorted[0] ?? die(`no status issue for milestone ${slug}; run publish first`, EXIT.invalid)
}

const issueNumber = (url) => Number(/\/issues\/(\d+)/.exec(url)?.[1] ?? die(`unexpected gh output: ${url}`))

const ticketIssues = (slug, issues) => {
  const byId = new Map()
  for (const issue of [...issues].sort((a, b) => a.number - b.number)) {
    const data = parseMarker('jmr-ticket', issue.body)
    if (data?.milestone === slug && !byId.has(data.id)) byId.set(data.id, issue)
  }
  return byId
}

const statusIssueOf = (slug, issues) =>
  issues
    .filter((i) => i.state === 'OPEN' && parseMarker('jmr-status', i.body)?.milestone === slug)
    .sort((a, b) => a.number - b.number)[0] ?? null

const findTicket = (milestone, id) => {
  const issue = ticketIssues(milestone.slug, listMilestoneIssues(milestone.slug)).get(id)
  if (!issue) die(`no issue for ticket ${id} in milestone ${milestone.slug}`, EXIT.invalid)
  return issue
}

const ensureLabels = (slug) => {
  const labels = [
    [milestoneLabel(slug), '1d76db', `jmr-cycle milestone ${slug}`],
    [LABELS.ticket, 'c5def5', 'jmr-cycle ticket'],
    [LABELS.claim, 'fbca04', 'A jmr-cycle run is building this'],
    [LABELS.owner, 'd93f0b', 'Waiting on the owner'],
    [LABELS.status, '0e8a16', 'jmr-cycle status issue'],
  ]
  for (const [name, color, description] of labels) {
    gh(['label', 'create', name, '--color', color, '--description', description, '--force'])
  }
}

const closeTicket = (issue, pr) => {
  const n = String(issue.number)
  if (issue.state === 'OPEN') gh(['issue', 'close', n, '--comment', `Done in #${pr}`])
  gh(['issue', 'edit', n, '--remove-label', LABELS.claim], { allowFail: true })
}

// Runs live under a folder per milestone and holder, so pruning never reaches
// a run another checkout or another milestone's loop still owns.
const holderRuns = (slug, holder) =>
  path.join(tmpdir(), 'jmr-cycle', slug, createHash('sha256').update(holder).digest('hex').slice(0, 12))
const isInside = (child, parent) => {
  const rel = path.relative(parent, child)
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel)
}
const RUN_ID = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/
const realOrSelf = (p) => (existsSync(p) ? realpathSync(p) : p)
const worktreePaths = () =>
  run('git', ['worktree', 'list', '--porcelain'], { allowFail: true })
    .stdout.split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => realOrSelf(line.slice('worktree '.length)))

const landingState = (slug) => {
  const data = parseMarker('jmr-status', statusIssueBySlug(slug).body)
  data.base ??= ghJson(['repo', 'view', '--json', 'defaultBranchRef']).defaultBranchRef.name
  const prs = ghJson([
    'pr', 'list', '--head', data.branch, '--base', data.base, '--state', 'all', '--limit', '100',
    '--json', 'number,url,state,headRefOid,isCrossRepository,body',
  ])
    // The owner may merge the milestone branch into the base early to ship part of it, so only
    // the close-out pull request (the one with the jmr-land marker) counts as the landing.
    .filter((pr) => !pr.isCrossRepository && parseMarker('jmr-land', pr.body)?.milestone === slug)
  const pr = prs.find((p) => p.state === 'OPEN') ?? prs.find((p) => p.state === 'MERGED') ?? null
  return { state: pr ? pr.state.toLowerCase() : 'none', number: pr?.number ?? null, url: pr?.url ?? null, headSha: pr?.headRefOid ?? null, base: data.base, branch: data.branch }
}

const readStatus = (milestone, flags) => {
  const issues = listMilestoneIssues(milestone.slug)
  const results = flags['results-dir'] ? readResults(flags['results-dir'], milestone.scenarioPrefix) : null
  const titles = scanTitles(flags.dir ?? process.cwd(), milestone.scenarioPrefix)
  const openPrs = listOpenPrs(milestone)
  const status = computeStatus({ milestone, issues, prs: [...openPrs, ...listPrs(milestone, 'merged')], titles, results })
  const statusIssue = statusIssueOf(milestone.slug, issues)
  status.statusIssue = statusIssue ? { number: statusIssue.number, url: statusIssue.url } : null
  return { status, statusIssue, openPrs }
}

const createIssue = (title, body, labels) =>
  issueNumber(gh(['issue', 'create', '--title', title, '--body-file', '-', ...labels.flatMap((l) => ['--label', l])], { input: body }).trim())

const contextFiles = (body) => {
  const root = path.resolve(process.cwd())
  const files = []
  for (const ref of contextMediaRefs(body)) {
    const absolute = path.resolve(root, ref)
    const inside = absolute === root || absolute.startsWith(`${root}${path.sep}`)
    if (!inside || !existsSync(absolute) || files.includes(absolute)) continue
    files.push(absolute)
  }
  return files
}

const attachContext = (number, body) => {
  const files = contextFiles(body)
  if (files.length === 0) return []
  const view = ghJson(['issue', 'view', String(number), '--json', 'comments'])
  const postedText = (view.comments ?? []).map((entry) => entry.body ?? '').join('\n')
  const pending = files.filter((file) => !postedText.includes(`jmr-context ${path.basename(file)}`))
  if (pending.length === 0) return []
  const lines = pending.map((file) => `<!-- jmr-context ${path.basename(file)} -->\n![${path.basename(file)}](${file})`)
  const posted = run(
    GH,
    ['issue', 'comment', String(number), '--body-file', '-', ...pending.flatMap((file) => ['--attach', file])],
    { input: `${lines.join('\n\n')}\n`, allowFail: true },
  )
  if (posted.status !== 0) {
    const detail = (posted.stderr || posted.stdout || '').trim()
    process.stderr.write(`jmr-cycle: left pictures in the issue body; gh did not attach them (${detail})\n`)
    return []
  }
  return pending
}

const scanTitles = (root, prefix) => {
  const titles = {}
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!shouldSkipDir(entry.name) && !entry.name.startsWith('.')) walk(full)
        continue
      }
      const rel = path.relative(root, full)
      if (!entry.isFile() || !isTestFile(rel) || statSync(full).size > 1024 * 1024) continue
      for (const id of findScenarioTitles(prefix, rel, readFileSync(full, 'utf8'))) (titles[id] ??= []).push(rel)
    }
  }
  walk(root)
  return titles
}

const readResults = (dir, prefix) => {
  if (!existsSync(dir)) return null
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') || f.endsWith('.xml'))
  if (files.length === 0) {
    process.stderr.write(`jmr-cycle: no .json or .xml test reports in ${dir}; pass and fail stay unknown\n`)
    return null
  }
  const maps = []
  for (const f of files) {
    try {
      maps.push(parseResults(prefix, f, readFileSync(path.join(dir, f), 'utf8')))
    } catch (err) {
      process.stderr.write(`jmr-cycle: skipped unreadable report ${f}: ${err.message}\n`)
    }
  }
  return mergeResults(maps)
}


// ---- shared by the single commands and by tick, refill and merge ----

const LEASE_MINUTES = 120

// The loop's pre-check, from GitHub alone: the owner's checkout may not hold the
// milestone files, so the milestone comes from the status issue's marker. Any
// error starts the agent as before. The signature changes when anything an
// agent could act on changes.
const loopGateFor = (slug) => {
  try {
    const statusIssue = statusIssueBySlug(slug)
    const data = parseMarker('jmr-status', statusIssue.body)
    const landing = landingState(slug).state
    const milestone = { slug, title: slug, base: data.base, branch: data.branch, land: 'merge' }
    const issues = listMilestoneIssues(slug)
    const openPrs = listOpenPrs(milestone)
    const status = computeStatus({ milestone, issues, prs: [...openPrs, ...listPrs(milestone, 'merged')], titles: {}, results: null })
    const brief = briefStatus(status)
    const ciPending = new Set()
    for (const row of brief.review) {
      const r = run(GH, ['pr', 'checks', String(row.pr), '--json', 'name,bucket'], { allowFail: true })
      if (r.stdout.trim() && checksVerdict(JSON.parse(r.stdout)) === 'pending') ciPending.add(row.pr)
    }
    const gate = loopGate({ brief, landing, statusOpen: statusIssue.state === 'OPEN', ciPending })
    const heads = openPrs.map((pr) => `${pr.number}:${pr.headRefOid ?? ''}`).sort()
    return { gate, signature: JSON.stringify([landing, brief.counts, brief.frontier, brief.building, brief.review, brief.owner, heads]) }
  } catch {
    return { gate: 'run', signature: null }
  }
}

const takeLease = (slug, runId, holder, minutes = LEASE_MINUTES) => {
  const ref = leaseRef(slug)
  const current = readLease(ref)
  const decision = leaseDecision(current, holder, Date.now())
  if (decision === 'held') return { code: EXIT.lost, out: { result: 'held', holder: current.holder, run: current.run } }
  const expiresAt = Date.now() + minutes * 60e3
  const tree = run('git', ['mktree'], { input: '' }).stdout.trim()
  const commit = run('git', ['commit-tree', tree, '-m', JSON.stringify({ run: runId, holder, expiresAt })], { env: GIT_IDENTITY }).stdout.trim()
  // Compare-and-swap on the server: the push fails when another run moved the
  // ref since it was read. --no-verify skips repo hooks; this ref holds no code.
  const push = run('git', ['push', '--quiet', '--no-verify', `--force-with-lease=${ref}:${current?.sha ?? ''}`, 'origin', `${commit}:${ref}`], {
    allowFail: true,
  })
  if (push.status !== 0) return { code: EXIT.lost, out: { result: 'lost' } }
  const result = { free: 'won', expired: 'won', mine: current?.run === runId ? 'renewed' : 'took-over' }[decision]
  return { code: EXIT.ok, out: { result, expiresAt } }
}

const makeWorkspace = (slug, holder, runId, prune) => {
  if (!isSlug(slug)) die(`--milestone must be a milestone slug, got "${slug}"`, EXIT.invalid)
  if (!RUN_ID.test(runId)) die(`--run must be letters, digits, dots, dashes or underscores, got "${runId}"`, EXIT.invalid)
  const root = holderRuns(slug, holder)
  const runDir = path.join(root, runId)
  mkdirSync(path.join(runDir, 'results'), { recursive: true })
  const removed = []
  if (prune) {
    const realRoot = realpathSync(root)
    const realRun = realpathSync(runDir)
    for (const wt of worktreePaths()) {
      if (!isInside(wt, realRoot) || wt === realRun || isInside(wt, realRun)) continue
      run('git', ['worktree', 'remove', '--force', wt], { allowFail: true })
      removed.push(wt)
    }
    run('git', ['worktree', 'prune'], { allowFail: true })
    for (const entry of readdirSync(root)) {
      if (entry === runId) continue
      rmSync(path.join(root, entry), { recursive: true, force: true })
      removed.push(path.join(root, entry))
    }
  }
  return { runDir, removed }
}

const installInto = (milestone, to, from) => {
  const currentKey = lockKey(readLockfiles(to))
  const stamp = path.join(to, INSTALL_STAMP)
  const ownKey = existsSync(stamp) ? readFileSync(stamp, 'utf8').trim() : ''
  if (installDecision({ previousKey: ownKey, currentKey, hasModules: existsSync(path.join(to, 'node_modules')) }) === 'skip') {
    return { install: 'skip', key: currentKey }
  }
  const fromKey = from ? lockKey(readLockfiles(from)) : ''
  const canLink =
    from && currentKey !== 'none' && installDecision({ previousKey: fromKey, currentKey, hasModules: existsSync(path.join(from, 'node_modules')) }) === 'skip'
  if (canLink && linkModules(from, to)) {
    writeFileSync(stamp, currentKey)
    return { install: 'linked', from, key: currentKey }
  }
  if (!milestone.install) return { install: 'none' }
  // Install output goes to stderr so stdout stays one JSON report.
  const r = spawnSync(milestone.install, { shell: true, cwd: to, stdio: ['ignore', 2, 2] })
  if (r.status !== 0) die(`${milestone.install} failed in ${to}`)
  if (currentKey !== 'none' && existsSync(path.join(to, 'node_modules'))) writeFileSync(stamp, currentKey)
  return { install: 'ran', key: currentKey }
}

const claimTicket = (milestone, id, runId, holder, branchFlag = null) => {
  const issue = findTicket(milestone, id)
  const n = String(issue.number)
  const view = viewComments(n, 'state,labels,comments')
  const labels = view.labels.map((l) => l.name)
  const previous = latestClaim(view.comments)
  const data = parseMarker('jmr-ticket', issue.body)
  const branch =
    branchFlag ??
    previous?.branch ??
    ticketBranch(milestone.slug, { id, title: issue.title.replace(/^\[[^\]]*\]\s*T\d+\s*/, ''), type: data?.type })
  const base = { ticket: id, issue: issue.number, branch, resumeBranch: previous?.branch ?? null, risk: data?.risk === true }
  if (view.state === 'CLOSED') return { code: EXIT.unclaimable, out: { ...base, result: 'closed' } }
  if (labels.includes(LABELS.owner)) return { code: EXIT.unclaimable, out: { ...base, result: 'owner' } }
  if (labels.includes(LABELS.claim)) {
    const held = decideClaim(view.comments, runId, Date.now(), holder)
    if (held.won) return { code: EXIT.ok, out: { ...base, result: 'won' } }
    if (held.adopted) {
      // A fresh claim line restarts the stale-claim clock for this run.
      gh(['issue', 'comment', n, '--body', claimLine(runId, branch, holder)])
      return { code: EXIT.ok, out: { ...base, result: 'adopted', previousRun: held.winner.run } }
    }
    return { code: EXIT.lost, out: { ...base, result: 'taken', holder: held.winner } }
  }
  gh(['issue', 'edit', n, '--add-label', LABELS.claim])
  gh(['issue', 'comment', n, '--body', claimLine(runId, branch, holder)])
  sleep(SETTLE_MS)
  const after = viewComments(n)
  const decision = decideClaim(after.comments, runId, Date.now(), holder)
  for (const cid of decision.mine) gh(['api', '-X', 'DELETE', `repos/{owner}/{repo}/issues/comments/${cid}`], { allowFail: true })
  if (decision.won) return { code: EXIT.ok, out: { ...base, result: 'won' } }
  return { code: EXIT.lost, out: { ...base, result: 'lost', holder: decision.winner } }
}

const releaseStale = (milestone, runId) => {
  const prIds = new Set(listOpenPrs(milestone).map((pr) => parseMarker('jmr-pr', pr.body)?.id).filter(Boolean))
  const released = []
  for (const [id, issue] of ticketIssues(milestone.slug, listMilestoneIssues(milestone.slug))) {
    const labels = issue.labels.map((l) => l.name)
    if (issue.state !== 'OPEN' || !labels.includes(LABELS.claim)) continue
    const { comments } = viewComments(issue.number)
    const branch = latestClaim(comments)?.branch
    let lastCommitAt = null
    if (branch && run('git', ['fetch', '--quiet', 'origin', branch], { allowFail: true }).status === 0) {
      lastCommitAt = run('git', ['log', '-1', '--format=%cI', `origin/${branch}`], { allowFail: true }).stdout.trim() || null
    }
    if (!isStaleClaim({ comments, lastCommitAt, hasOpenPr: prIds.has(id), now: Date.now() })) continue
    gh(['issue', 'edit', String(issue.number), '--remove-label', LABELS.claim])
    gh(['issue', 'comment', String(issue.number), '--body', `jmr-cycle release ${runId}: no progress in ${CLAIM_TTL_LABEL}`])
    released.push({ id, number: issue.number, branch: branch ?? null })
  }
  return released
}

const repairTickets = (milestone) => {
  const merged = mergedTicketPrs(milestone)
  const closed = []
  for (const [id, issue] of ticketIssues(milestone.slug, listMilestoneIssues(milestone.slug))) {
    const pr = merged.get(id)
    if (issue.state !== 'OPEN' || !pr) continue
    closeTicket(issue, pr.number)
    closed.push({ id, issue: issue.number, pr: pr.number })
  }
  return closed
}


// ---- tick, refill and merge: the fixed parts of a cycle in one call each ----

const git = (cwd, args, opts = {}) => run('git', ['-C', cwd, ...args], opts)
const shell = (cwd, command, env) => spawnSync('sh', ['-c', command], { cwd, env: env ? { ...process.env, ...env } : process.env, stdio: ['ignore', 2, 2] }).status === 0
const checkCommands = (milestone) => (milestone.check?.length ? milestone.check : milestone.gate)
const conflictedFiles = (cwd) => git(cwd, ['diff', '--name-only', '--diff-filter=U'], { allowFail: true }).stdout.trim().split('\n').filter(Boolean)
const GENERATED = /(^|\/)(yarn\.lock|pnpm-lock\.yaml|package-lock\.json|bun\.lock|Cargo\.lock|go\.sum|poetry\.lock)$|\.generated\.|(^|\/)(codemap|schema)\.json$/
const APPEND_ONLY = /(^|\/)(decisions|CHANGELOG|changelog)\.md$/
const conflictKind = (file) => (GENERATED.test(file) ? 'generated' : APPEND_ONLY.test(file) ? 'append-only' : 'code')

const STEP_READS = {
  build: ['build', 'review', 'merge', 'report'],
  closeout: ['closeout', 'report'],
  landed: ['closeout', 'report'],
  empty: ['report'],
}

// Merges the base branch into the orchestrator and pushes it when the merge is
// clean and check passes. A conflict is aborted and reported with each file's
// kind, so the orchestrator can settle generated and append-only files itself.
const syncBase = (milestone, orch) => {
  const merge = git(orch, ['merge', '--no-edit', `origin/${milestone.base}`], { allowFail: true })
  if (merge.status !== 0) {
    const files = conflictedFiles(orch).map((file) => ({ file, kind: conflictKind(file) }))
    git(orch, ['merge', '--abort'], { allowFail: true })
    return { result: 'conflict', files }
  }
  if (/Already up to date/i.test(merge.stdout)) return { result: 'current' }
  for (const command of checkCommands(milestone)) {
    if (!shell(orch, command)) {
      git(orch, ['reset', '--hard', `origin/${milestone.branch}`], { allowFail: true })
      return { result: 'check-failed', command }
    }
  }
  if (git(orch, ['push', '--quiet', 'origin', `HEAD:${milestone.branch}`], { allowFail: true }).status !== 0) {
    git(orch, ['fetch', '--quiet', 'origin', milestone.branch], { allowFail: true })
    git(orch, ['checkout', '--quiet', '--detach', `origin/${milestone.branch}`], { allowFail: true })
    return { result: 'moved' }
  }
  return { result: 'pushed' }
}

// Claims tickets until max are held this run: crashed claims from this
// checkout first, then the frontier, one ticket per serial at a time.
const claimWork = (milestone, brief, ticketRows, runId, holder, max) => {
  const build = []
  const skipped = []
  const serials = new Set(brief.busySerials)
  const tickets = new Map(ticketRows.map((t) => [t.id, t]))
  for (const id of [...brief.building, ...brief.frontier]) {
    if (build.length >= max) break
    const serial = tickets.get(id)?.serial
    const adopting = brief.building.includes(id)
    if (!adopting && serial && serials.has(serial)) continue
    const { code, out } = claimTicket(milestone, id, runId, holder)
    if (code !== EXIT.ok) {
      skipped.push({ ticket: id, result: out.result })
      continue
    }
    if (serial) serials.add(serial)
    const retry = out.result === 'adopted' || Boolean(out.resumeBranch)
    build.push({ ticket: id, issue: out.issue, branch: out.branch, resumeBranch: out.resumeBranch, result: out.result, tier: tierFor({ role: 'build', risk: out.risk, retry }) })
  }
  return { build, skipped }
}

// Every open pull request into the milestone branch, sorted into what it needs:
// a fixer, a reviewer or a merge.
const sortPrs = (milestone, status, openPrs) => {
  const risky = new Set(status.tickets.filter((t) => t.risk).map((t) => t.id))
  const out = { fix: [], review: [], merge: [] }
  for (const pr of openPrs) {
    const data = parseMarker('jmr-pr', pr.body)
    if (data?.milestone !== milestone.slug) continue
    const view = ghJson(['pr', 'view', String(pr.number), '--json', 'comments,headRefOid,commits'])
    const lastCommitAt = view.commits.map((c) => c.committedDate).sort().at(-1) ?? null
    const marks = reviewState({ comments: trusted(view.comments), headSha: view.headRefOid, lastCommitAt })
    const row = { pr: pr.number, ticket: data.id, branch: pr.headRefName, round: marks.nextRound }
    const risk = risky.has(data.id)
    if (marks.approved) out.merge.push(row)
    else if (marks.needsFix) {
      if (marks.nextRound >= 4) out.fix.push({ ...row, escalate: true })
      else out.fix.push({ ...row, tier: tierFor({ role: 'fix', risk, round: marks.nextRound - 1 }) })
    } else out.review.push({ ...row, tier: tierFor({ role: 'review', risk }) })
  }
  return out
}

const workList = (milestone, flags, extra) => {
  const { status, openPrs } = readStatus(milestone, { dir: flags.dir })
  const brief = briefStatus(status)
  const repaired = repairTickets(milestone)
  const claimed = brief.phase === 'build' ? claimWork(milestone, brief, status.tickets, flags.run, flags.holder, Number(flags.max ?? 6)) : { build: [], skipped: [] }
  const prs = brief.phase === 'build' ? sortPrs(milestone, status, openPrs) : { fix: [], review: [], merge: [] }
  const phase = extra.landing === 'merged' ? 'landed' : brief.phase
  const needsSync = ['conflict', 'check-failed'].includes(extra.sync?.result)
  const hasFixes = prs.fix.length > 0
  const steps = STEP_READS[phase] ?? ['report']
  const read = [...(needsSync ? ['sync'] : []), ...(hasFixes && phase === 'build' ? ['fix'] : []), ...steps].map((step) => path.join(SKILL_DIR, STEP_FILES[step]))
  return {
    result: 'ok',
    phase,
    ...extra,
    repaired,
    build: claimed.build,
    notClaimed: claimed.skipped,
    ...prs,
    counts: brief.counts,
    total: brief.total,
    owner: brief.owner,
    statusIssue: brief.statusIssue ?? null,
    read,
  }
}

const startKeepalive = (slug, runId, holder, runDir) => {
  if (process.env.JMR_CYCLE_NO_KEEPALIVE) return null
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'keepalive', '--milestone', slug, '--run', runId, '--holder', holder, '--run-dir', runDir], {
    cwd: process.cwd(), detached: true, stdio: 'ignore', env: process.env,
  })
  child.unref()
  return child.pid
}

const mergeLock = (runDir) => {
  const lock = path.join(runDir, 'merge.lock')
  for (let i = 0; i < 7200; i++) {
    try {
      mkdirSync(lock)
      return () => rmSync(lock, { recursive: true, force: true })
    } catch {
      sleep(500)
    }
  }
  die(`another merge held ${lock} for an hour; remove it when no merge is running`)
}

const commands = {
  help: () => print(HELP),

  preflight: () => {
    const fail = (reason) => die(`${reason}\n${GITHUB_REQUIRED}`, EXIT.notGithub)
    if (spawnSync(GH, ['--version'], { encoding: 'utf8' }).error) fail('The GitHub CLI (gh) is not installed.')
    if (run('git', ['rev-parse', '--is-inside-work-tree'], { allowFail: true }).status !== 0) fail('This folder is not a git repository.')
    const remote = run('git', ['remote', 'get-url', 'origin'], { allowFail: true })
    if (remote.status !== 0) fail('This repository has no "origin" remote.')
    if (run(GH, ['auth', 'status'], { allowFail: true }).status !== 0) fail('gh is not signed in.')
    const view = run(GH, ['repo', 'view', '--json', 'nameWithOwner,url,viewerPermission,defaultBranchRef'], { allowFail: true })
    if (view.status !== 0) fail(`origin (${remote.stdout.trim()}) is not a GitHub repository gh can reach.`)
    const repo = JSON.parse(view.stdout)
    if (!['ADMIN', 'MAINTAIN', 'WRITE'].includes(repo.viewerPermission)) {
      fail(`Your GitHub account has ${repo.viewerPermission || 'no'} access to ${repo.nameWithOwner}; it needs write access.`)
    }
    print({ ok: true, repo: repo.nameWithOwner, url: repo.url, defaultBranch: repo.defaultBranchRef?.name ?? null, permission: repo.viewerPermission })
  },

  milestones: () => {
    const issues = ghJson(['issue', 'list', '--label', LABELS.status, '--state', 'open', '--limit', '200', '--json', 'number,body,url'])
    print(
      issues
        .map((i) => ({ ...parseMarker('jmr-status', i.body), statusIssue: i.number, url: i.url }))
        .filter((m) => m.milestone),
    )
  },

  validate: (flags) => {
    const milestone = loadMilestone(flags)
    const tickets = flags.tickets ? loadTickets(milestone, flags.tickets) : []
    print({ ok: true, milestone: milestone.slug, tickets: tickets.length })
  },

  publish: (flags) => {
    need(flags, 'tickets')
    const milestone = loadMilestone(flags)
    const tickets = loadTickets(milestone, flags.tickets)
    const dry = flags['dry-run'] === true
    if (!dry) ensureLabels(milestone.slug)
    const issues = dry ? [] : listMilestoneIssues(milestone.slug)
    const existing = ticketIssues(milestone.slug, issues)
    const report = { created: [], updated: [], unchanged: [], orphans: [], attached: [], statusIssue: null }
    const remember = (id, number, body) => {
      if (dry) return
      const files = attachContext(number, body)
      if (files.length === 0) return
      report.attached.push({ id, number, files })
    }
    for (const t of tickets) {
      const title = issueTitle(milestone.slug, t)
      const body = buildIssueBody(milestone.slug, t)
      const issue = existing.get(t.id)
      if (!issue) {
        if (dry) report.created.push({ id: t.id })
        else {
          const number = createIssue(title, body, [milestoneLabel(milestone.slug), LABELS.ticket])
          report.created.push({ id: t.id, number })
          remember(t.id, number, body)
        }
      } else if (issue.state === 'OPEN' && (issue.body.trim() !== body.trim() || issue.title !== title)) {
        if (!dry) gh(['issue', 'edit', String(issue.number), '--title', title, '--body-file', '-'], { input: body })
        report.updated.push({ id: t.id, number: issue.number })
        remember(t.id, issue.number, body)
      } else {
        report.unchanged.push({ id: t.id, number: issue.number })
        remember(t.id, issue.number, body)
      }
    }
    const wanted = new Set(tickets.map((t) => t.id))
    for (const [id, issue] of existing) if (!wanted.has(id) && issue.state === 'OPEN') report.orphans.push({ id, number: issue.number })
    const statusIssue = statusIssueOf(milestone.slug, issues)
    if (statusIssue) report.statusIssue = statusIssue.number
    else if (!dry) {
      const body = `${marker('jmr-status', { milestone: milestone.slug, branch: milestone.branch, base: milestone.base })}\n# ${milestone.title}: build status\n\nThe first cycle fills this in.`
      report.statusIssue = createIssue(`[${milestone.slug}] Build status`, body, [milestoneLabel(milestone.slug), LABELS.status])
    }
    print(report)
  },

  status: (flags) => {
    const milestone = loadMilestone(flags)
    const { status, statusIssue } = readStatus(milestone, flags)
    if (flags.write) {
      need(flags, 'run')
      if (!statusIssue) die('no open status issue; run publish first')
      const body = renderStatusMarkdown(status, { runId: flags.run, now: Date.now() })
      gh(['issue', 'edit', String(statusIssue.number), '--body-file', '-'], { input: body })
    }
    if (flags.brief) return print(briefStatus(status))
    print(flags.json ? status : renderStatusMarkdown(status, { runId: flags.run ?? 'local', now: Date.now() }))
  },

  next: (flags) => {
    const milestone = loadMilestone(flags)
    const { status, openPrs } = readStatus(milestone, flags)
    const brief = briefStatus(status)
    const syncBranch = `chore/${milestone.slug}-sync-base`
    const plan = cyclePlan({
      mode: flags.status ? 'status' : 'cycle',
      landing: landingState(milestone.slug).state,
      syncOpen: openPrs.some((pr) => pr.headRefName === syncBranch),
      brief,
    })
    const read = plan.steps.map((step) => path.join(SKILL_DIR, STEP_FILES[step]))
    const publish = plan.publish ? { publish: `$CYCLE publish --milestone ${milestone.slug} --tickets docs/milestones/${milestone.slug}/tickets.json, then run next again` } : {}
    if (flags.brief) return print({ phase: plan.phase, actions: plan.actions, ...publish })
    print({ phase: plan.phase, read, actions: plan.actions, ...publish, state: brief })
  },

  loop: (flags, rest) => {
    need(flags, 'milestone')
    if (!isSlug(flags.milestone)) die(`--milestone must be a milestone slug, got "${flags.milestone}"`, EXIT.invalid)
    const [agent, ...agentArgs] = rest.length ? rest : ['claude', '-p']
    const prompt = flags.prompt && flags.prompt !== true ? flags.prompt : `/jmr-cycle ${flags.milestone}`
    const delays = {
      continueMs: Number(flags['continue-seconds'] ?? 120) * 1e3,
      waitMs: Number(flags['wait-minutes'] ?? 60) * 60e3,
      retryMs: Number(flags['retry-minutes'] ?? 5) * 60e3,
    }
    const pollMs = Number(flags['poll-minutes'] ?? 5) * 60e3
    const maxCycles = Number(flags['max-cycles'] ?? 40)
    const maxHours = Number(flags['max-hours'] ?? 12)
    const maxFailures = Number(flags['max-failures'] ?? 3)
    const maxWaiting = Number(flags['max-waiting'] ?? 3)
    const cycleMs = Number(flags['cycle-hours'] ?? 3) * 3600e3
    const precheck = flags['no-precheck'] !== true
    const startedAt = Date.now()
    let failures = 0
    let waiting = 0
    let parked = null
    let cycle = 1
    for (;;) {
      const stop = loopStop({ cycle, startedAt, now: Date.now(), maxCycles, maxHours })
      if (stop) {
        process.stderr.write(`jmr-cycle: ${stop}; the milestone is not finished. Read the status issue and start the loop again when it should go on.\n`)
        return print(JSON.stringify({ result: 'stopped', reason: stop, at: new Date().toISOString() }))
      }
      // Asking GitHub costs nothing; starting an agent costs a whole session.
      const { gate, signature } = precheck ? loopGateFor(flags.milestone) : { gate: 'run', signature: null }
      if (gate === 'complete') return print(JSON.stringify({ cycle, result: 'complete', gate, at: new Date().toISOString() }))
      // After a few waiting cycles in a row, no agent starts until the state changes.
      const stillParked = parked !== null && signature === parked
      if (gate !== 'run' || stillParked) {
        print(JSON.stringify({ result: 'idle', gate: stillParked ? 'parked' : gate, at: new Date().toISOString() }))
        sleep(gate === 'idle-ci' ? delays.continueMs : pollMs)
        continue
      }
      parked = null
      // A fresh process per cycle is a fresh context: nothing from earlier
      // cycles is carried, and GitHub holds everything the next one needs.
      const r = spawnSync(agent, [...agentArgs, prompt], {
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024, timeout: cycleMs, killSignal: 'SIGTERM',
      })
      const timedOut = r.error?.code === 'ETIMEDOUT'
      if (r.error && !timedOut) die(`${agent} could not start: ${r.error.message}. Pass the agent command after --.`)
      const result = timedOut ? null : parseCycleResult(r.stdout)
      const progress = parseCycleProgress(r.stdout)
      const report = String(r.stdout ?? '').trim().split('\n').slice(-6)
      print(JSON.stringify({ cycle, result, progress, exitCode: r.status, ...(timedOut ? { timedOut: true } : {}), at: new Date().toISOString(), report }))
      if (result === 'complete') return
      failures = result ? 0 : failures + 1
      waiting = result === 'waiting' ? waiting + 1 : 0
      if (failures >= maxFailures) die(`${failures} cycles in a row ended without a CYCLE_RESULT line; read their report above and run /jmr-cycle ${flags.milestone} by hand.`)
      cycle += 1
      if (waiting >= maxWaiting && precheck) {
        parked = loopGateFor(flags.milestone).signature
        waiting = 0
        print(JSON.stringify({ result: 'parked', reason: `${maxWaiting} waiting cycles in a row; no agent starts until the milestone changes`, at: new Date().toISOString() }))
        continue
      }
      sleep(loopDelay(result, delays))
    }
  },

  claim: (flags) => {
    need(flags, 'ticket', 'run')
    const milestone = loadMilestone(flags)
    const holder = flags.holder && flags.holder !== true ? flags.holder : null
    const branch = flags.branch && flags.branch !== true ? flags.branch : null
    const { code, out } = claimTicket(milestone, flags.ticket, flags.run, holder, branch)
    print(out)
    if (code) process.exit(code)
  },

  install: (flags) => {
    need(flags, 'to')
    const to = path.resolve(flags.to)
    const milestone = loadMilestone({ ...flags, dir: flags.dir ?? to })
    print(installInto(milestone, to, flags.from && flags.from !== true ? path.resolve(flags.from) : null))
  },

  'release-stale': (flags) => {
    need(flags, 'run')
    print({ released: releaseStale(loadMilestone(flags), flags.run) })
  },

  close: (flags) => {
    need(flags, 'ticket', 'pr')
    const milestone = loadMilestone(flags)
    const issue = findTicket(milestone, flags.ticket)
    closeTicket(issue, flags.pr)
    print({ ticket: flags.ticket, issue: issue.number, closed: true })
  },

  repair: (flags) => print({ closed: repairTickets(loadMilestone(flags)) }),

  workspace: (flags) => {
    need(flags, 'milestone', 'holder', 'run')
    print(makeWorkspace(flags.milestone, flags.holder, flags.run, flags.prune === true))
  },

  deploy: (flags) => {
    need(flags, 'pr')
    const milestone = loadMilestone(flags)
    const issue = statusIssueBySlug(milestone.slug)
    const n = String(issue.number)
    const plan = deployPlan(deploySteps(milestone), viewComments(n).comments, flags.pr)
    const steps = []
    for (const step of plan) {
      if (step.action === 'skip') {
        steps.push({ index: step.index, run: step.run, result: 'skipped' })
        continue
      }
      if (step.action === 'unknown') {
        steps.push({ index: step.index, run: step.run, result: 'unknown' })
        return print({ result: 'unknown', steps }), process.exit(EXIT.unclaimable)
      }
      gh(['issue', 'comment', n, '--body', deployMark('start', flags.pr, step.index)])
      // The command's output goes to stderr so stdout stays one JSON report.
      const r = spawnSync('sh', ['-c', step.run], { stdio: ['ignore', 2, 2] })
      const ok = r.status === 0
      gh(['issue', 'comment', n, '--body', deployMark(ok ? 'done' : 'fail', flags.pr, step.index)])
      steps.push({ index: step.index, run: step.run, result: ok ? 'done' : 'failed', exitCode: r.status })
      if (!ok) return print({ result: 'failed', steps }), process.exit(EXIT.error)
    }
    print({ result: 'done', steps })
  },

  lease: (flags) => {
    need(flags, 'milestone', 'run', 'holder')
    const { code, out } = takeLease(flags.milestone, flags.run, flags.holder, Number(flags.minutes ?? LEASE_MINUTES))
    print(out)
    if (code) process.exit(code)
  },

  unlease: (flags) => {
    need(flags, 'milestone', 'run')
    const ref = leaseRef(flags.milestone)
    const current = readLease(ref)
    if (current?.run !== flags.run) return print({ result: 'not-held' })
    run('git', ['push', '--quiet', '--no-verify', `--force-with-lease=${ref}:${current.sha}`, 'origin', `:${ref}`], { allowFail: true })
    print({ result: 'released' })
  },

  marks: (flags) => {
    if (flags.pr && flags.pr !== true) {
      const pr = ghJson(['pr', 'view', String(flags.pr), '--json', 'comments,headRefOid,commits'])
      const lastCommitAt = pr.commits.map((c) => c.committedDate).sort().at(-1) ?? null
      return print({ pr: Number(flags.pr), headSha: pr.headRefOid, ...reviewState({ comments: trusted(pr.comments), headSha: pr.headRefOid, lastCommitAt }) })
    }
    need(flags, 'milestone')
    const { comments } = viewComments(statusIssueBySlug(flags.milestone).number)
    print(statusMarks(comments))
  },

  landing: (flags) => {
    need(flags, 'milestone')
    print(landingState(flags.milestone))
  },

  checks: (flags) => {
    need(flags, 'pr')
    const deadline = Date.now() + Number(flags['timeout-minutes'] ?? 60) * 60e3
    for (;;) {
      const r = run(GH, ['pr', 'checks', String(flags.pr), '--json', 'name,bucket'], { allowFail: true })
      // gh exits 1 with "no checks reported" when no workflow runs for this base branch.
      const rows = r.stdout.trim() ? JSON.parse(r.stdout) : /no checks/i.test(r.stderr) ? [] : die(`gh pr checks failed: ${r.stderr.trim()}`)
      const verdict = checksVerdict(rows)
      if (verdict !== 'pending' || !flags.wait || Date.now() > deadline) {
        return print({ verdict, failing: rows.filter((c) => ['fail', 'cancel'].includes(c.bucket)).map((c) => c.name) })
      }
      sleep(30e3)
    }
  },

  tick: (flags) => {
    need(flags, 'milestone', 'holder')
    const slug = flags.milestone
    const runId = flags.run && flags.run !== true ? flags.run : `${new Date().toISOString().replace(/[-:.]/g, '').slice(0, 15)}Z-${createHash('sha256').update(String(Math.random())).digest('hex').slice(0, 8)}`
    const lease = takeLease(slug, runId, flags.holder)
    if (lease.code) return print({ result: 'waiting', reason: 'lease', holder: lease.out.holder ?? null }), process.exit(EXIT.lost)
    const { runDir, removed } = makeWorkspace(slug, flags.holder, runId, true)
    const orch = path.join(runDir, 'orchestrator')
    const landing = landingState(slug)
    run('git', ['fetch', '--quiet', 'origin', landing.base], { allowFail: true })
    const hasBranch = run('git', ['fetch', '--quiet', 'origin', landing.branch], { allowFail: true }).status === 0
    const from = landing.state === 'merged' || !hasBranch ? `origin/${landing.base}` : `origin/${landing.branch}`
    run('git', ['worktree', 'add', '--quiet', '--detach', orch, from])
    const milestone = loadMilestone({ milestone: slug, dir: orch })
    const installed = installInto(milestone, orch, null)
    const keepalive = startKeepalive(slug, runId, flags.holder, runDir)
    const sync = landing.state === 'merged' ? { result: 'skipped' } : syncBase(milestone, orch)
    const released = landing.state === 'merged' ? [] : releaseStale({ ...milestone }, runId)
    print(workList(milestone, { ...flags, run: runId, dir: orch }, { run: runId, runDir, orchestrator: orch, landing: landing.state, landingPr: landing.number, sync, released, pruned: removed.length, install: installed.install, keepalive }))
  },

  refill: (flags) => {
    need(flags, 'milestone', 'holder', 'run', 'dir')
    const milestone = loadMilestone(flags)
    print(workList(milestone, flags, { run: flags.run, landing: landingState(milestone.slug).state }))
  },

  merge: (flags) => {
    need(flags, 'milestone', 'pr', 'run-dir')
    const runDir = path.resolve(flags['run-dir'])
    const orch = path.join(runDir, 'orchestrator')
    const milestone = loadMilestone({ ...flags, dir: flags.dir ?? orch })
    const n = String(flags.pr)
    const view = ghJson(['pr', 'view', n, '--json', 'comments,headRefOid,headRefName,commits,body,state'])
    if (view.state === 'MERGED') return print({ result: 'merged', pr: Number(n), already: true })
    const id = parseMarker('jmr-pr', view.body)?.id ?? null
    const lastCommitAt = view.commits.map((c) => c.committedDate).sort().at(-1) ?? null
    const marks = reviewState({ comments: trusted(view.comments), headSha: view.headRefOid, lastCommitAt })
    if (!marks.approved) return print({ result: 'not-approved', pr: Number(n), latest: marks.latest }), process.exit(EXIT.unclaimable)
    const branch = view.headRefName
    run('git', ['fetch', '--quiet', 'origin', milestone.branch, branch])
    let head = view.headRefOid
    const behind = run('git', ['merge-base', '--is-ancestor', `origin/${milestone.branch}`, `origin/${branch}`], { allowFail: true }).status !== 0
    if (behind) {
      // Catch up in a worktree of the branch; a clean merge keeps the approval.
      const wt = path.join(runDir, `merge-${n}`)
      rmSync(wt, { recursive: true, force: true })
      run('git', ['worktree', 'prune'], { allowFail: true })
      run('git', ['worktree', 'add', '--quiet', '--detach', wt, `origin/${branch}`])
      const merged = git(wt, ['merge', '--no-edit', `origin/${milestone.branch}`], { allowFail: true })
      if (merged.status !== 0) {
        const files = conflictedFiles(wt).map((file) => ({ file, kind: conflictKind(file) }))
        git(wt, ['merge', '--abort'], { allowFail: true })
        return print({ result: 'conflict', pr: Number(n), branch, worktree: wt, files }), process.exit(EXIT.conflict)
      }
      installInto(milestone, wt, existsSync(orch) ? orch : null)
      for (const command of checkCommands(milestone)) {
        if (!shell(wt, command)) return print({ result: 'check-failed', pr: Number(n), command, worktree: wt }), process.exit(EXIT.error)
      }
      git(wt, ['push', '--quiet', 'origin', `HEAD:${branch}`])
      head = git(wt, ['rev-parse', 'HEAD']).stdout.trim()
      const round = marks.rounds
      gh(['pr', 'comment', n, '--body', `jmr-cycle review round ${round}: approve ${head}\n\nCarried over from ${view.headRefOid.slice(0, 12)} after a clean merge of \`${milestone.branch}\`.`])
      run('git', ['worktree', 'remove', '--force', wt], { allowFail: true })
    }
    // Each pull request waits on its own CI; only the merge itself is one at a time.
    const deadline = Date.now() + Number(flags['timeout-minutes'] ?? 60) * 60e3
    let verdict
    for (;;) {
      const r = run(GH, ['pr', 'checks', n, '--json', 'name,bucket'], { allowFail: true })
      // gh exits 1 with "no checks reported" when no workflow runs for this base branch.
      const rows = r.stdout.trim() ? JSON.parse(r.stdout) : /no checks/i.test(r.stderr) ? [] : die(`gh pr checks failed: ${r.stderr.trim()}`)
      verdict = checksVerdict(rows)
      if (verdict === 'fail') return print({ result: 'ci-failed', pr: Number(n), failing: rows.filter((c) => ['fail', 'cancel'].includes(c.bucket)).map((c) => c.name) }), process.exit(EXIT.error)
      if (verdict !== 'pending') break
      if (Date.now() > deadline) return print({ result: 'ci-pending', pr: Number(n) }), process.exit(EXIT.lost)
      sleep(Number(process.env.JMR_CYCLE_CHECKS_POLL_MS ?? 30e3))
    }
    const unlock = mergeLock(runDir)
    try {
      for (const wt of worktreePaths()) {
        const at = run('git', ['-C', wt, 'rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true }).stdout.trim()
        if (at === branch) run('git', ['worktree', 'remove', '--force', wt], { allowFail: true })
      }
      const how = id === 'SYNC' ? '--merge' : '--squash'
      const done = run(GH, ['pr', 'merge', n, how, '--delete-branch'], { allowFail: true })
      if (done.status !== 0) return print({ result: 'conflict', pr: Number(n), detail: (done.stderr || done.stdout).trim() }), process.exit(EXIT.conflict)
      if (id && id !== 'SYNC') {
        const issue = ticketIssues(milestone.slug, listMilestoneIssues(milestone.slug)).get(id)
        if (issue) closeTicket(issue, n)
      }
      if (existsSync(orch)) {
        git(orch, ['fetch', '--quiet', 'origin', milestone.branch], { allowFail: true })
        git(orch, ['checkout', '--quiet', '--detach', `origin/${milestone.branch}`], { allowFail: true })
        installInto(milestone, orch, null)
      }
    } finally {
      unlock()
    }
    print({ result: 'merged', pr: Number(n), ticket: id, head, caughtUp: behind, checks: verdict })
  },

  heartbeat: (flags) => {
    need(flags, 'milestone', 'ticket', 'run')
    const issue = ticketIssues(flags.milestone, listMilestoneIssues(flags.milestone)).get(flags.ticket)
    if (!issue) die(`no issue for ticket ${flags.ticket} in milestone ${flags.milestone}`, EXIT.invalid)
    gh(['issue', 'comment', String(issue.number), '--body', heartbeatLine(flags.run)])
    print({ ticket: flags.ticket, issue: issue.number, heartbeat: true })
  },

  resume: () => {
    const status = ghJson(['issue', 'list', '--label', LABELS.status, '--state', 'all', '--limit', '500', '--json', 'number,body,state,url'])
      .map((i) => ({ ...parseMarker('jmr-status', i.body), number: i.number, state: i.state, url: i.url }))
      .filter((m) => m.milestone)
    const known = new Set(status.map((m) => m.milestone))
    const heads = run('git', ['ls-remote', '--heads', 'origin', 'milestone/*'], { allowFail: true })
      .stdout.trim().split('\n').filter(Boolean)
      .map((line) => line.split('refs/heads/milestone/')[1]).filter(Boolean)
    print({
      resume: status.filter((m) => m.state === 'OPEN').map((m) => ({ milestone: m.milestone, statusIssue: m.number, url: m.url })),
      unpublished: heads.filter((slug) => !known.has(slug)),
    })
  },

  keepalive: (flags) => {
    need(flags, 'milestone', 'run', 'holder', 'run-dir')
    const every = Number(process.env.JMR_CYCLE_KEEPALIVE_MS ?? 30 * 60e3)
    // Renews the lease while the run's folder exists; step 12 deletes it.
    for (;;) {
      sleep(every)
      if (!existsSync(flags['run-dir'])) return
      if (takeLease(flags.milestone, flags.run, flags.holder).code) return
    }
  },

  finish: (flags) => {
    need(flags, 'milestone', 'pr')
    const issue = statusIssueBySlug(flags.milestone)
    if (issue.state === 'OPEN') {
      gh(['issue', 'edit', String(issue.number), '--remove-label', LABELS.owner], { allowFail: true })
      gh(['issue', 'close', String(issue.number), '--comment', `Milestone landed in #${flags.pr}.`])
    }
    print({ statusIssue: issue.number, closed: true })
  },

  escalate: (flags) => {
    need(flags, 'question-file')
    const milestone = loadMilestone(flags)
    const issues = listMilestoneIssues(milestone.slug)
    const issue = flags.status ? statusIssueOf(milestone.slug, issues) : ticketIssues(milestone.slug, issues).get(flags.ticket)
    if (!issue) die(flags.status ? 'no open status issue' : `no issue for ticket ${flags.ticket}`, EXIT.invalid)
    if (issue.labels.some((l) => l.name === LABELS.owner)) return print({ issue: issue.number, url: issue.url, result: 'already' })
    const question = readFileSync(flags['question-file'], 'utf8').trim()
    gh(['issue', 'comment', String(issue.number), '--body', `jmr-cycle needs the owner:\n\n${question}`])
    gh(['issue', 'edit', String(issue.number), '--add-label', LABELS.owner])
    print({ issue: issue.number, url: issue.url, result: 'escalated' })
  },
}

const { command, flags, rest } = parseArgs(process.argv.slice(2))
const handler = commands[command ?? 'help']
if (!handler) die(`unknown command "${command}"\n\n${HELP}`, EXIT.invalid)
handler(flags, rest)
