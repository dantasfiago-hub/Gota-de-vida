import * as SQLite from 'expo-sqlite';

/**
 * Armazenamento local em SQLite (expo-sqlite). Mesma interface de antes (load/save/remove),
 * então os serviços e as telas não mudam.
 *
 * Tabelas:
 *  - records(collection, id, position, json): uma linha por registro de uma lista
 *    (usuários, campanhas, agendamentos, doações, exames, notificações...).
 *  - kv(key, value): valores que não são listas (sessão, marcadores de coleção).
 */
const DB_NAME = 'gotadevida.db';
const ARRAY_MARK = 'col:';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS records (
          collection TEXT NOT NULL,
          id TEXT NOT NULL,
          position INTEGER NOT NULL,
          json TEXT NOT NULL,
          PRIMARY KEY (collection, id)
        );
        CREATE INDEX IF NOT EXISTS records_by_collection ON records (collection, position);
      `);
      return db;
    })();
  }
  return dbPromise;
}

// Todas as operações entram em uma fila: o app chama vários load/save ao mesmo tempo
// (Promise.all nas telas) e transações do SQLite não podem se misturar.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: (db: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const run = queue.then(async () => fn(await getDb()));
  queue = run.catch(() => undefined);
  return run;
}

const isRecordList = (v: unknown): v is { id: string }[] =>
  Array.isArray(v) && v.every((x) => x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string');

async function readStored<T>(db: SQLite.SQLiteDatabase, key: string): Promise<{ found: boolean; value?: T }> {
  const mark = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', ARRAY_MARK + key);
  if (mark) {
    const rows = await db.getAllAsync<{ json: string }>('SELECT json FROM records WHERE collection = ? ORDER BY position', key);
    return { found: true, value: rows.map((r) => JSON.parse(r.json)) as T };
  }
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
  if (row) return { found: true, value: JSON.parse(row.value) as T };
  return { found: false };
}

async function writeStored<T>(db: SQLite.SQLiteDatabase, key: string, value: T): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM records WHERE collection = ?', key);
    await db.runAsync('DELETE FROM kv WHERE key IN (?, ?)', key, ARRAY_MARK + key);
    if (isRecordList(value)) {
      await db.runAsync('INSERT INTO kv (key, value) VALUES (?, ?)', ARRAY_MARK + key, 'array');
      for (let i = 0; i < value.length; i++) {
        await db.runAsync('INSERT INTO records (collection, id, position, json) VALUES (?, ?, ?, ?)', key, value[i].id, i, JSON.stringify(value[i]));
      }
    } else {
      await db.runAsync('INSERT INTO kv (key, value) VALUES (?, ?)', key, JSON.stringify(value));
    }
  });
}

export async function load<T>(key: string, seed: () => T): Promise<T> {
  return serial(async (db) => {
    try {
      const stored = await readStored<T>(db, key);
      if (stored.found) return stored.value as T;
    } catch {
      // dado corrompido: recria a partir do seed
    }
    const initial = seed();
    await writeStored(db, key, initial);
    return initial;
  });
}

export async function save<T>(key: string, value: T): Promise<void> {
  return serial((db) => writeStored(db, key, value));
}

export async function remove(key: string): Promise<void> {
  return serial(async (db) => {
    await db.runAsync('DELETE FROM records WHERE collection = ?', key);
    await db.runAsync('DELETE FROM kv WHERE key IN (?, ?)', key, ARRAY_MARK + key);
  });
}

/** Simula latência de rede para exercitar estados de carregamento. Remover ao integrar API real. */
export const delay = (ms = 350) => new Promise<void>((r) => setTimeout(r, ms));
