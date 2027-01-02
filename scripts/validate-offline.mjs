// Local regression checks only: no npm install, deploy, RPC, or live DB.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {readdirSync} from 'node:fs';
const root=fileURLToPath(new URL('../',import.meta.url));
function check(...args){
 const r=spawnSync(process.execPath,args,{cwd:root,stdio:'inherit'});
 if(r.error||r.status!==0)throw Error('VALIDATION FAILED: '+args.join(' '));
}
function walk(dir){
 for(const e of readdirSync(resolve(root,dir),{withFileTypes:true})){
  const path=dir+'/'+e.name;
  if(e.isDirectory())walk(path);
  else if(/\.(mjs|cjs|js)$/.test(e.name))check('--check',path);
 }
}
for(const d of ['cloudflare','server','scripts','secure-wallet','tests','src'])walk(d);
for(const name of ['reward-budget','final-site-readiness','hd-v2','payout-outbox','payout-proof','pilot-stability','scanner-offline-check'])check('tests/'+name+'.mjs');
console.log('OFFLINE VALIDATION PASS — no deploy, no real funds. Vite build and full integration require installed dependencies.');
