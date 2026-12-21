import { readFile } from 'node:fs/promises';
import { scrypt as scryptCallback, createDecipheriv } from 'node:crypto';
import { promisify } from 'node:util';
import { TronWeb } from 'tronweb';

const scrypt = promisify(scryptCallback);

function hidden(question) {
  return new Promise((resolve, reject) => {
    process.stdout.write(question);
    let value = '';
    const onData = chunk => {
      for (const c of chunk.toString('utf8')) {
        if (c === '\r' || c === '\n') {
          process.stdin.off('data', onData);
          process.stdin.setRawMode(false);
          process.stdout.write('\n');
          resolve(value);
        } else if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else if (c >= ' ') value += c;
      }
    };
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', onData);
  });
}

try {
  const file = JSON.parse(await readFile('secure-wallet/payout-keystore.json', 'utf8'));
  const password = await hidden('رمز keystore را وارد کن: ');
  const key = await scrypt(password, Buffer.from(file.salt, 'hex'), 32);
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(file.iv, 'hex'));
  decipher.setAuthTag(Buffer.from(file.tag, 'hex'));
  const privateKey = Buffer.concat([
    decipher.update(Buffer.from(file.ciphertext, 'hex')),
    decipher.final()
  ]).toString('utf8');

  const tron = new TronWeb({ fullHost: 'https://api.trongrid.io' });
  const address = tron.address.fromPrivateKey(privateKey);
  if (address !== file.address || address !== 'TPn31DGE5mzM3bGt8JKTJBsciXGnU6ZrSz') {
    throw new Error('آدرس کلید مطابقت ندارد');
  }
  console.log('موفق: فایل رمزگذاری‌شده باز شد.');
  console.log('موفق: آدرس امضاکننده تأیید شد.');
  console.log('هیچ تراکنشی ارسال نشده است.');
} catch (e) {
  console.error('خطا:', e.message);
  process.exitCode = 1;
}
