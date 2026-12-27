import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createDecipheriv,scrypt as scryptCb} from 'node:crypto';
import {promisify} from 'node:util';
import readline from 'node:readline/promises';
import {TronWeb,utils} from 'tronweb';
import {PAYOUT,CONTRACT,addressHex,verifyTransactionShape,verifyConfirmedPayout} from './payout-proof.mjs';
const [mode='--check',id]=process.argv.slice(2);
const allModes=['--check','--sign','--broadcast','--verify','--settle'];
assert.ok(allModes.includes(mode),'Unknown mode');
const token=process.env.CLOUDFLARE_API_TOKEN;
assert.ok(token,'D1 token missing');
const account=process.env.CLOUDFLARE_ACCOUNT_ID||'ef97b576b97b01abb514ef3ebd51dc54';
const api='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/b8b96f76-adfc-43ee-b00c-6e16230c30e6/query';
const tron=new TronWeb({fullHost:'https://api.trongrid.io',...(process.env.TRON_PRO_API_KEY?{headers:{'TRON-PRO-API-KEY':process.env.TRON_PRO_API_KEY}}:{})});
const feeLimit=100000000; // maximum 100 TRX fee limit, operator must review
async function q(sql,params=[]){
 const r=await fetch(api,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({sql,params}),signal:AbortSignal.timeout(25000)});
 const j=await r.json();assert.ok(r.ok&&j.success&&j.result?.[0]?.success,'D1 query failed or outcome unknown');
 return j.result[0];
}
async function solid(method,body={}){
 const r=await fetch('https://api.trongrid.io/walletsolidity/'+method,{method:'POST',headers:{'Content-Type':'application/json',...(process.env.TRON_PRO_API_KEY?{'TRON-PRO-API-KEY':process.env.TRON_PRO_API_KEY}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
 assert.ok(r.ok,'Confirmed TRON query failed');return r.json();
}
async function guards(){
 const t=await q("SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('veltrix_payout_immutable','veltrix_payout_transition','veltrix_payout_no_delete','veltrix_payout_confirm_guard','veltrix_payout_confirm_withdrawal')");
 assert.equal(t.results.length,5,'Settlement migration not installed; stop');
}
async function job(){
 assert.match(id||'',/^wd_[a-f0-9]{16,64}$/,'Explicit withdrawal ID required');
 const r=await q("SELECT j.*,w.user_id,w.data_json FROM blockchain_payout_jobs j JOIN withdrawals w ON w.id=j.withdrawal_id WHERE j.withdrawal_id=?",[id]);
 assert.equal(r.results.length,1,'No matching D1 payout job');
 const j=r.results[0],w=JSON.parse(j.data_json);
 assert.equal(w.id,id);assert.equal(w.userId,j.user_id);
 assert.equal(w.address,j.recipient);assert.equal(w.amountUnits,j.amount_units);
 assert.equal(w.network,'TRC20');assert.ok(w.status==='approved'||(mode==='--verify'&&w.status==='completed'&&j.status==='confirmed'));
 addressHex(j.recipient);
 assert.ok(Number.isSafeInteger(j.amount_units)&&j.amount_units>0);
 const held=await q("SELECT COUNT(*) n FROM ledger WHERE event_id=? AND user_id=? AND json_extract(data_json,'$.type')='withdrawal_hold' AND json_extract(data_json,'$.amountUnits')=?",[ 'withdrawal-hold:'+id,j.user_id,-j.amount_units]);
 assert.equal(held.results[0].n,1,'No exact hold');
 const refunded=await q('SELECT COUNT(*) n FROM ledger WHERE event_id=?',['withdrawal-refund:'+id]);assert.equal(refunded.results[0].n,0);
 return j;
}
async function funds(){
 const c=await tron.contract().at(CONTRACT);
 return {usdt:BigInt(String(await c.balanceOf(PAYOUT).call({from:PAYOUT}))),trx:BigInt(await tron.trx.getBalance(PAYOUT))};
}
async function confirm(text){
 assert.ok(process.stdin.isTTY,'Interactive terminal required');
 const rl=readline.createInterface({input:process.stdin,output:process.stdout});
 try{assert.equal(await rl.question('Type exactly '+text+': '),text,'Cancelled')}finally{rl.close()}
}
function hidden(prompt){return new Promise((resolve,reject)=>{
 assert.ok(process.stdin.isTTY&&process.stdin.setRawMode,'Interactive Termux required');
 let value='';process.stdout.write(prompt);
 const cleanup=()=>{process.stdin.off('data',on);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n')};
 const on=chunk=>{for(const c of chunk.toString()){if(c==='\u0003'){cleanup();reject(Error('Cancelled'));return}if(c==='\r'||c==='\n'){cleanup();resolve(value);return}if(c==='\u007f'||c==='\b')value=value.slice(0,-1);else if(c>=' ')value+=c}};
 process.stdin.setRawMode(true);process.stdin.resume();process.stdin.on('data',on);
})}
function verifySerialized(tx,j){
 verifyTransactionShape(tx,j,feeLimit);
 const pb=utils.transaction.txJsonToPb(tx);
 assert.equal(Buffer.from(pb.getRawData().serializeBinary()).toString('hex'),tx.raw_data_hex.toLowerCase(),'Provider protobuf differs from decoded transaction');
}
function show(j){console.log('ID:',id,'AMOUNT_RAW:',j.amount_units,'RECIPIENT:',j.recipient,'STATE:',j.status,'TXID:',j.txid||'NONE')}
function localFile(){return path.join('backups','payout-signed',id+'.json')}
async function updateState(j,next,txid=j.txid){
 const r=await q("UPDATE blockchain_payout_jobs SET status=?,txid=?,updated_at=? WHERE withdrawal_id=? AND status=? AND txid IS ? AND recipient=? AND amount_units=? AND EXISTS (SELECT 1 FROM withdrawals w WHERE w.id=blockchain_payout_jobs.withdrawal_id AND json_extract(w.data_json,'$.status')='approved' AND json_extract(w.data_json,'$.address')=blockchain_payout_jobs.recipient AND json_extract(w.data_json,'$.amountUnits')=blockchain_payout_jobs.amount_units) AND NOT EXISTS (SELECT 1 FROM ledger WHERE event_id='withdrawal-refund:'||blockchain_payout_jobs.withdrawal_id)",[next,txid,Date.now(),id,j.status,j.txid,j.recipient,j.amount_units]);
 assert.equal(r.meta.changes,1,'State changed; do not retry transfer');
}
async function proof(j){
 const receipt=await solid('gettransactioninfobyid',{value:j.txid});
 assert.ok(receipt.blockNumber,'No solidified receipt; do not resend');
 const block=await solid('getblockbynum',{num:receipt.blockNumber});
 const head=(await solid('getnowblock')).block_header.raw_data.number;
 const event=verifyConfirmedPayout(j,receipt,block,head);
 const tx=await solid('gettransactionbyid',{value:j.txid});
 assert.equal(tx.txID,j.txid);
 verifySerialized(tx,j);
 return event;
}
async function main(){
 if(mode==='--check'){
  const f=await funds();
  console.log('PAYOUT USDT RAW:',String(f.usdt),'TRX SUN:',String(f.trx));
  console.log('JOB STATUS COUNTS:',JSON.stringify((await q('SELECT status,COUNT(*) AS n FROM blockchain_payout_jobs GROUP BY status')).results));
  try{await guards();console.log('PASS: Settlement triggers installed')}catch{console.log('BLOCK: Settlement migration not installed')}
  if(id){const j=await job();show(j);console.log('FUNDS SUFFICIENT FOR AMOUNT AND MAX FEE:',f.usdt>=BigInt(j.amount_units)&&f.trx>=BigInt(feeLimit))}
  console.log('READ ONLY; NO SIGN OR BROADCAST');return;
 }
 await guards();
 const j=await job();show(j);
 if(mode==='--sign'){
  assert.equal(j.status,'reserved');assert.equal(j.txid,null);
  // Do not store a second signed transaction for the same withdrawal.
  assert.ok(!fs.existsSync(localFile()),'Signed file already present; stop for manual reconciliation');
  const f=await funds();assert.ok(f.usdt>=BigInt(j.amount_units)&&f.trx>=BigInt(feeLimit),'Insufficient USDT or conservative TRX fee reserve');
  console.log('Maximum fee limit (TRX):',feeLimit/1e6);
  await confirm('SIGN '+id);
  const keyfile='secure-wallet/payout-keystore.json';
  assert.equal(fs.statSync(keyfile).mode&0o077,0,'Insecure keystore permissions');
  const k=JSON.parse(fs.readFileSync(keyfile,'utf8'));
  assert.equal(k.address,PAYOUT);assert.equal(k.cipher,'aes-256-gcm');assert.equal(k.kdf,'scrypt');assert.equal(k.network,'TRON');
  const password=await hidden('Keystore password (hidden): ');
  const key=await promisify(scryptCb)(password,Buffer.from(k.salt,'hex'),32);
  const dec=createDecipheriv('aes-256-gcm',key,Buffer.from(k.iv,'hex'));dec.setAuthTag(Buffer.from(k.tag,'hex'));
  const priv=Buffer.concat([dec.update(Buffer.from(k.ciphertext,'hex')),dec.final()]);
  key.fill(0);
  try{
   assert.match(priv.toString(),/^[a-fA-F0-9]{64}$/);assert.equal(tron.address.fromPrivateKey(priv.toString()),PAYOUT);
   const unsigned=await tron.transactionBuilder.triggerSmartContract(CONTRACT,'transfer(address,uint256)',{feeLimit,callValue:0},[{type:'address',value:j.recipient},{type:'uint256',value:String(j.amount_units)}],PAYOUT);
   assert.equal(unsigned.result.result,true);verifySerialized(unsigned.transaction,j);
   const signed=await tron.trx.sign(unsigned.transaction,priv.toString());
   verifySerialized(signed,j);assert.equal(signed.txID,unsigned.transaction.txID);assert.equal(signed.signature?.length,1);assert.match(signed.signature[0],/^[a-fA-F0-9]{130}$/);
   fs.mkdirSync(path.dirname(localFile()),{recursive:true,mode:0o700});
   const fd=fs.openSync(localFile(),'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(signed));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
   await updateState(j,'signed',signed.txID);
   console.log('SIGNED LOCALLY ONLY. NO BROADCAST. TXID:',signed.txID);
  }finally{priv.fill(0)}
  return;
 }
 if(mode==='--broadcast'){
  assert.equal(j.status,'signed');
  assert.equal(fs.statSync(localFile()).mode&0o077,0);
  const signed=JSON.parse(fs.readFileSync(localFile(),'utf8'));
  assert.equal(signed.txID,j.txid);verifySerialized(signed,j);
  assert.equal(signed.signature?.length,1);assert.match(signed.signature[0],/^[a-fA-F0-9]{130}$/);
  assert.ok(signed.raw_data.expiration>Date.now()+10000,'Signed transaction expired; manual review, never sign a replacement blindly');
  const f=await funds();assert.ok(f.usdt>=BigInt(j.amount_units)&&f.trx>=BigInt(feeLimit));
  console.log('REAL FUNDS TRANSFER. Maximum fee limit (TRX):',feeLimit/1e6);
  await confirm('BROADCAST '+id+' '+j.txid);
  assert.ok(signed.raw_data.expiration>Date.now()+10000);
  // Durable state BEFORE broadcast; no automatic retries, even on timeouts.
  await updateState(j,'broadcast_unknown');
  try{const receipt=await tron.trx.sendRawTransaction(signed);console.log('BROADCAST RESPONSE ACCEPTED:',receipt.result===true)}
  catch{console.log('Broadcast outcome unknown. Never resend.')}
  console.log('Run --verify after solidification. Do not retry broadcast.');
  return;
 }
 assert.ok(j.status==='broadcast_unknown'||(mode==='--verify'&&j.status==='confirmed'));
 const event=await proof(j);
 console.log('PASS: Solidified USDT payout matches sender, receiver, amount and TXID. BLOCK:',event.blockNumber);
 if(mode==='--verify'){console.log('READ ONLY; NO SETTLEMENT CHANGE');return}
 await confirm('SETTLE '+id+' '+j.txid);
 // Trigger changes withdrawal and payout job together, without debiting again.
 await updateState(j,'confirmed');
 const done=(await q("SELECT j.status, json_extract(w.data_json,'$.status') AS withdrawal_status,json_extract(w.data_json,'$.txid') AS txid FROM blockchain_payout_jobs j JOIN withdrawals w ON w.id=j.withdrawal_id WHERE j.withdrawal_id=?",[id])).results[0];
 assert.equal(done.status,'confirmed');assert.equal(done.withdrawal_status,'completed');assert.equal(done.txid,j.txid);
 console.log('PASS: D1 SETTLED; NO ADDITIONAL DEBIT OR TRANSFER');
}
main().catch(e=>{console.error('STOP:',e.message);process.exitCode=1});
