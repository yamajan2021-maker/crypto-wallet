import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { HDKey } from '@scure/bip32';
import { entropyToMnemonic, mnemonicToSeedSync } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { deriveTronAddress } from '../server/hd-wallet/index.js';

const envPath = '.env';
const env = fs.readFileSync(envPath, 'utf8');
const lines = env.split(/\r?\n/);
const matches = lines.filter(x => x.startsWith('VELTRIX_TRON_XPUB='));

if (matches.length > 1) throw new Error('XPUB تکراری است؛ توقف شد.');

const entropy = randomBytes(32);
const mnemonic = entropyToMnemonic(entropy, wordlist);
const seed = mnemonicToSeedSync(mnemonic);
const root = HDKey.fromMasterSeed(seed);
const account = root.derive("m/44'/195'/0'/0");
const xpub = account.publicExtendedKey;
const address = deriveTronAddress(xpub, 0);

const updated = matches.length === 1
  ? lines.map(x => x.startsWith('VELTRIX_TRON_XPUB=') ? 'VELTRIX_TRON_XPUB=' + xpub : x).join('\n')
  : env + (env.endsWith('\n') ? '' : '\n') + 'VELTRIX_TRON_XPUB=' + xpub + '\n';

const temp = '.env.rotate.tmp';
fs.writeFileSync(temp, updated, { mode: 0o600 });
fs.renameSync(temp, envPath);
fs.chmodSync(envPath, 0o600);

console.log('\n===== کیف پول جدید VELTRIX =====');
console.log('\nعبارت بازیابی جدید، ۲۴ کلمه:\n');
console.log(mnemonic);
console.log('\nآدرس عمومی آزمایشی TRON:\n' + address);
console.log('\nXPUB جدید در فایل .env ذخیره شد.');
console.log('عبارت ۲۴ کلمه‌ای را روی کاغذ بنویس و امن نگه دار.');

entropy.fill(0);
seed.fill(0);
account.privateKey?.fill(0);
