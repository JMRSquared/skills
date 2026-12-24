// Pure helpers for jmr-3d-print: printer config, slicer profiles, G-code
// checks, STL parsing and 3MF packing. No network and no child processes here,
// so every function is testable on its own.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

export const SKILL_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
export const PROFILES_DIR = path.join(SKILL_DIR, 'profiles')

const PROFILE_KINDS = ['machine', 'process', 'filament']

export function configPath(env = process.env) {
  const base = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
  return path.join(base, 'jmr-3d-print', 'printer.json')
}

// The printer's address and profile live outside the repo, because every
// install points at a different printer on a different network.
export function loadConfig(env = process.env) {
  const file = configPath(env)
  const fromFile = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  const url = env.JMR_PRINTER_URL || fromFile.url
  if (!url) {
    throw new Error(
      `No printer configured. Write ${file} with {"url": "http://<printer-ip>:7125", "profile": "<profile>"} or set JMR_PRINTER_URL.`,
    )
  }
  return { ...fromFile, url: url.replace(/\/+$/, ''), profile: env.JMR_PRINTER_PROFILE || fromFile.profile }
}

export function loadProfile(name, dir = PROFILES_DIR) {
  const root = path.join(dir, name)
  if (!fs.existsSync(path.join(root, 'profile.json'))) {
    const known = fs.existsSync(dir) ? fs.readdirSync(dir).join(', ') : 'none'
    throw new Error(`Unknown profile "${name}". Known profiles: ${known}.`)
  }
  const meta = JSON.parse(fs.readFileSync(path.join(root, 'profile.json'), 'utf8'))
  const files = Object.fromEntries(PROFILE_KINDS.map((kind) => [kind, path.join(root, `${kind}.json`)]))
  return { ...meta, name, dir: root, files }
}

function profileKind(file) {
  return path.normalize(file).split(path.sep).find((part) => PROFILE_KINDS.includes(part))
}

function walkJson(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return walkJson(full)
    return entry.name.endsWith('.json') ? [full] : []
  })
}

// Slicer vendor profiles inherit from parents. OrcaSlicer's command line only
// reads complete files, so walk the inherits chain and merge it into one.
export function indexVendorProfiles(vendorDir) {
  const index = new Map()
  for (const file of walkJson(vendorDir)) {
    const kind = profileKind(path.relative(vendorDir, file))
    if (!kind) continue
    const data = readJsonOrNull(file)
    if (data?.name) index.set(`${kind}:${data.name}`, data)
  }
  return index
}

function readJsonOrNull(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

export function flattenProfile(index, kind, name, seen = new Set()) {
  const key = `${kind}:${name}`
  const own = index.get(key)
  if (!own) throw new Error(`Profile ${key} not found in the vendor folder.`)
  if (seen.has(key)) throw new Error(`Profile ${key} inherits from itself.`)
  seen.add(key)
  const parent = own.inherits ? flattenProfile(index, kind, own.inherits, seen) : {}
  const merged = { ...parent, ...own }
  delete merged.inherits
  return { ...merged, from: 'User', is_custom_defined: '0' }
}

// Creality ships values that OrcaSlicer 2.5 rejects or cannot parse. Each fix
// keeps the printer's behaviour the same as a Creality Print slice.
const CUT_RETRACT_IF = /\{if retraction_distances_when_cut\[previous_extruder\] < 28\}\nM8200 R E-\{retraction_distances_when_cut\[previous_extruder\]\}\n\{else\}\nM8200 R E-28\n\{endif\}/g
const CUT_RELOAD_IF = /\{if retraction_distances_when_cut\[previous_extruder\] < 28\}\nG1 E\{retraction_distances_when_cut\[previous_extruder\]\} F\{old_filament_e_feedrate\} \n\{else\}\n(G1 E28 F\{old_filament_e_feedrate\} )\n\{endif\}/g

const FLUSH_LENGTH_5_FIXES = [
  ['flush_length_5 > 1', '0 > 1'],
  ['flush_length_5 < 1', '1 < 2'],
  ['[flush_length_5]', '0'],
  ['{flush_length_5 * ', '{0 * '],
]

export function patchForOrca({ machine, process: proc, filament }) {
  const patchedMachine = { ...machine }
  if (typeof machine.change_filament_gcode === 'string') {
    // Orca caps the cut retraction at 18 mm; the i7 needs 28 mm, so write 28
    // into the swap code itself and give Orca a value it accepts.
    let gcode = machine.change_filament_gcode.replace(CUT_RETRACT_IF, 'M8200 R E-28').replace(CUT_RELOAD_IF, '$1')
    // Orca 2.5 has only four flush_length variables; Creality Print has five.
    for (const [from, to] of FLUSH_LENGTH_5_FIXES) gcode = gcode.split(from).join(to)
    patchedMachine.change_filament_gcode = gcode
    if ('retraction_distances_when_cut' in machine) patchedMachine.retraction_distances_when_cut = '18'
  }
  // The filament box purges into the waste chute, so a prime tower only adds
  // time and plastic.
  const patchedProcess = { ...proc, enable_prime_tower: '0' }
  return { machine: patchedMachine, process: patchedProcess, filament: { ...filament } }
}

const SWAP_MARKERS = { cut: /^M8200 C S/, park: /^G1 X0 F18000\b/, done: /^M8200 O\b/ }

// Orca emits one cut-and-reload of the first filament between the start code
// and layer 1. The start macro has already loaded that filament, so the extra
// swap only wastes a cut and a purge. Removes it and nothing else.
export function stripStartToolchange(gcode) {
  const lines = gcode.split('\n')
  const firstLayer = lines.findIndex((line) => line.startsWith(';LAYER_CHANGE'))
  if (firstLayer < 0) return { gcode, removed: 0 }
  const cut = lines.slice(0, firstLayer).findIndex((line) => SWAP_MARKERS.cut.test(line))
  if (cut < 0) return { gcode, removed: 0 }
  const start = lines.slice(0, cut).findLastIndex((line) => SWAP_MARKERS.park.test(line))
  const endOffset = lines.slice(cut, firstLayer).findIndex((line) => SWAP_MARKERS.done.test(line))
  if (start < 0 || endOffset < 0) return { gcode, removed: 0 }
  const end = cut + endOffset
  const kept = [...lines.slice(0, start), ...lines.slice(end + 1)]
  return { gcode: kept.join('\n'), removed: end - start + 1 }
}

const MULTICOLOUR_LINE = '; multicolor_method = 1 '

// Creality's firmware ignores every M8200 swap block unless the header says
// the file is multicolour. Without the flag the touchscreen does not offer
// its filament-to-slot mapping. Creality Print writes this line for every file,
// so write it whatever the colour count.
export function markMulticolour(gcode) {
  if (/^; multicolor_method = 1\s*$/m.test(gcode)) return gcode
  if (!gcode.includes('; HEADER_BLOCK_END\n')) throw new Error('No HEADER_BLOCK_END in the G-code, so it is not from OrcaSlicer.')
  return gcode.replace('; HEADER_BLOCK_END\n', `; HEADER_BLOCK_END\n\n${MULTICOLOUR_LINE}\n`)
}

// The touchscreen reads filament_colour from the footer to propose the slot
// mapping. Orca writes placeholder colours, so write the colours of the slots
// the model was designed for.
export function setFooterColours(gcode, colours) {
  if (!colours?.length) return gcode
  return gcode.replace(/^; (filament_colour|extruder_colour) = (.*)$/gm, (line, key, value) => {
    const count = value.split(';').length
    const list = Array.from({ length: count }, (_, i) => colours[i] ?? colours.at(-1))
    return `; ${key} = ${list.join(';')}`
  })
}

export function readHeaderFlags(head) {
  return {
    multicolour: /^; multicolor_method = 1\s*$/m.test(head),
    slicer: /^; generated by (\S+)/m.exec(head)?.[1] ?? null,
  }
}

const DURATION_UNITS = { d: 86400, h: 3600, m: 60, s: 1 }

export function parseDuration(text) {
  const parts = [...text.matchAll(/(\d+)\s*([dhms])/g)]
  return parts.reduce((total, [, value, unit]) => total + Number(value) * DURATION_UNITS[unit], 0)
}

export function formatDuration(seconds) {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

function padCell(value, width) {
  return String(value).padEnd(width)
}

function kvTable(rows, labelWidth) {
  const width = labelWidth ?? Math.max(...rows.map(([label]) => label.length), 1)
  return rows.map(([label, value]) => `${padCell(label, width)}  ${value}`).join('\n')
}

function columnTable(headers, rows) {
  const widths = headers.map((header, i) => Math.max(header.length, ...rows.map((row) => String(row[i] ?? '').length)))
  const line = (cells) => cells.map((cell, i) => padCell(cell, widths[i])).join('  ')
  return [line(headers), ...rows.map((row) => line(row))].join('\n')
}

export function formatSliceSummary(summary, problems, profile, artifacts) {
  const colourOf = (tool) => summary.colours[tool] || '—'
  const swapCount = Math.max(summary.swaps.length - 1, 0)
  const filamentRows = summary.grams
    .map((grams, i) => (grams > 0 ? [String(i + 1), colourOf(i), `${grams} g`] : null))
    .filter(Boolean)
  const swapRows = summary.swaps.slice(1).map((swap, i) => [
    String(i + 1),
    String(swap.tool + 1),
    colourOf(swap.tool),
    swap.z === null || swap.z === undefined ? '—' : `${swap.z} mm`,
  ])
  const footprint = summary.bounds
    ? `X ${summary.bounds.minX.toFixed(1)}-${summary.bounds.maxX.toFixed(1)}, Y ${summary.bounds.minY.toFixed(1)}-${summary.bounds.maxY.toFixed(1)} mm`
    : 'none'
  const first = summary.swaps[0]
  const tips = []
  if (summary.swaps.length > 10 && summary.sequence !== 'by object') {
    tips.push('Many swaps. If each object is one colour, slice again with --set "print_sequence=by object" so each object prints whole, one colour at a time.')
  }

  const sections = [
    [
      'Files',
      kvTable([
        ['G-code', artifacts.gcode],
        ['STL', artifacts.stl ?? 'none'],
        ['Plate preview', artifacts.platePng ?? 'none'],
        ['View preview', artifacts.viewPng ?? 'none'],
      ]),
    ],
    [
      'Print',
      kvTable([
        ['Profile', `${profile.name} (${profile.printer})`],
        ['Time', summary.seconds === null ? 'unknown' : formatDuration(summary.seconds)],
        ['Plastic', `${summary.totalGrams} g total`],
        ['Layers', summary.layers ?? '—'],
        ['Height', summary.maxZ === null || summary.maxZ === undefined ? '—' : `${summary.maxZ} mm`],
        ['Nozzle / bed', `${summary.nozzleTemp ?? '—'} °C / ${summary.bedTemp ?? '—'} °C`],
        ['Sequence', summary.sequence ?? 'by layer'],
        ['Footprint', footprint],
        ['First filament', first ? `${first.tool + 1} (${colourOf(first.tool)})` : 'unknown'],
        ['Colour swaps', String(swapCount)],
      ]),
    ],
  ]

  if (filamentRows.length) {
    sections.push(['Filament', columnTable(['Filament', 'Colour', 'Grams'], filamentRows)])
  }
  if (swapCount) {
    sections.push([`Colour swaps (${swapCount})`, columnTable(['#', 'Filament', 'Colour', 'At Z'], swapRows)])
  }
  if (tips.length) sections.push(['Tips', tips.map((tip) => `- ${tip}`).join('\n')])
  if (problems.length) sections.push(['Problems', problems.map((problem) => `- ${problem}`).join('\n')])

  return sections.map(([title, body]) => `${title}\n${body}`).join('\n\n')
}

function headerValue(lines, label) {
  const line = lines.find((entry) => entry.startsWith(`; ${label} =`))
  return line ? line.slice(line.indexOf('=') + 1).trim() : null
}

// Reads what an agent must check before offering a print: time, plastic per
// slot, every colour swap with its height and the footprint on the bed.
export function summarizeGcode(gcode) {
  const lines = gcode.split('\n')
  const time = headerValue(lines, 'estimated printing time (normal mode)')
  const grams = (headerValue(lines, 'filament used [g]') ?? '').split(',').map(Number).filter((n) => !Number.isNaN(n))
  const startPrint = lines.find((line) => line.startsWith('START_PRINT')) ?? ''

  const swaps = []
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
  let z = null
  let inLayers = false
  let inObject = true
  for (const line of lines) {
    if (line.startsWith(';LAYER_CHANGE')) inLayers = true
    if (line.startsWith(';Z:')) z = Number(line.slice(3))
    if (line.startsWith('EXCLUDE_OBJECT_START')) inObject = true
    if (line.startsWith('EXCLUDE_OBJECT_END')) inObject = false
    const tool = /^T(\d+)\b/.exec(line)
    // Orca repeats the current tool after the start code; only a different
    // tool is a swap.
    if (tool && Number(tool[1]) !== swaps.at(-1)?.tool) swaps.push({ tool: Number(tool[1]), z })
    if (!inLayers || !inObject || !line.startsWith('G1 ')) continue
    const x = /\bX(-?[\d.]+)/.exec(line)
    const y = /\bY(-?[\d.]+)/.exec(line)
    const e = /\bE(-?[\d.]+)/.exec(line)
    if (!x || !y || !e || Number(e[1]) <= 0) continue
    box.minX = Math.min(box.minX, Number(x[1]))
    box.maxX = Math.max(box.maxX, Number(x[1]))
    box.minY = Math.min(box.minY, Number(y[1]))
    box.maxY = Math.max(box.maxY, Number(y[1]))
  }

  return {
    seconds: time ? parseDuration(time) : null,
    grams,
    totalGrams: Math.round(grams.reduce((sum, n) => sum + n, 0) * 100) / 100,
    layers: Number(headerValue(lines, 'total layers count')) || null,
    colours: (headerValue(lines, 'filament_colour') ?? '').split(';').filter(Boolean),
    multicolour: lines.some((line) => /^; multicolor_method = 1\s*$/.test(line)),
    sequence: headerValue(lines, 'print_sequence'),
    maxZ: Number(lines.find((line) => line.startsWith('; max_z_height:'))?.split(':')[1]) || null,
    nozzleTemp: Number(/EXTRUDER_TEMP=(\d+)/.exec(startPrint)?.[1]) || null,
    bedTemp: Number(/BED_TEMP=(\d+)/.exec(startPrint)?.[1]) || null,
    swaps,
    bounds: Number.isFinite(box.minX) ? box : null,
  }
}

export function parsePrintableArea(value) {
  const points = String(value).split(',').map((pair) => pair.split('x').map(Number))
  return { width: Math.max(...points.map(([x]) => x)), depth: Math.max(...points.map(([, y]) => y)) }
}

export function checkSummary(summary, { bed, maxHeight }) {
  const problems = []
  const { bounds } = summary
  if (!bounds) problems.push('No extrusion found inside the objects. The slice is empty.')
  if (bounds && (bounds.minX < 0 || bounds.minY < 0 || bounds.maxX > bed.width || bounds.maxY > bed.depth)) {
    problems.push(`The part runs off the ${bed.width} x ${bed.depth} mm bed.`)
  }
  if (summary.maxZ && maxHeight && summary.maxZ > maxHeight) problems.push(`The part is ${summary.maxZ} mm tall; the printer reaches ${maxHeight} mm.`)
  if (summary.seconds === null) problems.push('The G-code has no time estimate, so it may not come from OrcaSlicer.')
  return problems
}

// Moonraker on Creality's Klipper build reports print_stats.state "standby"
// during a running print, so the sd card's is_active flag decides.
export function printState(status) {
  const stats = status.print_stats ?? {}
  const sd = status.virtual_sdcard ?? {}
  if (status.pause_resume?.is_paused || stats.state === 'paused') return 'paused'
  if (stats.state === 'error') return 'error'
  if (sd.is_active || stats.state === 'printing') return 'printing'
  if (['complete', 'cancelled'].includes(stats.state)) return stats.state
  return 'idle'
}

const CREALITY_MATERIALS = { '001001': 'PLA' }

// The CFS box reports colours as "0RRGGBB". Slot letters A-D on box T1 are the
// slicer's filaments 1-4 (T0-T3), box T2 is 5-8 and so on. Boxes that are not
// connected report "-1" everywhere and are skipped.
// box.T1.filament names the slot feeding the toolhead ("C"). box.map is the
// filament-to-slot mapping the touchscreen saved for the last job.
export function boxState(box) {
  const slots = boxSlots(box)
  if (!slots.length) return { slots, toolhead: null, mapping: [] }
  const loadedBox = Object.keys(box).find((key) => /^T\d+$/.test(key) && /^[A-D]$/.test(box[key]?.filament ?? ''))
  const toolhead = loadedBox ? `${loadedBox}${box[loadedBox].filament}` : null
  const mapping = slots
    .map((slot) => ({ filament: slot.filament, slot: box.map?.[slot.slot] ?? slot.slot }))
    .filter((entry) => slots.some((slot) => slot.slot === entry.slot))
  return { slots, toolhead, mapping }
}

export function boxSlots(box) {
  if (!box || typeof box !== 'object') return []
  return Object.keys(box)
    .filter((key) => /^T\d+$/.test(key) && box[key]?.state === 'connect' && Array.isArray(box[key].color_value))
    .sort()
    .flatMap((key) => {
      const boxIndex = Number(key.slice(1)) - 1
      return box[key].color_value.map((raw, slot) => ({
        filament: boxIndex * 4 + slot + 1,
        slot: `${key}${String.fromCharCode(65 + slot)}`,
        color: `#${String(raw).slice(-6).toUpperCase()}`,
        material: CREALITY_MATERIALS[box[key].material_type?.[slot]] ?? box[key].material_type?.[slot] ?? 'unknown',
        brand: box[key].vender?.[slot] ?? 'unknown',
      }))
    })
}

export function parseStl(buffer) {
  const head = buffer.subarray(0, 512).toString('latin1')
  const binarySize = buffer.length >= 84 ? 84 + buffer.readUInt32LE(80) * 50 : -1
  if (binarySize === buffer.length || !/^\s*solid\b/.test(head)) return parseBinaryStl(buffer)
  return parseAsciiStl(buffer.toString('latin1'))
}

export function writeBinaryStl(triangles) {
  const buf = Buffer.alloc(84 + triangles.length * 50)
  buf.writeUInt32LE(triangles.length, 80)
  for (let i = 0; i < triangles.length; i++) {
    const tri = triangles[i]
    const at = 84 + i * 50
    const [a, b, c] = tri
    const ux = b[0] - a[0]
    const uy = b[1] - a[1]
    const uz = b[2] - a[2]
    const vx = c[0] - a[0]
    const vy = c[1] - a[1]
    const vz = c[2] - a[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz) || 1
    buf.writeFloatLE(nx / len, at)
    buf.writeFloatLE(ny / len, at + 4)
    buf.writeFloatLE(nz / len, at + 8)
    for (let k = 0; k < 9; k++) buf.writeFloatLE(tri[Math.floor(k / 3)][k % 3], at + 12 + k * 4)
  }
  return buf
}

export function mergeMeshes(parts) {
  return parts.flatMap((part) => part.triangles)
}

export function zipRead(buffer) {
  const entries = {}
  let offset = 0
  while (offset + 30 <= buffer.length) {
    const sig = buffer.readUInt32LE(offset)
    if (sig === 0x02014b50 || sig === 0x06054b50) break
    if (sig !== 0x04034b50) throw new Error('Not a zip archive.')
    const method = buffer.readUInt16LE(offset + 8)
    const compSize = buffer.readUInt32LE(offset + 18)
    const nameLen = buffer.readUInt16LE(offset + 26)
    const extraLen = buffer.readUInt16LE(offset + 28)
    const nameStart = offset + 30
    const name = buffer.subarray(nameStart, nameStart + nameLen).toString('utf8')
    const dataStart = nameStart + nameLen + extraLen
    const compressed = buffer.subarray(dataStart, dataStart + compSize)
    if (method === 0) entries[name] = Buffer.from(compressed)
    else if (method === 8) entries[name] = zlib.inflateRawSync(compressed)
    else throw new Error(`Unsupported zip method ${method} for ${name}.`)
    offset = dataStart + compSize
  }
  return entries
}

function attrNumber(tag, name) {
  const match = new RegExp(`(?:\\s|^)${name}="([^"]+)"`).exec(tag)
  return match ? Number(match[1]) : null
}

function parseTransform(text) {
  return text.trim().split(/\s+/).map(Number)
}

function transformPoint([x, y, z], m) {
  return [
    m[0] * x + m[3] * y + m[6] * z + m[9],
    m[1] * x + m[4] * y + m[7] * z + m[10],
    m[2] * x + m[5] * y + m[8] * z + m[11],
  ]
}

function transformTriangles(triangles, matrix) {
  return triangles.map((tri) => tri.map((point) => transformPoint(point, matrix)))
}

function multiplyTransforms(a, b) {
  const out = Array(12).fill(0)
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) {
      out[col * 3 + row] = a[row] * b[col * 3] + a[3 + row] * b[col * 3 + 1] + a[6 + row] * b[col * 3 + 2]
    }
  }
  out[9] = a[0] * b[9] + a[3] * b[10] + a[6] * b[11] + a[9]
  out[10] = a[1] * b[9] + a[4] * b[10] + a[7] * b[11] + a[10]
  out[11] = a[2] * b[9] + a[5] * b[10] + a[8] * b[11] + a[11]
  return out
}

function parseMeshFromObjectBody(body) {
  const vertexTags = [...body.matchAll(/<vertex\b[^>]*>/g)].map((m) => m[0])
  const vertices = vertexTags.map((tag) => [attrNumber(tag, 'x'), attrNumber(tag, 'y'), attrNumber(tag, 'z')])
  const faces = [...body.matchAll(/<triangle\b[^>]*>/g)].map((m) => {
    const tag = m[0]
    return [attrNumber(tag, 'v1'), attrNumber(tag, 'v2'), attrNumber(tag, 'v3')]
  })
  return faces.map(([a, b, c]) => [vertices[a], vertices[b], vertices[c]])
}

function parse3mfExtruders(settingsXml) {
  const extruders = new Map()
  if (!settingsXml) return extruders
  for (const part of settingsXml.matchAll(/<part\b([^>]*)>([\s\S]*?)<\/part>/g)) {
    const id = attrNumber(part[1], 'id')
    const extruder = [...part[2].matchAll(/<metadata\b[^>]*>/g)]
      .map((m) => m[0])
      .find((tag) => /key="extruder"/.test(tag))
    const value = extruder ? attrNumber(extruder, 'value') : null
    if (id !== null && value !== null) extruders.set(id, value)
  }
  for (const object of settingsXml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const id = attrNumber(object[1], 'id')
    if (id === null || extruders.has(id)) continue
    const extruder = [...object[2].matchAll(/<metadata\b[^>]*>/g)]
      .map((m) => m[0])
      .find((tag) => /key="extruder"/.test(tag))
    const value = extruder ? attrNumber(extruder, 'value') : null
    if (value !== null) extruders.set(id, value)
  }
  return extruders
}

export function parse3mfParts(buffer) {
  const entries = zipRead(buffer)
  const modelName = Object.keys(entries).find((name) => name.endsWith('3dmodel.model'))
  if (!modelName) throw new Error('3MF has no 3dmodel.model.')
  const modelXml = entries[modelName].toString('utf8')
  const settingsXml = Object.entries(entries).find(([name]) => name.endsWith('model_settings.config'))?.[1]?.toString('utf8')
  const extruders = parse3mfExtruders(settingsXml)

  const meshes = new Map()
  const assemblies = new Map()
  for (const match of modelXml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const id = attrNumber(match[1], 'id')
    if (id === null) continue
    const body = match[2]
    if (body.includes('<mesh>')) meshes.set(id, parseMeshFromObjectBody(body))
    if (body.includes('<components>')) {
      const components = [...body.matchAll(/<component\b[^>]*>/g)].map((m) => {
        const tag = m[0]
        const objectid = attrNumber(tag, 'objectid')
        const transform = /transform="([^"]+)"/.exec(tag)?.[1]
        return { objectid, transform: parseTransform(transform ?? '1 0 0 0 1 0 0 0 1 0 0 0') }
      })
      assemblies.set(id, components)
    }
  }

  const items = [...modelXml.matchAll(/<item\b[^>]*>/g)].map((m) => {
    const tag = m[0]
    const objectid = attrNumber(tag, 'objectid')
    const transform = /transform="([^"]+)"/.exec(tag)?.[1]
    return { objectid, transform: parseTransform(transform ?? '1 0 0 0 1 0 0 0 1 0 0 0') }
  })

  const parts = []
  const pushMesh = (meshId, matrix) => {
    const triangles = meshes.get(meshId)
    if (!triangles) return
    parts.push({
      filament: extruders.get(meshId) ?? 1,
      triangles: transformTriangles(triangles, matrix),
    })
  }

  const expand = (objectid, matrix) => {
    if (meshes.has(objectid)) {
      pushMesh(objectid, matrix)
      return
    }
    const components = assemblies.get(objectid)
    if (!components) return
    for (const component of components) {
      expand(component.objectid, multiplyTransforms(matrix, component.transform))
    }
  }

  for (const item of items) expand(item.objectid, item.transform)
  if (parts.length) return parts
  return [...meshes.values()].map((triangles) => ({ filament: 1, triangles }))
}

export function loadModelParts(file) {
  const buffer = fs.readFileSync(file)
  if (/\.stl$/i.test(file)) return [{ filament: 1, triangles: parseStl(buffer) }]
  if (/\.3mf$/i.test(file)) return parse3mfParts(buffer)
  throw new Error(`Unsupported model type: ${file}`)
}

export function parseHexColour(text) {
  const hex = String(text).replace(/^#/, '').toUpperCase()
  if (!/^[0-9A-F]{6}$/.test(hex)) return [180, 180, 180]
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]
}

export function encodePng(rgba, width, height) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    const dest = y * (width * 4 + 1)
    raw[dest] = 0
    rgba.copy(raw, dest + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const chunk = (type, data) => {
    const typeBuf = Buffer.from(type)
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])))
    return Buffer.concat([len, typeBuf, data, crc])
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function colourForFilament(filament, colours) {
  return parseHexColour(colours[filament - 1] ?? colours[0] ?? '#B4B4B4')
}

function edgeCross(ax, ay, bx, by, px, py) {
  return (bx - ax) * (py - ay) - (by - ay) * (px - ax)
}

function fillTriangle(zBuffer, pixels, width, height, pts, rgb, shade = 1) {
  const [[x0, y0, z0], [x1, y1, z1], [x2, y2, z2]] = pts
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)))
  const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)))
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)))
  const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)))
  const area = edgeCross(x0, y0, x1, y1, x2, y2)
  if (area === 0) return
  const [r, g, b] = rgb.map((c) => Math.max(0, Math.min(255, Math.round(c * shade))))
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const w0 = edgeCross(x1, y1, x2, y2, x, y) / area
      const w1 = edgeCross(x2, y2, x0, y0, x, y) / area
      const w2 = edgeCross(x0, y0, x1, y1, x, y) / area
      if (w0 < 0 || w1 < 0 || w2 < 0) continue
      const z = w0 * z0 + w1 * z1 + w2 * z2
      const index = y * width + x
      if (z < zBuffer[index]) continue
      zBuffer[index] = z
      const at = index * 4
      pixels[at] = r
      pixels[at + 1] = g
      pixels[at + 2] = b
      pixels[at + 3] = 255
    }
  }
}

function triangleNormal(tri) {
  const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = tri
  const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay)
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az)
  const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  const len = Math.hypot(nx, ny, nz) || 1
  return [nx / len, ny / len, nz / len]
}

export function renderPlatePreview({ parts, bed, colours, width = 800, height = 800 }) {
  const pixels = Buffer.alloc(width * height * 4, 0)
  for (let i = 0; i < width * height; i++) {
    pixels[i * 4] = 245
    pixels[i * 4 + 1] = 245
    pixels[i * 4 + 2] = 242
    pixels[i * 4 + 3] = 255
  }
  const pad = 40
  const scale = Math.min((width - pad * 2) / bed.width, (height - pad * 2) / bed.depth)
  const originX = (width - bed.width * scale) / 2
  const originY = (height - bed.depth * scale) / 2
  const zBuffer = new Float64Array(width * height).fill(-Infinity)
  const project = ([x, y, z]) => [originX + x * scale, originY + (bed.depth - y) * scale, z]
  for (const part of parts) {
    const rgb = colourForFilament(part.filament, colours)
    for (const tri of part.triangles) fillTriangle(zBuffer, pixels, width, height, tri.map(project), rgb)
  }
  const bedRgb = [200, 200, 195]
  const corners = [
    [0, 0, -1],
    [bed.width, 0, -1],
    [bed.width, bed.depth, -1],
    [0, bed.depth, -1],
  ].map(project)
  for (let i = 0; i < 4; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % 4]
    drawLine(pixels, width, height, a[0], a[1], b[0], b[1], bedRgb)
  }
  return encodePng(pixels, width, height)
}

function drawLine(pixels, width, height, x0, y0, x1, y1, rgb) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)))
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps)
    const y = Math.round(y0 + ((y1 - y0) * i) / steps)
    if (x < 0 || y < 0 || x >= width || y >= height) continue
    const at = (y * width + x) * 4
    pixels[at] = rgb[0]
    pixels[at + 1] = rgb[1]
    pixels[at + 2] = rgb[2]
    pixels[at + 3] = 255
  }
}

export function renderViewPreview({ parts, colours, width = 800, height = 800 }) {
  const all = mergeMeshes(parts)
  const pixels = Buffer.alloc(width * height * 4, 0)
  for (let i = 0; i < width * height; i++) {
    pixels[i * 4] = 236
    pixels[i * 4 + 1] = 240
    pixels[i * 4 + 2] = 244
    pixels[i * 4 + 3] = 255
  }
  const project = ([x, y, z]) => {
    const sx = (x - y) * 0.866
    const sy = (x + y) * 0.5 + z
    return [sx, -sy, (x + y) * 0.5 - z]
  }
  const projectedBounds = { min: [Infinity, Infinity], max: [-Infinity, -Infinity] }
  for (const point of all.flat()) {
    const [sx, sy] = project(point)
    projectedBounds.min[0] = Math.min(projectedBounds.min[0], sx)
    projectedBounds.min[1] = Math.min(projectedBounds.min[1], sy)
    projectedBounds.max[0] = Math.max(projectedBounds.max[0], sx)
    projectedBounds.max[1] = Math.max(projectedBounds.max[1], sy)
  }
  const pad = 48
  const spanX = Math.max(projectedBounds.max[0] - projectedBounds.min[0], 1)
  const spanY = Math.max(projectedBounds.max[1] - projectedBounds.min[1], 1)
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY)
  const midX = (projectedBounds.min[0] + projectedBounds.max[0]) / 2
  const midY = (projectedBounds.min[1] + projectedBounds.max[1]) / 2
  const toPixel = (point) => {
    const [sx, sy, depth] = project(point)
    return [width / 2 + (sx - midX) * scale, height / 2 + (sy - midY) * scale, depth]
  }
  const light = [0.4, -0.3, 0.85]
  const lightLen = Math.hypot(...light)
  const lightN = light.map((n) => n / lightLen)
  const zBuffer = new Float64Array(width * height).fill(-Infinity)
  for (const part of parts) {
    const rgb = colourForFilament(part.filament, colours)
    for (const tri of part.triangles) {
      const normal = triangleNormal(tri)
      const shade = 0.35 + 0.65 * Math.max(0, normal[0] * lightN[0] + normal[1] * lightN[1] + normal[2] * lightN[2])
      fillTriangle(zBuffer, pixels, width, height, tri.map(toPixel), rgb, shade)
    }
  }
  return encodePng(pixels, width, height)
}

export function sliceArtifactPaths(outDir, baseName) {
  return {
    gcode: path.join(outDir, `${baseName}.gcode`),
    stl: path.join(outDir, `${baseName}.stl`),
    platePng: path.join(outDir, `${baseName}-plate.png`),
    viewPng: path.join(outDir, `${baseName}-view.png`),
  }
}

export function writeSliceArtifacts({ modelFile, outDir, baseName, colours, bed }) {
  const parts = loadModelParts(modelFile)
  if (!parts.length || !parts.some((part) => part.triangles.length)) {
    throw new Error(`No mesh data in ${modelFile}.`)
  }
  const paths = sliceArtifactPaths(outDir, baseName)
  fs.writeFileSync(paths.stl, writeBinaryStl(mergeMeshes(parts)))
  fs.writeFileSync(paths.platePng, renderPlatePreview({ parts, bed, colours }))
  fs.writeFileSync(paths.viewPng, renderViewPreview({ parts, colours }))
  return { ...paths, parts }
}

function parseBinaryStl(buffer) {
  const count = buffer.readUInt32LE(80)
  const triangles = []
  for (let i = 0; i < count; i++) {
    const at = 84 + i * 50 + 12
    triangles.push([0, 1, 2].map((k) => [0, 1, 2].map((c) => buffer.readFloatLE(at + k * 12 + c * 4))))
  }
  return triangles
}

function parseAsciiStl(text) {
  const vertices = [...text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])])
  const triangles = []
  for (let i = 0; i + 2 < vertices.length; i += 3) triangles.push(vertices.slice(i, i + 3))
  return triangles
}

export function meshBounds(meshes) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const point of meshes.flat(2)) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], point[i])
      max[i] = Math.max(max[i], point[i])
    }
  }
  return { min, max }
}

function indexMesh(triangles) {
  const vertices = []
  const lookup = new Map()
  const faces = triangles.map((triangle) =>
    triangle.map((point) => {
      const rounded = point.map((n) => Math.round(n * 10000) / 10000)
      const key = rounded.join(',')
      if (!lookup.has(key)) {
        lookup.set(key, vertices.length)
        vertices.push(rounded)
      }
      return lookup.get(key)
    }),
  )
  return { vertices, faces }
}

export function escapeXml(text) {
  return String(text).replace(/[<>&"']/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch])
}

// Counts edges that are not shared by exactly two triangles (holes or
// non-manifold seams) and the signed volume. A negative volume means the
// normals point inwards. Slicers repair small faults but can drop or fill
// whole regions of a broken mesh.
export function meshReport(triangles) {
  const edges = new Map()
  let volume = 0
  for (const triangle of triangles) {
    const keys = triangle.map((point) => point.map((n) => Math.round(n * 10000) / 10000).join(','))
    for (let i = 0; i < 3; i++) {
      const [a, b] = [keys[i], keys[(i + 1) % 3]].sort()
      const key = `${a}|${b}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = triangle
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
  }
  const badEdges = [...edges.values()].filter((count) => count !== 2).length
  return { triangles: triangles.length, badEdges, volume: Math.round(volume * 100) / 100 }
}

export function translate(triangles, [dx, dy, dz]) {
  return triangles.map((triangle) => triangle.map(([x, y, z]) => [x + dx, y + dy, z + dz]))
}

const OBJECT_GAP = 10

// Each object is centred on its own origin, resting on z = 0. The objects
// sit in a row across the middle of the bed. slice.mjs then lets OrcaSlicer
// arrange the plate, so this layout only matters when a person opens the file.
export function layoutObjects(objects, bed) {
  const placed = objects.map((object) => {
    const bounds = meshBounds(object.parts.map((part) => part.triangles))
    const shift = [-(bounds.min[0] + bounds.max[0]) / 2, -(bounds.min[1] + bounds.max[1]) / 2, -bounds.min[2]]
    const parts = object.parts.map((part) => ({ ...part, triangles: translate(part.triangles, shift) }))
    return { ...object, parts, width: bounds.max[0] - bounds.min[0] }
  })
  const total = placed.reduce((sum, object) => sum + object.width, 0) + OBJECT_GAP * (placed.length - 1)
  let x = bed.width / 2 - total / 2
  return placed.map((object) => {
    const position = [Math.round((x + object.width / 2) * 1000) / 1000, bed.depth / 2, 0]
    x += object.width + OBJECT_GAP
    return { ...object, position }
  })
}

function meshXml(id, triangles) {
  const { vertices, faces } = indexMesh(triangles)
  const vs = vertices.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')
  const ts = faces.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')
  return `<object id="${id}" type="model"><mesh><vertices>${vs}</vertices><triangles>${ts}</triangles></mesh></object>`
}

const IDENTITY_4X4 = '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1'

// OrcaSlicer only keeps a per-part filament when the 3MF uses the Bambu
// layout: a parent object with components, plus Metadata/model_settings.config
// naming each part's extruder. A plain multi-object 3MF slices in one colour.
// objects: [{ name, position: [x, y, z], parts: [{ name, filament, triangles }] }]
export function buildOrca3mf({ title, objects }) {
  let nextId = 1
  const resources = []
  const items = []
  const configs = []
  const instances = []
  for (const [index, object] of objects.entries()) {
    const partIds = object.parts.map((part) => {
      const id = nextId++
      resources.push(meshXml(id, part.triangles))
      return id
    })
    const parentId = nextId++
    const components = partIds.map((id) => `<component objectid="${id}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>`).join('')
    resources.push(`<object id="${parentId}" type="model"><components>${components}</components></object>`)
    const [x, y, z] = object.position
    items.push(`<item objectid="${parentId}" transform="1 0 0 0 1 0 0 0 1 ${x} ${y} ${z}" printable="1"/>`)
    const partConfig = object.parts
      .map(
        (part, i) =>
          `<part id="${partIds[i]}" subtype="normal_part"><metadata key="name" value="${escapeXml(part.name)}"/><metadata key="matrix" value="${IDENTITY_4X4}"/><metadata key="extruder" value="${part.filament}"/></part>`,
      )
      .join('')
    configs.push(
      `<object id="${parentId}"><metadata key="name" value="${escapeXml(object.name)}"/><metadata key="extruder" value="${object.parts[0].filament}"/>${partConfig}</object>`,
    )
    instances.push(
      `<model_instance><metadata key="object_id" value="${parentId}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="${100 + index}"/></model_instance>`,
    )
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
<metadata name="Application">BambuStudio-02.00.00.00</metadata>
<metadata name="BambuStudio:3mfVersion">1</metadata>
<metadata name="Title">${escapeXml(title)}</metadata>
<resources>${resources.join('')}</resources>
<build>${items.join('')}</build></model>`
  const settings = `<?xml version="1.0" encoding="UTF-8"?>
<config>${configs.join('')}
<plate><metadata key="plater_id" value="1"/><metadata key="locked" value="false"/>${instances.join('')}</plate></config>`
  return {
    '[Content_Types].xml':
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    '_rels/.rels':
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': model,
    'Metadata/model_settings.config': settings,
  }
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

export function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

// A stored (uncompressed) zip is enough for a 3MF and avoids a dependency.
export function zipStore(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, 'utf8')
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameBuf, data)
    centrals.push(central, nameBuf)
    offset += local.length + nameBuf.length + data.length
  }
  const centralSize = centrals.reduce((sum, buf) => sum + buf.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(centrals.length / 2, 8)
  end.writeUInt16LE(centrals.length / 2, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, ...centrals, end])
}

// Moonraker's job history records how each job ended, which is more reliable
// than reading print_stats after the fact.
const HISTORY_OUTCOMES = {
  completed: 'complete',
  cancelled: 'cancelled',
  error: 'error',
  klippy_shutdown: 'error',
  klippy_disconnect: 'error',
  interrupted: 'error',
  server_exit: 'error',
  in_progress: 'printing',
}

export function jobOutcome(job) {
  if (!job) return null
  return {
    file: job.filename,
    outcome: HISTORY_OUTCOMES[job.status] ?? job.status,
    started: job.start_time ? new Date(job.start_time * 1000) : null,
    printSeconds: Math.round(job.print_duration ?? 0),
    filamentMm: Math.round(job.filament_used ?? 0),
  }
}

// --set key=value on the command line. Each key goes to the profile file that
// already defines it, so a typo fails loudly instead of being ignored.
export function applySettings(profiles, pairs) {
  const out = Object.fromEntries(Object.entries(profiles).map(([kind, data]) => [kind, { ...data }]))
  for (const pair of pairs) {
    const at = pair.indexOf('=')
    if (at < 1) throw new Error(`--set needs key=value, got "${pair}".`)
    const key = pair.slice(0, at)
    const value = pair.slice(at + 1)
    const kind = ['process', 'machine', 'filament'].find((k) => key in out[k])
    if (!kind) throw new Error(`Unknown setting "${key}". Check the name in profiles/<printer>/process.json.`)
    out[kind][key] = Array.isArray(out[kind][key]) ? out[kind][key].map(() => value) : value
  }
  return out
}

export function parseColours(text) {
  const colours = String(text)
    .split(/[,;\s]+/)
    .filter(Boolean)
    .map((c) => (c.startsWith('#') ? c : `#${c}`).toUpperCase())
  const bad = colours.find((c) => !/^#[0-9A-F]{6}$/.test(c))
  if (bad) throw new Error(`Colours are #RRGGBB values, got "${bad}".`)
  return colours
}

export function parseArgs(argv, booleans = []) {
  const positional = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      positional.push(arg)
      continue
    }
    const [key, inline] = arg.slice(2).split(/=(.*)/s)
    const next = argv[i + 1]
    const takesValue = !booleans.includes(key) && next !== undefined && !next.startsWith('--')
    const value = inline ?? (takesValue ? (i++, next) : true)
    flags[key] = key in flags ? [].concat(flags[key], value) : value
  }
  return { positional, flags }
}
