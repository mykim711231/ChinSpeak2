// 배포 콘텐츠 SQLite 로더. md는 검증 원본, 배포는 data/content.sqlite (sql.js WASM).
import initSqlJs, { type Database } from 'sql.js';

const B = import.meta.env.BASE_URL;
let dbP: Promise<Database> | null = null;

export const getDb = (): Promise<Database> => (dbP ??= (async () => {
  const SQL = await initSqlJs({ locateFile: () => `${B}sql-wasm.wasm` });
  try {
    const response = await fetch(`${B}data/content.sqlite`);
    if (!response.ok) return new SQL.Database();
    return new SQL.Database(new Uint8Array(await response.arrayBuffer()));
  } catch {
    return new SQL.Database();
  }
})().catch((error) => { dbP = null; throw error; }));

export function select(db: Database, sql: string, params: (string | number)[] = []): Record<string, unknown>[] {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  const out: Record<string, unknown>[] = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}
