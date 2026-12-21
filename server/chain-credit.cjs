'use strict';

const CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';

function setup(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS blockchain_ledger (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      tx_hash TEXT NOT NULL,
      amount_raw TEXT NOT NULL,
      amount REAL NOT NULL,
      asset TEXT NOT NULL DEFAULT 'USDT',
      created_at INTEGER NOT NULL
    );
  `);
}

function creditConfirmedTransfer(db, transfer, receipt) {
  const {
    txHash, eventIndex, from, to, amountRaw,
    decimals, blockNumber, blockHash, contract
  } = transfer;

  if (!receipt || receipt.result === 'FAILED' ||
      receipt.receipt?.result !== 'SUCCESS') {
    throw new Error('رسید موفق و تأییدشده شبکه موجود نیست.');
  }

  if (!txHash || !/^[0-9a-f]{64}$/i.test(txHash) ||
      !Number.isInteger(eventIndex) || eventIndex < 0 ||
      !/^\d+$/.test(String(amountRaw)) ||
      BigInt(amountRaw) <= 0n ||
      decimals !== 6 ||
      Number(blockNumber) <= 0 ||
      !blockHash ||
      String(contract).toLowerCase() !== CONTRACT.toLowerCase()) {
    throw new Error('اطلاعات انتقال معتبر نیست.');
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const address = db.prepare(`
      SELECT user_id FROM receive_addresses
      WHERE address = ? AND asset = 'USDT' AND network = 'TRC20'
    `).get(to);

    if (!address) throw new Error('آدرس دریافت متعلق به کاربر نیست.');

    const userRow = db.prepare(
      'SELECT user_data FROM users WHERE id = ?'
    ).get(address.user_id);

    if (!userRow) throw new Error('کاربر پیدا نشد.');

    const amount = Number(BigInt(amountRaw)) / 1e6;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('مبلغ انتقال نامعتبر است.');
    }

    const eventId = `TRC20:${txHash}:${eventIndex}`;
    const inserted = db.prepare(`
      INSERT OR IGNORE INTO blockchain_deposits
      (id,user_id,asset,network,tx_hash,event_index,token_contract,
       from_address,to_address,amount_raw,decimals,block_number,
       block_hash,status,detected_at,confirmed_at,credited_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'credited',?,?,?)
    `).run(
      eventId, address.user_id, 'USDT', 'TRC20',
      txHash, eventIndex, CONTRACT, from, to,
      String(amountRaw), 6, Number(blockNumber), blockHash,
      Date.now(), Date.now(), Date.now()
    );

    if (Number(inserted.changes) !== 1) {
      db.exec('ROLLBACK');
      return { credited: false, duplicate: true };
    }

    const user = JSON.parse(userRow.user_data);
    if (!user.wallets) user.wallets = {};
    if (!user.wallets.USDT) user.wallets.USDT = {available:0,locked:0};

    user.wallets.USDT.available = Number(
      (Number(user.wallets.USDT.available || 0) + amount).toFixed(6)
    );
    user.wallets.USDT.locked = Number(user.wallets.USDT.locked || 0);
    user.balance = user.wallets.USDT.available;

    db.prepare('UPDATE users SET user_data=? WHERE id=?')
      .run(JSON.stringify(user), address.user_id);

    db.prepare(`
      INSERT INTO wallets(user_id,asset,available,locked)
      VALUES(?,'USDT',?,?)
      ON CONFLICT(user_id,asset) DO UPDATE SET
      available=excluded.available, locked=excluded.locked
    `).run(
      address.user_id,
      user.wallets.USDT.available,
      user.wallets.USDT.locked
    );

    db.prepare(`
      INSERT INTO blockchain_ledger
      (id,event_id,user_id,tx_hash,amount_raw,amount,created_at)
      VALUES(?,?,?,?,?,?,?)
    `).run(
      `bl_${eventId}`, eventId, address.user_id,
      txHash, String(amountRaw), amount, Date.now()
    );

    db.exec('COMMIT');
    return { credited: true, amount, userId: address.user_id };
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw error;
  }
}

module.exports = { setup, creditConfirmedTransfer };
