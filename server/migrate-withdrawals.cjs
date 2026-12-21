'use strict';

const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync('server/database/exchange.sqlite');
const file = 'server/exchange-data.json';

try {
  if (!fs.existsSync(file)) {
    throw new Error('فایل اطلاعات برداشت‌ها پیدا نشد.');
  }

  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data.withdrawals)) {
    throw new Error('ساختار درخواست‌های برداشت معتبر نیست.');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS withdrawals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount REAL NOT NULL,
      address TEXT NOT NULL,
      network TEXT NOT NULL,
      status TEXT NOT NULL,
      txid TEXT,
      payload_json TEXT NOT NULL,
      created_at TEXT,
      updated_at TEXT
    );

    CREATE UNIQUE INDEX IF NOT EXISTS
      idx_withdrawals_txid_unique
      ON withdrawals(txid)
      WHERE txid IS NOT NULL AND txid != '';
  `);

  const insert = db.prepare(`
    INSERT INTO withdrawals
    (id,user_id,amount,address,network,status,txid,
     payload_json,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `);

  const find = db.prepare(
    'SELECT payload_json FROM withdrawals WHERE id=?'
  );

  db.exec('BEGIN IMMEDIATE');

  let added = 0;
  let existing = 0;

  try {
    for (const w of data.withdrawals) {
      if (!w || !w.id || !w.userId ||
          !Number.isFinite(Number(w.amount)) ||
          Number(w.amount) <= 0 ||
          !w.address || !w.network || !w.status) {
        throw new Error('یک درخواست برداشت اطلاعات ناقص دارد.');
      }

      const payload = JSON.stringify(w);
      const old = find.get(String(w.id));

      if (old) {
        if (old.payload_json !== payload) {
          throw new Error('تعارض اطلاعات برداشت: ' + w.id);
        }
        existing++;
        continue;
      }

      insert.run(
        String(w.id),
        String(w.userId),
        Number(w.amount),
        String(w.address),
        String(w.network),
        String(w.status),
        w.txid || null,
        payload,
        w.createdAt || null,
        w.updatedAt || w.reviewedAt || null
      );

      added++;
    }

    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  const total = db.prepare(
    'SELECT COUNT(*) AS n FROM withdrawals'
  ).get().n;

  console.log('انتقال موفق بود.');
  console.log('درخواست‌های تازه منتقل‌شده:', added);
  console.log('درخواست‌های قبلی موجود:', existing);
  console.log('مجموع رکوردهای SQLite:', total);
  console.log('فایل JSON اصلی دست‌نخورده باقی ماند.');
  console.log('هیچ پرداختی انجام نشد.');

} catch (e) {
  console.error('خطا:', e.message);
  process.exitCode = 1;
} finally {
  db.close();
}
