import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Metadata only. The synthetic references have no corresponding documents.
export function seedCatalog(dataDir) {
  const ref = (digit, page) => ({ file: digit.repeat(64), first: page, last: page })
  const questions = Array.from({ length: 480 }, (_, i) => ({
    id: i.toString(16).padStart(8, '0'),
    part: i < 240 ? 'rw' : 'math',
    key: i < 240 ? String.fromCharCode(65 + (i % 4)) : String(i),
    paper: ref('1', i + 1),
    solution: ref('2', i + 1)
  }))
  const catalog = { questions, files: [] }
  writeFileSync(join(dataDir, 'catalog.json'), JSON.stringify(catalog), { flag: 'wx' })
  return catalog
}
