import { randomBytes } from 'node:crypto';
import { HDKey } from '@scure/bip32';
import { entropyToMnemonic, mnemonicToSeedSync } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';

const entropy = randomBytes(32);
const mnemonic = entropyToMnemonic(entropy, wordlist);
const seed = mnemonicToSeedSync(mnemonic);

const root = HDKey.fromMasterSeed(seed);
const tron = root.derive("m/44'/195'/0'/0");

if (!tron.privateKey || !tron.publicKey) {
  throw new Error('Wallet generation failed');
}

console.log('\n===== VELTRIX MAIN WALLET =====');
console.log('\nRECOVERY PHRASE (24 WORDS):\n');
console.log(mnemonic);
console.log('\nTRON ACCOUNT XPUB:\n');
console.log(tron.publicExtendedKey);
console.log('\nDERIVATION PATH: m/44\'/195\'/0\'/0');
console.log('\nIMPORTANT: Write the 24 words on paper.');
console.log('Never send the recovery phrase to anyone.');
console.log('Never upload it to GitHub or the server.');
console.log('Keep this screen private.');
