import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { createBank, empty, grade, readAnswers } from '../bank.mjs'
import { seedCatalog } from './synthetic.mjs'

function setup(t, seed = false) {
  const root = mkdtempSync(join(tmpdir(), 'minisat-bank-'))
  const dir = join(root, 'files')
  const db = new DatabaseSync(':memory:')
  t.after(() => { db.close(); rmSync(root, { recursive: true }) })
  const catalog = seed ? seedCatalog(root) : null
  return { dir, db, catalog, bank: createBank(db, dir) }
}

test('a new installation starts with no files, test items, or scheduled tests', t => {
  const { bank } = setup(t)
  assert.deepEqual(bank.get(), {
    view: { version: 0, days: [], waiting: [], rw: 0, math: 0 },
    plans: [], questions: [], files: []
  })
  assert.equal(readAnswers(empty(), 0, bank.get()), null)
})

test('a private legacy catalog keeps its interleaved test numbers and grades', t => {
  const { bank, catalog: { questions } } = setup(t, true)
  const initial = bank.get()
  assert.equal(initial.plans.length, 30)
  assert.equal(new Set(initial.view.days.flat().map(q => q.id)).size, 480)
  assert.equal(initial.view.days.flat().filter(q => q.numeric).length, 240)
  for (const [day, plan] of initial.plans.entries()) {
    const expected = ['rw','math'].flatMap(part =>
      questions.filter(q => q.part === part).filter((_, n) => n % 30 === day))
    assert.deepEqual(plan, expected)
    assert(initial.view.days[day].every(q => !('key' in q) && !('solution' in q)))
    const state = empty()
    state.answers = expected.map(q => q.key.split('|')[0])
    assert.deepEqual(readAnswers(state, day, initial), state)
    assert(grade(day, state, initial).every(q => q.ok))
    state.answers[0] = 'X'
    assert.equal(readAnswers(state, day, initial), null)
  }
})

for (const seed of [false, true]) {
  test('private staging and atomic publication on ' + (seed ? 'legacy' : 'empty') + ' bank', t => {
    const { dir, db, bank } = setup(t, seed)
    const initial = bank.get()
    const n = initial.plans.length
    const ref = role => {
      const pdf = Buffer.from('%PDF-1.7\n' + role)
      const file = createHash('sha256').update(pdf).digest('hex')
      assert.throws(() => bank.stage(file, Buffer.from('%PDF-1.7\nwrong')), { status: 400 })
      assert.deepEqual(bank.stage(file, pdf), { verified: file })
      assert.deepEqual(bank.stage(file, pdf), { verified: file })
      assert.equal(bank.locate(file), null)
      return { file, first: 1, last: 1 }
    }
    const paper = ref('question'), solution = ref('explanation')
    const questions = Array.from({ length: 16 }, (_, i) => ({
      id: 'aadd00' + String(i).padStart(2, '0'), part: i < 8 ? 'rw' : 'math',
      key: i < 8 ? 'B' : '3/5|0.6', paper, solution
    }))
    const publish = (items, version = 0) => bank.publish({ version, questions: items })
    assert.throws(() => publish([questions[0], questions[0]]), { status: 409 })
    assert.throws(() => publish([{ ...questions[8], key: '1/0' }]), { status: 400 })
    assert.throws(() => publish([{ ...questions[0], paper: { ...paper, file: '0'.repeat(64) } }]), { status: 400 })
    assert.throws(() => publish([{ ...questions[0], unrecognized: true }]), { status: 400 })
    assert.equal(bank.locate(paper.file), null)
    assert.equal(bank.locate('../db/catalog.json'), null)
    const first = publish(questions.slice(0, 8))
    assert.equal(first.bank.waiting.length, 8)
    assert.equal(first.bank.days.length, n)
    assert.equal(first.bank.rw, n * 8 + 8)
    assert.equal(first.bank.math, n * 8)
    assert.equal(bank.locate(paper.file), join(dir, paper.file + '.pdf'))
    assert.throws(() => publish(questions.slice(8)), { status: 409 })
    assert.throws(() => publish(questions, 1), { status: 409 })
    const second = publish(questions.slice(8), 1)
    assert.equal(second.bank.days.length, n + 1)
    assert.equal(second.bank.waiting.length, 0)
    const persisted = createBank(db, dir).get()
    assert.deepEqual(persisted.plans.slice(0, n), initial.plans)
    assert.deepEqual(persisted.plans[n], questions)
    assert.equal(persisted.view.version, 2)
  })
}
