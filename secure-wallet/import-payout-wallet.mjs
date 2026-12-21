import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { TronWeb } from 'tronweb';
import { scrypt as scryptCallback, randomBytes, createCipheriv } from 'node:crypto';
import { promisify } from 'node:util';
import { writeFile, access, chmod } from 'node:fs/promises';
import path from 'node:path';

const scrypt = promisify(scryptCallback);
const EXPECTED = 'TPn31DGE5mzM3bGt8JKTJBsciXGnU6ZrSz';
const OUTPUT = path.resolve('secure-wallet/payout-keystore.json');

function hidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY || !process.stdin.setRawMode) {
      reject(new Error('این برنامه باید مستقیماً در ترمینال Termux اجرا شود.'));
      return;
    }
    process.stdout.write(question);
    let value = '';
    const onData = chunk => {
      for (const c of chunk.toString('utf8')) {
        if (c === '\u0003') {
          process.stdin.off('data', onData);
          process.stdin.setRawMode(false);
          reject(new Error('لغو شد.'));
          return;
        }
        if (c === '\r' || c === '\n') {
          process.stdin.off('data', onData);
          process.stdin.setRawMode(false);
          process.stdout.write('\n');
          resolve(value.trim());
          return;
        }
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else if (c >= ' ') value += c;
      }
    };
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', onData);
  });
}

try {
  try {
    await access(OUTPUT);
    throw new Error('فایل keystore از قبل وجود دارد؛ برای جلوگیری از بازنویسی متوقف شد.');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }

  console.log('عبارت بازیابی فقط در همین Termux وارد می‌شود و نمایش داده نمی‌شود.');
  const mnemonic = (await hidden('عبارت بازیابی کیف پول VELTRIX PAYOUT: ')).normalize('NFKD').toLowerCase().trim().split(/\s+/).join(' ');
  const words = mnemonic.split(' ');
  console.log('تعداد کلمات:', words.length);
  const unknown = words.filter(w => !wordlist.includes(w)).length;
  console.log('تعداد کلمات خارج از فهرست انگلیسی:', unknown);
  if (unknown || !validateMnemonic(mnemonic, wordlist)) throw new Error('عبارت از بررسی BIP39 عبور نکرد؛ هیچ کلیدی ذخیره نشد.');

  const seed = mnemonicToSeedSync(mnemonic);
  const child = HDKey.fromMasterSeed(seed).derive("m/44'/195'/0'/0/0");
  if (!child.privateKey) throw new Error('کلید مشتق نشد.');

  const privateKey = Buffer.from(child.privateKey).toString('hex');
  const tron = new TronWeb({ fullHost: 'https://api.trongrid.io' });
  const address = tron.address.fromPrivateKey(privateKey);

  if (!address || address !== EXPECTED) {
    throw new Error(`آدرس مشتق‌شده با آدرس پرداخت تطبیق ندارد. آدرس حاصل: ${address || 'نامعتبر'}. هیچ کلیدی ذخیره نشد.`);
  }

  console.log('تطبیق آدرس موفق شد:', address);
  const password = await hidden('رمز قوی برای رمزگذاری keystore (حداقل 12 حرف): ');
  if (password.length < 12) throw new Error('رمز باید حداقل 12 حرف باشد.');
  const confirm = await hidden('رمز را دوباره وارد کن: ');
  if (password !== confirm) throw new Error('رمزها یکسان نیستند.');

  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await scrypt(password, salt, 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(privateKey, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const keystore = {
    version: 1,
    network: 'TRON',
    address,
    path: "m/44'/195'/0'/0/0",
    cipher: 'aes-256-gcm',
    kdf: 'scrypt',
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: encrypted.toString('hex')
  };

  await writeFile(OUTPUT, JSON.stringify(keystore, null, 2), { mode: 0o600, flag: 'wx' });
  await chmod(OUTPUT, 0o600);
  console.log('موفق: کلید رمزگذاری‌شده ذخیره شد.');
  console.log('فایل:', OUTPUT);
  console.log('عبارت بازیابی و کلید خصوصی ذخیره یا چاپ نشد.');
} catch (error) {
  console.error('متوقف شد:', error.message);
  process.exitCode = 1;
}
