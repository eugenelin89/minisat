import {DatabaseSync} from 'node:sqlite'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
export function openDatabase(dataDir){
  mkdirSync(join(dataDir,'files'),{recursive:true,mode:0o700})
  const db=new DatabaseSync(join(dataDir,'minisat.sqlite'))
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, username TEXT COLLATE NOCASE UNIQUE, display_name TEXT,
      joined INTEGER NOT NULL, admin INTEGER NOT NULL DEFAULT 0 CHECK(admin IN (0,1)),
      password TEXT, setup TEXT UNIQUE, setup_expires INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS single_owner ON users(admin) WHERE admin=1;
    CREATE TABLE IF NOT EXISTS recovery_codes (
      user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      digest TEXT UNIQUE NOT NULL
    );
    CREATE TABLE IF NOT EXISTS logins (
      digest TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS end_login ON logins(expires);
    CREATE TABLE IF NOT EXISTS practice_sessions (
      id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES users(id), day INTEGER NOT NULL,
      started INTEGER NOT NULL, ended INTEGER, revision INTEGER NOT NULL DEFAULT 0, response TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_open ON practice_sessions(student) WHERE ended IS NULL;
    CREATE INDEX IF NOT EXISTS student_history ON practice_sessions(student,started);
    CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY, data TEXT NOT NULL);
  `)
  // Upgrade existing attempts in place. Old scores and running timers start with no breaks.
  atomic(db,()=>{
    const columns=db.prepare('PRAGMA table_info(practice_sessions)').all().map(c=>c.name)
    if(!columns.includes('paused_at'))db.exec('ALTER TABLE practice_sessions ADD COLUMN paused_at INTEGER')
    if(!columns.includes('paused_ms'))db.exec('ALTER TABLE practice_sessions ADD COLUMN paused_ms INTEGER NOT NULL DEFAULT 0')
  })
  return db
}
export function atomic(db,work){
  db.exec('BEGIN IMMEDIATE')
  try{const result=work();db.exec('COMMIT');return result}
  catch(error){db.exec('ROLLBACK');throw error}
}
