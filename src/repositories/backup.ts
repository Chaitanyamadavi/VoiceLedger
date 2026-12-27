import type { Database } from '../database/migrations.ts';
import { defaultLayout } from '../ledger/dashboard.ts';
import { validDay } from '../utils/dates.ts';
import { LedgerError } from '../utils/money.ts';
import { paymentRequest } from '../utils/tools.ts';

const tables = [
  'people',
  'preferences',
  'entries',
  'postings',
  'reversals',
  'category_rules',
  'edits',
  'bills',
  'participants',
  'receipts',
  'expense_deletions',
];
const invalid = () =>
  new LedgerError('Invalid or damaged VoiceLedger backup. Your ledger is unchanged.');
// Detect accidental truncation or corruption. This is not an authentication mechanism.
function checksum(json: string) {
  let value = 2166136261;
  for (let i = 0; i < json.length; i++) value = Math.imul(value ^ json.charCodeAt(i), 16777619);
  return value >>> 0;
}

export async function exportData(db: Database) {
  const data: Record<string, unknown[]> = {};
  for (const table of tables) data[table] = await db.getAllAsync('SELECT * FROM ' + table);
  return JSON.stringify({ format: 'VoiceLedger/4', checksum: checksum(JSON.stringify(data)), data });
}

// Only called inside createLedger's serialized transaction. Table and column names
// come exclusively from the installed schema, never from the selected file.
export async function importData(db: Database, json: string, revision: number) {
  try {
    const { format, data, checksum: expected } = JSON.parse(json);
    if (
      !['VoiceLedger/3', 'VoiceLedger/4'].includes(format) ||
      checksum(JSON.stringify(data)) !== expected ||
      data.preferences.length !== 1
    )
      throw invalid();
    if (format === 'VoiceLedger/3') data.expense_deletions = [];
    const pref = data.preferences[0];
    if (pref.dashboard !== null) {
      const layout = JSON.parse(pref.dashboard);
      const keys = defaultLayout().order;
      if (
        !Array.isArray(layout.order) ||
        !Array.isArray(layout.hidden) ||
        layout.order.length !== keys.length ||
        keys.some((k) => !layout.order.includes(k)) ||
        layout.hidden.some((k: string) => k === 'personal' || !layout.order.includes(k))
      )
        throw invalid();
    }
    if (pref.upi !== null || pref.payee !== null) paymentRequest(pref.upi, pref.payee, '1');
    pref.epoch = revision + 1;
    for (const table of [...tables].reverse()) await db.execAsync('DELETE FROM ' + table);
    for (const table of tables) {
      const columns = await db.getAllAsync<{ name: string; type: string; notnull: number }>(
        'PRAGMA table_info(' + table + ')',
      );
      const query = 'INSERT INTO ' + table + ' VALUES (' + columns.map(() => '?').join(',') + ')';
      if (!Array.isArray(data[table])) throw invalid();
      for (const row of data[table]) {
        const values = columns.map((c) => {
          const v = row[c.name];
          if (v === null && !c.notnull && table === 'preferences') return null;
          if (c.type === 'INTEGER' ? !Number.isSafeInteger(v) : typeof v !== 'string') throw invalid();
          return v;
        });
        if (table === 'entries' && (!validDay(row.day) || row.id <= 0)) throw invalid();
        await db.runAsync(query, ...values);
      }
    }
    const bad =
      await db.getFirstAsync(`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM people WHERE id=1 AND name_key='you')
 OR EXISTS(SELECT 1 FROM balances WHERE receivable<0 OR payable<0)
 OR EXISTS(SELECT 1 FROM entries e LEFT JOIN postings a ON a.entry=e.id AND a.leg=0
 LEFT JOIN postings b ON b.entry=e.id AND b.leg=1 WHERE a.entry IS NULL
 OR (e.kind!='set' AND abs(a.delta)!=e.amount)
 OR (e.kind IN ('transfer','assign','lend','borrow','collect','repay')) != (b.entry IS NOT NULL)
 OR abs(b.delta)!=e.amount
 OR (e.kind IN ('income','receivable','payable','lend','borrow') AND a.delta<0)
 OR (e.kind IN ('expense','transfer','assign','repay','collect') AND a.delta>0)
 OR (e.kind IN ('transfer','assign') AND b.delta!=-a.delta))
 OR EXISTS(SELECT 1 FROM bills b JOIN entries e ON b.entry=e.id JOIN postings p ON p.entry=e.id AND p.leg=0
 WHERE e.kind!='expense' OR p.person!=1 OR b.share+COALESCE((SELECT SUM(amount) FROM participants WHERE bill=b.entry),0)!=e.amount)
 OR EXISTS(SELECT 1 FROM receipts r JOIN entries e ON e.id=r.entry JOIN postings p ON p.entry=e.id AND p.leg=0
 WHERE e.kind!='income' OR p.person!=1)
 OR EXISTS(SELECT 1 FROM expense_deletions d JOIN entries e ON e.id=d.root
 LEFT JOIN receipts r ON r.entry=d.entry LEFT JOIN participants m ON m.id=r.participant
 WHERE e.kind!='expense' OR (d.root!=d.entry AND m.bill IS NOT d.root)
 OR (d.restored=0 AND (NOT EXISTS(SELECT 1 FROM reversals WHERE entry=d.entry AND created=d.created)
 OR NOT EXISTS(SELECT 1 FROM expense_deletions g WHERE g.entry=d.root AND g.restored=0))))
 OR EXISTS(SELECT 1 FROM receipts r JOIN participants m ON m.id=r.participant
 JOIN reversals x ON x.entry=m.bill WHERE NOT EXISTS(SELECT 1 FROM reversals WHERE entry=r.entry))`);
    if (bad || (await db.getFirstAsync('PRAGMA foreign_key_check'))) throw invalid();
  } catch {
    throw invalid();
  }
}
