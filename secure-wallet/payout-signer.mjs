import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { scrypt as scryptCallback, createDecipheriv } from 'node:crypto';
import { promisify } from 'node:util';
import { TronWeb } from 'tronweb';
import readline from 'node:readline/promises';

const scrypt = promisify(scryptCallback);
const DB_FILE = 'server/database/exchange.sqlite';
const KEY_FILE = 'secure-wallet/payout-keystore.json';
const PAYOUT = 'TPn31DGE5mzM3bGt8JKTJBsciXGnU6ZrSz';
const CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const ID = process.argv[3];
const MODE = process.argv[2];

function hidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY || !process.stdin.setRawMode) {
      reject(new Error('برای ورود امن رمز، ترمینال تعاملی لازم است.'));
      return;
    }
    process.stdout.write(question);
    let value = '';
    const onData = chunk => {
      for (const c of chunk.toString('utf8')) {
        if (c === '\r' || c === '\n') {
          process.stdin.off('data', onData);
          process.stdin.setRawMode(false);
          process.stdout.write('\n');
          resolve(value);
        } else if (c === '\u007f' || c === '\b') {
          value = value.slice(0, -1);
        } else if (c >= ' ') value += c;
      }
    };
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', onData);
  });
}

function updateWithdrawal(db, w, status, extra = {}) {
  const updated = {
    ...w, ...extra, status, updatedAt: new Date().toISOString()
  };
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = db.prepare(`
      UPDATE withdrawals
      SET status=?, txid=?, payload_json=?, updated_at=?
      WHERE id=?
    `).run(
      updated.status, updated.txid || null,
      JSON.stringify(updated), updated.updatedAt, updated.id
    );
    if (result.changes !== 1)
      throw new Error('درخواست برای به‌روزرسانی پیدا نشد.');
    db.exec('COMMIT');
    return updated;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

async function main() {
  if (!['--check', '--send', '--verify'].includes(MODE) || !ID) {
    console.log('استفاده:');
    console.log('node secure-wallet/payout-signer.mjs --check REQUEST_ID');
    console.log('node secure-wallet/payout-signer.mjs --send REQUEST_ID');
    console.log('node secure-wallet/payout-signer.mjs --verify REQUEST_ID');
    process.exitCode = 1;
    return;
  }

  const db = new DatabaseSync(DB_FILE);
  let privateKey = '';

  try {
    const row = db.prepare(
      'SELECT payload_json FROM withdrawals WHERE id=?'
    ).get(ID);

    if (!row) throw new Error('درخواست برداشت پیدا نشد.');

    const w = JSON.parse(row.payload_json);

    // بررسی فقط‌خواندنی رسید قطعی شبکه؛ بدون کلید خصوصی و بدون ارسال.
    if (MODE === '--verify') {
      if (!['broadcast', 'unknown'].includes(w.status) || !w.txid)
        throw new Error('درخواست باید TXID داشته و در وضعیت broadcast یا unknown باشد.');

      if (!/^[0-9a-fA-F]{64}$/.test(w.txid))
        throw new Error('فرمت TXID معتبر نیست.');

      const tron = new TronWeb({ fullHost: 'https://api.trongrid.io' });
      console.log('در حال بررسی رسید قطعی شبکه برای:', w.txid);

      let info;
      try {
        info = await tron.trx.getTransactionInfo(w.txid);
      } catch (e) {
        console.log('رسید قطعی هنوز قابل دریافت نیست؛ وضعیت تغییر نکرد.');
        console.log('جزئیات:', e.message);
        return;
      }

      if (!info || !Object.keys(info).length) {
        console.log('رسید هنوز موجود نیست؛ وضعیت همچنان:', w.status);
        return;
      }

      if (String(info.id || '').toLowerCase() !== w.txid.toLowerCase())
        throw new Error('شناسه رسید با TXID درخواست مطابقت ندارد.');

      if (info.receipt?.result !== 'SUCCESS') {
        console.log('رسید موفق نیست یا نتیجه آن نامشخص است.');
        console.log('نتیجه شبکه:', info.receipt?.result || info.result || 'نامشخص');
        console.log('وضعیت دیتابیس تغییر نکرد؛ پرداخت مجدد ممنوع.');
        return;
      }

      const cleanHex = value =>
        String(value || '').replace(/^0x/i, '').toLowerCase();

      const addressHex = value => {
        const raw = cleanHex(value);
        if (/^41[0-9a-f]{40}$/.test(raw)) return raw;
        if (tron.isAddress(String(value || '')))
          return cleanHex(tron.address.toHex(String(value)));
        return '';
      };

      const contractHex = addressHex(CONTRACT);
      const payoutHex = addressHex(PAYOUT);
      const destinationHex = addressHex(w.address);
      const required = BigInt(Math.round(Number(w.amount) * 1e6));
      const transferTopic =
        'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

      const matched = (info.log || []).some(log => {
        const topics = (log.topics || []).map(cleanHex);
        if (addressHex(log.address) !== contractHex) return false;
        if (topics.length < 3 || topics[0] !== transferTopic) return false;

        const from = topics[1].slice(-40);
        const to = topics[2].slice(-40);
        const expectedFrom = payoutHex.slice(-40);
        const expectedTo = destinationHex.slice(-40);
        const data = cleanHex(log.data);

        if (!/^[0-9a-f]+$/.test(data)) return false;

        try {
          return from === expectedFrom &&
            to === expectedTo &&
            BigInt('0x' + data) === required;
        } catch {
          return false;
        }
      });

      if (!matched) {
        console.log('رسید موفق است، اما رویداد انتقال با مقصد/مبلغ/کیف پول این درخواست تطبیق ندارد.');
        console.log('وضعیت دیتابیس تغییر نکرد؛ بررسی دستی لازم است.');
        return;
      }

      const latest = db.prepare(
        'SELECT payload_json FROM withdrawals WHERE id=?'
      ).get(ID);
      if (!latest) throw new Error('درخواست برداشت پیدا نشد.');

      const current = JSON.parse(latest.payload_json);
      if (current.txid !== w.txid ||
          !['broadcast', 'unknown'].includes(current.status))
        throw new Error('درخواست هنگام بررسی تغییر کرده؛ وضعیت دست‌نخورده ماند.');

      updateWithdrawal(db, current, 'completed', {
        completedAt: new Date().toISOString(),
        payoutVerified: true
      });

      console.log('تأیید قطعی شبکه موفق بود.');
      console.log('مبلغ:', w.amount, 'USDT');
      console.log('مقصد:', w.address);
      console.log('TXID:', w.txid);
      console.log('وضعیت نهایی: completed');
      return;
    }

    if (w.status !== 'approved')
      throw new Error(`وضعیت درخواست approved نیست: ${w.status}`);

    if (w.txid)
      throw new Error('این درخواست قبلاً TXID دارد؛ ارسال مجدد ممنوع است.');

    if (w.network !== 'TRC20')
      throw new Error('شبکه درخواست TRC20 نیست.');

    const tron = new TronWeb({ fullHost: 'https://api.trongrid.io' });

    if (!tron.isAddress(PAYOUT) || !tron.isAddress(w.address))
      throw new Error('آدرس پرداخت یا مقصد معتبر نیست.');

    if (w.amount <= 0 || !Number.isFinite(Number(w.amount)))
      throw new Error('مبلغ درخواست نامعتبر است.');

    if (Number(w.amount) * 1e6 % 1 !== 0)
      throw new Error('مبلغ بیشتر از ۶ رقم اعشار دارد.');

    const contract = await tron.contract().at(CONTRACT);
    const rawBalance = await contract.balanceOf(PAYOUT).call({ from: PAYOUT });
    const usdtBalance = BigInt(String(rawBalance));
    const required = BigInt(Math.round(Number(w.amount) * 1e6));

    const trxSun = await tron.trx.getBalance(PAYOUT);

    console.log('\n=== بررسی درخواست برداشت ===');
    console.log('شناسه:', w.id);
    console.log('مبلغ:', w.amount, 'USDT');
    console.log('مقصد:', w.address);
    console.log('کیف پول پرداخت:', PAYOUT);
    console.log('موجودی USDT:', (Number(usdtBalance) / 1e6).toFixed(6));
    console.log('موجودی TRX:', (trxSun / 1e6).toFixed(6));

    if (MODE === '--check') {
      console.log('\nحالت بررسی: هیچ تراکنشی ارسال یا دیتابیسی تغییر نکرد.');
      if (usdtBalance < required) console.log('هشدار: موجودی USDT کافی نیست.');
      if (trxSun <= 0) console.log('هشدار: موجودی TRX صفر است.');
      return;
    }

    if (usdtBalance < required)
      throw new Error('موجودی USDT برای این پرداخت کافی نیست.');

    if (trxSun <= 0)
      throw new Error('موجودی TRX صفر است؛ پرداخت متوقف شد.');

    const file = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
    if (file.network !== 'TRON' || file.address !== PAYOUT ||
        file.cipher !== 'aes-256-gcm' || file.kdf !== 'scrypt') {
      throw new Error('مشخصات keystore با کیف پول پرداخت مطابقت ندارد.');
    }

    const password = await hidden('رمز keystore را وارد کن: ');
    const key = await scrypt(password, Buffer.from(file.salt, 'hex'), 32);
    const decipher = createDecipheriv(
      'aes-256-gcm', key, Buffer.from(file.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(file.tag, 'hex'));
    privateKey = Buffer.concat([
      decipher.update(Buffer.from(file.ciphertext, 'hex')),
      decipher.final()
    ]).toString('utf8');

    if (!/^[0-9a-fA-F]{64}$/.test(privateKey) ||
        tron.address.fromPrivateKey(privateKey) !== PAYOUT) {
      throw new Error('کلید خصوصی با آدرس کیف پول پرداخت مطابقت ندارد.');
    }

    const amountRaw = required.toString();
    const transfer = contract.transfer(w.address, amountRaw);

    console.log('\nبرای انتقال واقعی این اطلاعات را بررسی کن:');
    console.log('مبلغ:', w.amount, 'USDT');
    console.log('مقصد:', w.address);
    console.log('شناسه:', w.id);

    const rl = readline.createInterface({
      input: process.stdin, output: process.stdout
    });
    const confirmation = await rl.question(
      `برای تأیید، دقیقاً بنویس SEND ${w.id}: `
    );
    rl.close();

    if (confirmation !== `SEND ${w.id}`)
      throw new Error('تأیید مطابقت نداشت؛ هیچ انتقالی انجام نشد.');

    // قفل درخواست پیش از ارسال؛ مانع اجرای هم‌زمان یا پرداخت دوباره می‌شود.
    db.exec('BEGIN IMMEDIATE');
    try {
      const latest = db.prepare(
        'SELECT payload_json FROM withdrawals WHERE id=?'
      ).get(ID);
      if (!latest) throw new Error('درخواست حذف شده است.');
      const current = JSON.parse(latest.payload_json);
      if (current.status !== 'approved' || current.txid)
        throw new Error('درخواست تغییر کرده یا قبلاً پرداخت شده است.');

      const sending = { ...current, status: 'sending',
        updatedAt: new Date().toISOString() };
      const locked = db.prepare(`
        UPDATE withdrawals SET status='sending', payload_json=?, updated_at=?
        WHERE id=? AND status='approved' AND (txid IS NULL OR txid='')
      `).run(JSON.stringify(sending), sending.updatedAt, ID);
      if (locked.changes !== 1)
        throw new Error('قفل درخواست برقرار نشد؛ ارسال متوقف شد.');
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    let txid;
    try {
      const result = await transfer.send(
        { feeLimit: 100000000 }, privateKey
      );
      txid = typeof result === 'string' ? result : result?.txid;
      if (!txid) throw new Error('پاسخ ارسال فاقد TXID بود.');
    } catch (e) {
      const latest = db.prepare(
        'SELECT payload_json FROM withdrawals WHERE id=?'
      ).get(ID);
      const current = JSON.parse(latest.payload_json);
      updateWithdrawal(db, current, 'unknown', {
        payoutError: 'نتیجه ارسال نامشخص است؛ قبل از هر اقدام TXID را بررسی کنید.'
      });
      throw new Error('نتیجه ارسال نامشخص است. ارسال مجدد ممنوع؛ ابتدا شبکه بررسی شود.');
    }

    const latest = db.prepare(
      'SELECT payload_json FROM withdrawals WHERE id=?'
    ).get(ID);
    const current = JSON.parse(latest.payload_json);
    updateWithdrawal(db, current, 'broadcast', { txid });

    console.log('\nتراکنش به شبکه ارسال شد.');
    console.log('TXID:', txid);
    console.log('وضعیت: در انتظار تأیید شبکه');
    console.log('تا بررسی نهایی شبکه، دوباره ارسال نکن.');

  } finally {
    privateKey = '';
    db.close();
  }
}

main().catch(e => {
  console.error('خطا:', e.message);
  process.exitCode = 1;
});
