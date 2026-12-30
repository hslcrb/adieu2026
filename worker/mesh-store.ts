import type { SqlStorage } from '@cloudflare/workers-types'
import { runAuth } from './auth'

export type MeshCommand = { hash: string } & (
  | {op:'redeem'; key:string; expires:number}
  | {op:'list'|'status'}
  | {op:'delete'; id:string}
  | {op:'save'; id:string; box:string}
)
type Item = { id: string; box: string; saved: number }
type Reply = { ok: boolean; error?: number; items?: Item[] }

// Invoked inside the member object's transaction. Authorization, quota,
// code consumption and writes see the same revocation/deletion state.
export function runMesh(sql:SqlStorage, cmd:MeshCommand): Reply {
  if (!runAuth(sql, {op:'check',hash:cmd.hash}).ok) return {ok:false,error:401}
  if (cmd.op === 'status') return {ok:true}
  const now = Date.now()
  sql.exec('CREATE TABLE IF NOT EXISTS mesh_limits (slot INTEGER PRIMARY KEY, until_ms INTEGER, n INTEGER) STRICT')
  sql.exec('INSERT INTO mesh_limits VALUES(1,?,1) ON CONFLICT(slot) DO UPDATE SET n=CASE WHEN until_ms<=? THEN 1 ELSE n+1 END, until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END',now+60000,now,now)
  if (sql.exec<{n:number}>('SELECT n FROM mesh_limits').toArray()[0].n > 60) return {ok:false,error:429}
  if (cmd.op === 'redeem') {
    if (cmd.expires <= now) return {ok:false}
    sql.exec('CREATE TABLE IF NOT EXISTS mesh_used (code TEXT PRIMARY KEY, expires INTEGER) STRICT')
    sql.exec('DELETE FROM mesh_used WHERE expires <= ?',now)
    const ok = sql.exec('INSERT OR IGNORE INTO mesh_used VALUES(?,?)',cmd.key,cmd.expires).rowsWritten > 0
    return {ok}
  }
  sql.exec('CREATE TABLE IF NOT EXISTS mesh_mail (id TEXT PRIMARY KEY, box TEXT NOT NULL, saved INTEGER NOT NULL) STRICT')
  if (cmd.op === 'list') return {ok:true,items:sql.exec<Item>('SELECT id, box, saved FROM mesh_mail ORDER BY saved DESC, id LIMIT 60').toArray()}
  if (cmd.op === 'save') {
    if (sql.exec<{n:number}>('SELECT COUNT(*) AS n FROM mesh_mail WHERE id<>?',cmd.id).toArray()[0].n >= 60)
      return {ok:false,error:409}
    sql.exec('INSERT OR REPLACE INTO mesh_mail VALUES(?,?,?)',cmd.id,cmd.box,now)
  }
  if (cmd.op === 'delete') sql.exec('DELETE FROM mesh_mail WHERE id=?',cmd.id)
  return {ok:true}
}
