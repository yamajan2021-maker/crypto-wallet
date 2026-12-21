import fs from 'node:fs';
import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { createInterface } from 'node:readline/promises';

const envPath = '.env';
const env = fs.readFileSync(envPath, 'utf8');

if (env.split(/\r?\n/).some(x => x.startsWith('VELTRIX_TRON_XPUB='))) {
  console.error('تنظیم XPUB از قبل وجود دارد؛ تغییری انجام نشد.');
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stderr });
const mnemonic = (await rl.question('عبارت ۲۴ کلمه‌ای را وارد کن: ')).trim();
rl.close();

if (!validateMnemonic(mnemonic, wordlist) || mnemonic.split(/\s+/).length !== 24) {
  console.error('عبارت معتبر نیست؛ چیزی ذخیره نشد.');
  process.exit(1);
}

const seed = mnemonicToSeedSync(mnemonic);
const account = HDKey.fromMasterSeed(seed).derive("m/44'/195'/0'/0");
const xpub = account.publicExtendedKey;

if (!xpub || account.privateKey === null) {
  console.error('استخراج ناموفق بود.');
  process.exit(1);
}

fs.appendFileSync(envPath, (env.endsWith('\n') ? '' : '\n') + 'VELTRIX_TRON_XPUB=' + xpub + '\n', { mode: 0o600 });
fs.chmodSync(envPath, 0o600);
seed.fill(0);
console.log('XPUB با موفقیت در .env ذخیره شد.');
