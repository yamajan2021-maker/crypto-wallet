import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash,randomBytes,randomInt,scrypt as scryptCb,createCipheriv,createDecipheriv} from 'node:crypto';
import {promisify} from 'node:util';
import {execFileSync} from 'node:child_process';
import {HDKey} from '@scure/bip32';
import {entropyToMnemonic,mnemonicToSeedSync,validateMnemonic} from '@scure/bip39';
import {wordlist} from '@scure/bip39/wordlists/english.js';
import {deriveTronAddress} from '../server/hd-wallet/index.js';
const path='secure-wallet/hd-v2-keystore.json';
const old='8019f5a263eb185bbce11da4893cd376d128bce11c631f52bb9bc1d957bd19ac';
// Never print exceptions carrying raw input, assertion operands or recovery words.
const safeErrors=new Set(['PASSWORD_MISMATCH','PASSWORD_TOO_SHORT','PAPER_WORD_MISMATCH','Cancelled']);
process.on('uncaughtException',e=>{console.error('STOP: '+(safeErrors.has(e?.message)?e.message:'HD_SETUP_FAILED'));process.exit(1)});
process.on('unhandledRejection',e=>{console.error('STOP: '+(safeErrors.has(e?.message)?e.message:'HD_SETUP_FAILED'));process.exit(1)});
const scrypt=promisify(scryptCb);
const digest=s=>createHash('sha256').update(s).digest('hex');
assert.ok(process.stdin.isTTY&&process.stdout.isTTY&&process.stdin.setRawMode,'Run directly in interactive Termux, never pipe or record');
function hidden(prompt){
 // Standard Termux/Bash canonical line input; no value in command arguments or shell history.
 return execFileSync('bash',['-c','set -e; IFS= read -r -s -p "$1" secret </dev/tty; printf "\\n" >/dev/tty; printf "%s" "$secret"','hidden',prompt],{encoding:'utf8',stdio:['ignore','pipe','inherit']});
}
function getPublic(phrase){
 const seed=mnemonicToSeedSync(phrase);
 try{const root=HDKey.fromMasterSeed(seed);const branch=root.derive("m/44'/195'/0'/0");const xpub=branch.publicExtendedKey;const fingerprint=digest(xpub);assert.notEqual(fingerprint,old);deriveTronAddress(xpub,1);return {xpub,fingerprint}}
 finally{seed.fill(0)}
}
async function unlock(file,password){
 const key=await scrypt(password,Buffer.from(file.salt,'hex'),32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 try{const d=createDecipheriv('aes-256-gcm',key,Buffer.from(file.iv,'hex'));d.setAuthTag(Buffer.from(file.tag,'hex'));return Buffer.concat([d.update(Buffer.from(file.ciphertext,'hex')),d.final()])}finally{key.fill(0)}
}
async function showAndCheck(phrase){
 const words=phrase.split(' ');
 process.stdout.write('\x1b[2J\x1b[H');
 console.log('این ۲۴ کلمه را به ترتیب روی کاغذ بنویس. از این صفحه عکس نگیر و آن را نفرست.');
 for(let i=0;i<24;i++)console.log(String(i+1).padStart(2,'0')+'. '+words[i]);
 // An accidental Enter cannot dismiss the backup screen.
 while((await hidden('وقتی همه ۲۴ کلمه را نوشتی، فقط SAVED و Enter بزن: '))!=='SAVED'){
  console.log('برای ادامه باید ابتدا کلمات را روی کاغذ بنویسی و سپس SAVED وارد کنی.');
 }
 process.stdout.write('\x1b[2J\x1b[3J\x1b[H');
 const pos=new Set();while(pos.size<3)pos.add(randomInt(24));
 for(const i of pos){if((await hidden('از روی کاغذ فقط کلمه شماره '+(i+1)+' (مخفی): ')).trim().toLowerCase()!==words[i])throw Error('PAPER_WORD_MISMATCH')}
}
if(fs.existsSync(path)){
 assert.equal(fs.statSync(path).mode&0o077,0);
 const file=JSON.parse(fs.readFileSync(path,'utf8'));
 assert.equal(file.version,2);
 const password=await hidden('رمز بکاپ HD قبلی را وارد کن (مخفی): ');
 const clear=await unlock(file,password);
 try{const phrase=clear.toString('utf8');const p=getPublic(phrase);assert.equal(p.xpub,file.xpub);assert.equal(p.fingerprint,file.fingerprint);
 await showAndCheck(phrase);
 }finally{clear.fill(0)}
 console.log('PASS: existing new HD encrypted and paper backups verified; no new seed generated');
}else{
 let password='';
 // Retry locally instead of ending the entire script after a typo.
 for(let attempt=1;attempt<=3;attempt++){
  const first=await hidden('۱. رمز تازه بکاپ HD (حداقل ۱۲ حرف، مخفی): ');
  if(first.length<12||first==='PUBLISH HD V2'){console.log('رمز کوتاه یا نامعتبر است؛ دوباره تلاش کن.');continue}
  if((await hidden('۲. دقیقاً همان رمز را تکرار کن (مخفی): '))!==first){console.log('دو رمز یکسان نبودند؛ دوباره از مرحله ۱ وارد کن.');continue}
  password=first;break;
 }
 if(!password)throw Error('PASSWORD_MISMATCH');
 const entropy=randomBytes(32);
 const phrase=entropyToMnemonic(entropy,wordlist);entropy.fill(0);
 assert.ok(validateMnemonic(phrase,wordlist));
 const pub=getPublic(phrase);
 const salt=randomBytes(16),iv=randomBytes(12);
 const key=await scrypt(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 const cipher=createCipheriv('aes-256-gcm',key,iv);
 const enc=Buffer.concat([cipher.update(phrase,'utf8'),cipher.final()]);key.fill(0);
 const file={version:2,path:"m/44'/195'/0'/0",cipher:'aes-256-gcm',kdf:'scrypt',N:32768,r:8,p:1,...pub,salt:salt.toString('hex'),iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),ciphertext:enc.toString('hex')};
 const check=await unlock(file,password);
 try{assert.equal(getPublic(check.toString('utf8')).fingerprint,pub.fingerprint)}finally{check.fill(0)}
 const fd=fs.openSync(path,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(file,null,2));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
 await showAndCheck(phrase);
 console.log('PASS: new HD encrypted backup and paper backup verified');
}
