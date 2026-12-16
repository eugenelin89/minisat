import {createHash, randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {openDatabase, atomic} from '../database.mjs'
import {settings} from '../settings.mjs'

const random = () => randomBytes(32).toString('hex')
const owner = db => db.prepare('SELECT id,username,password FROM users WHERE admin=1').get()

export function checkAdmin(db) {
  const admin = owner(db)
  if (!admin?.username || !admin.password) throw Error('Finish admin setup first with the init command.')
  return admin.username
}

// Only a local operator with access to the database can issue an admin link.
// The existing password and sessions stay valid until the link is redeemed.
export function prepareAdminLink(db, action, digest, now=Date.now()) {
  if (!['init','recover'].includes(action) || typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest))
    throw Error('Invalid admin link request.')
  return atomic(db, () => {
    const expires = now + 30 * 60 * 1000
    let username
    if (action === 'init') {
      const existing = owner(db)
      if (existing?.username || existing?.password) throw Error('Admin already activated. Use recover for a forgotten password.')
      if (!existing) {
        db.prepare('INSERT INTO users (id,display_name,joined,admin) VALUES (?,?,?,1)').run(random(),'Administrator',now)
      }
    } else {
      username = checkAdmin(db)
    }
    db.prepare('UPDATE users SET setup=?,setup_expires=? WHERE admin=1').run(digest,expires)
    return {username,expires}
  })
}

function main() {
  process.umask(0o077)
  const [action,flag,...rest] = process.argv.slice(2)
  if (!['init','recover','check','recover-digest'].includes(action) || rest.length || (flag && flag !== '--production'))
    throw Error('Usage: node ops/admin.mjs init|recover|check [--production]')
  const {dataDir,origin} = settings(flag === '--production')
  const db = action === 'init' ? openDatabase(dataDir) :
    new DatabaseSync(join(dataDir,'minisat.sqlite'),{readOnly:action==='check'})
  try {
    db.exec('PRAGMA busy_timeout=5000')
    if (action === 'check') {
      checkAdmin(db)
      console.log('Admin recovery ready.')
      return
    }
    // A trusted remote launcher can keep the secret on its own device.
    if (action === 'recover-digest') {
      const digest = readFileSync(0,'utf8').trim()
      console.log(JSON.stringify(prepareAdminLink(db,'recover',digest)))
      return
    }
    const token = random()
    const {username} = prepareAdminLink(db,action,createHash('sha256').update(token).digest('hex'))
    if (username) console.log('Existing admin username is '+username)
    console.log('Keep this link private. It works once and expires in 30 minutes.')
    console.log(origin+'/minisat#'+(action === 'init' ? 'activate' : 'reset')+'='+token)
  } finally { db.close() }
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try { main() }
  catch (err) { console.error(err.message); process.exitCode=1 }
}
