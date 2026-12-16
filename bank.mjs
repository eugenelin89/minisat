import { createHash, randomUUID } from 'node:crypto'
import { linkSync, lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { check } from './app/metadata.js'
import { markdownBank } from './markdown-bank.mjs'

const sections = ['rw', 'math']
const split = questions => sections.map(part => questions.filter(q => q.part === part))
export const forStudent = ({ id, part, key, paper }) => ({ id, part, numeric: !/^[A-D]$/.test(key), paper })

// Existing installations can keep their original 30-test plan in the private
// data directory. A fresh installation uses only the batches published there.
function readLegacyCatalog(filesDir) {
  const path = resolve(filesDir, '..', 'catalog.json')
  let catalog
  try {
    catalog = JSON.parse(readFileSync(path, 'utf8'))
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
    catalog = { questions: [], files: [] }
  }
  if (!Array.isArray(catalog?.questions) || !Array.isArray(catalog.files))
    throw new Error('Invalid private catalog format.')
  const original = split(catalog.questions)
  const days = catalog.questions.length ? 30 : 0
  if (catalog.questions.length !== days * 16 || original.some(part => part.length !== days * 8))
    throw new Error('Incomplete legacy catalog. Restore the original plan to preserve test numbering.')
  const fixed = Array.from({ length: days }, (_, day) =>
    original.flatMap(list => Array.from({ length: 8 }, (_, slot) => list[day + slot * days])))
  return { catalog, fixed }
}

function assemble(rows, { catalog, fixed }) {
  const batches = rows.map(row => JSON.parse(row.manifest))
  const added = batches.flatMap(b => b.questions)
  const parts = split(added)
  const count = Math.floor(Math.min(parts[0].length, parts[1].length) / 8)
  const plans = fixed.concat(Array.from({ length: count }, (_, i) =>
    parts.flatMap(list => list.slice(i * 8, i * 8 + 8))))
  const view = {
    version: rows.at(-1)?.seq ?? 0,
    days: plans.map(list => list.map(forStudent)),
    waiting: parts.flatMap(list => list.slice(count * 8)).map(forStudent),
    rw: fixed.length * 8 + parts[0].length,
    math: fixed.length * 8 + parts[1].length
  }
  return { view, plans, questions: [...catalog.questions, ...added],
    files: [...catalog.files, ...batches.flatMap(b => b.files)] }
}

export const duration = 30 * 60 * 1000
export const empty = () => ({ answers: Array(16).fill(''), flags: Array(16).fill(false), i: 0 })

export function readAnswers(value, day, bank) {
  if (!value || typeof value !== 'object' || !Number.isInteger(day) || !bank.view.days[day]) return null
  const { answers, flags, i } = value
  if (!Number.isInteger(i) || i < 0 || i > 15 || !Array.isArray(answers) ||
      answers.length !== 16 || !Array.isArray(flags) || flags.length !== 16) return null
  for (const [j, q] of bank.view.days[day].entries()) {
    const pattern = q.numeric ? /^[0-9./+\-]{0,30}$/ : /^[A-D]?$/
    if (typeof flags[j] !== 'boolean' || typeof answers[j] !== 'string' || !pattern.test(answers[j])) return null
  }
  return { answers, flags, i }
}

export function grade(day, state, bank) {
  return bank.plans[day].map((q, j) => ({
    id: q.id, answer: state.answers[j], flag: state.flags[j], ok: check(state.answers[j], q.key),
    key: q.key, solution: q.solution
  }))
}

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}

const exact = (item, keys) => item && typeof item === 'object' && !Array.isArray(item) &&
  Object.keys(item).length === keys.length && keys.every(k => Object.hasOwn(item, k))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const validHash = hash => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)
const validRef = ref => exact(ref, ['file', 'first', 'last']) && validHash(ref.file) &&
  Number.isInteger(ref.first) && ref.first > 0 && Number.isInteger(ref.last) &&
  ref.last >= ref.first && ref.last <= 10000 && ref.last - ref.first <= 20
const validKey = key => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\/\d+)?$/.test(key) && check(key, key)
const validQuestion = q => exact(q, ['id', 'part', 'key', 'paper', 'solution']) &&
  typeof q.id === 'string' && /^[a-f0-9]{8}$/.test(q.id) && sections.includes(q.part) &&
  validRef(q.paper) && validRef(q.solution) && q.paper.file !== q.solution.file &&
  typeof q.key === 'string' && q.key.length <= 100 &&
  (/^[A-D]$/.test(q.key) || (q.part === 'math' && q.key.split('|').every(validKey)))

const maxBytes = 32 * 1024 * 1024
function fileSize(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  return stat?.isFile() && stat.size >= 10 && stat.size <= maxBytes ? stat.size : 0
}

export function createBank(db, filesDir) {
  mkdirSync(filesDir, { recursive: true, mode: 0o700 })
  const legacy = readLegacyCatalog(filesDir)
  const pdf = hash => resolve(filesDir, hash + '.pdf')
  db.exec(`CREATE TABLE IF NOT EXISTS question_batches (
    seq INTEGER PRIMARY KEY NOT NULL, published INTEGER NOT NULL, manifest TEXT NOT NULL
  )`)
  const latest = db.prepare('SELECT coalesce(max(seq), 0) AS version FROM question_batches')
  const batches = db.prepare('SELECT seq, manifest FROM question_batches ORDER BY seq')
  const append = db.prepare(`INSERT INTO question_batches (seq, published, manifest)
    VALUES (?, ?, ?) ON CONFLICT(seq) DO NOTHING`)
  let current
  function get() {
    if (!current || current.view.version !== latest.get().version) current = assemble(batches.all(), legacy)
    return current
  }

  // Content-addressed files become readable only through a published manifest.
  function locate(hash) {
    if (!validHash(hash)) return null
    const file = get().files.find(f => f.hash === hash)
    return file && fileSize(pdf(hash)) === file.bytes ? pdf(hash) : null
  }

  function stage(hash, buffer) {
    if (!validHash(hash) || !Buffer.isBuffer(buffer) || buffer.length < 10 || buffer.length > maxBytes ||
        buffer.toString('latin1', 0, 5) !== '%PDF-' || digest(buffer) !== hash)
      fail('Select a valid PDF up to 32 MB and try again.')
    const path = pdf(hash)
    const temp = resolve(filesDir, '.upload-' + randomUUID())
    // Link a complete file without overwriting any existing or concurrent upload.
    try {
      writeFileSync(temp, buffer, { flag: 'wx', mode: 0o600, flush: true })
      try {
        linkSync(temp, path)
      } catch (err) {
        if (err.code !== 'EEXIST') throw err
        if (fileSize(path) !== buffer.length || digest(readFileSync(path)) !== hash)
          fail('The stored PDF could not be verified.', 503)
      }
    } finally {
      try { unlinkSync(temp) } catch (err) { if (err.code !== 'ENOENT') throw err }
    }
    return { verified: hash }
  }

  function publish(value) {
    if (!exact(value, ['version', 'questions']) || !Number.isSafeInteger(value.version) || value.version < 0 ||
        !Array.isArray(value.questions) || value.questions.length < 1 || value.questions.length > 1000)
      fail('Choose a batch of up to 1,000 new questions.')
    const { version, questions } = value
    const bank = get()
    const conflict = 'Another upload was published. Reload the page and check the files again.'
    if (version !== bank.view.version) fail(conflict, 409)
    const known = new Set(bank.questions.map(q => q.id))
    const roles = new Map()
    for (const q of bank.questions) {
      roles.set(q.paper.file, 'paper')
      roles.set(q.solution.file, 'solution')
    }
    const needed = new Set()
    for (const q of questions) {
      if (!validQuestion(q)) fail('Check the selected questions and answer keys.')
      if (known.has(q.id)) fail('A question ID already exists. Check the files again.', 409)
      known.add(q.id)
      for (const role of ['paper', 'solution']) {
        const hash = q[role].file
        if (roles.has(hash) && roles.get(hash) !== role) fail('Use separate files for questions and explanations.')
        roles.set(hash, role)
        needed.add(hash)
      }
    }
    if (needed.size > 16) fail('Select up to 16 PDF files per batch.')
    const files = Array.from(needed, hash => {
      const bytes = fileSize(pdf(hash))
      if (!bytes) fail('A file is missing. Retry the upload.')
      return { hash, bytes }
    })
    // One insert commits all questions and any new file references at once.
    const inserted = append.run(version + 1, Date.now(), JSON.stringify({ files, questions }))
    if (!inserted.changes) fail(conflict, 409)
    return { added: questions.length, bank: get().view }
  }
  return { get, publish, stage, locate, ...markdownBank(db,get,append) }
}
