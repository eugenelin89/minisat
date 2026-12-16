import assert from 'node:assert/strict'
import test from 'node:test'
import { paired, parsePages } from '../app/metadata.js'

// Generated header and key fields only. No question text or source documents.
const id = n => n.toString(16).padStart(8, '0')
const header = (n, section = 'Math', exam = 'SAT') =>
  `Question ID: ${id(n)} Assessment ${exam} Test ${section} ID: ${id(n)}`
const answer = (key, level = 'Hard') =>
  `Correct Answer: ${key} Question Difficulty: ${level}`

test('matches reordered exports by ID, including a key on a separate page', () => {
  const rw = header(1, 'Reading and Writing'), math = header(2)
  const papers = parsePages([rw, math], 'questions')
  const keys = parsePages([math, answer('1 / 2 or .5'), rw + ' ' + answer('D')], 'keys')
  assert.deepEqual([papers.reasons, keys.reasons], [{}, {}])
  const matches = paired([...papers.docs, ...keys.docs])
  assert.deepEqual(matches.map(q => [q.id, q.part, q.paper.first, q.solution.first,
    q.solution.last, q.solution.key]), [
    [id(1), 'rw', 1, 3, 3, 'D'],
    [id(2), 'math', 2, 1, 2, '1/2|.5']
  ])
})

test('rejects missing headers, non-SAT, lower difficulty and inconsistent IDs', () => {
  for (const [text, reason] of [
    [answer('A'), 'no question headers'],
    [header(1, 'Math', 'PSAT'), 'missing SAT section or non-SAT'],
    [header(1) + ' ' + answer('A', 'Medium'), 'below Hard'],
    [header(1) + ' ' + answer('A', 'Easy'), 'below Hard'],
    [header(1) + ' Correct Answer: A', 'missing Hard label'],
    [header(1) + ' ID: ' + id(2), 'inconsistent ID']
  ]) {
    assert.deepEqual(parsePages([text], 'fixture'), { docs: [], reasons: { [reason]: 1 } })
  }
})

test('unmatched IDs, mixed sections and conflicting keys never form pairs', () => {
  const paper = parsePages([header(1)], 'questions').docs
  const solution = (n, key, part) => parsePages([header(n, part) + ' ' + answer(key)], 'keys').docs
  const matching = solution(1, 'A')
  assert.equal(paired([...paper, ...matching]).length, 1)
  assert.deepEqual(paired([...paper, ...solution(2, 'A')]), [])
  assert.deepEqual(paired([...paper, ...solution(1, 'A', 'Reading & Writing')]), [])
  assert.deepEqual(paired([...paper, ...matching, ...solution(1, 'B')]), [])
})
