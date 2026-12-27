import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {extractUsdtTransfers} from '../cloudflare/tron-events.js';
export const PAYOUT='TPn31DGE5mzM3bGt8JKTJBsciXGnU6ZrSz';
export const CONTRACT='TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const sha=b=>createHash('sha256').update(b).digest();
export function addressHex(a){
 const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
 assert.equal(typeof a,'string');
 assert.ok(/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a));
 let n=0n;
 for(const ch of a)n=n*58n+BigInt(alphabet.indexOf(ch));
 let h=n.toString(16);if(h.length%2)h='0'+h;
 const bytes=Buffer.from(h,'hex');
 assert.equal(bytes.length,25);
 const body=bytes.subarray(0,21);
 assert.equal(body[0],65);
 assert.deepEqual(bytes.subarray(21),sha(sha(body)).subarray(0,4));
 return body.toString('hex');
}
export function expectedData(job){
 assert.ok(Number.isSafeInteger(job.amount_units)&&job.amount_units>0);
 return 'a9059cbb'+addressHex(job.recipient).slice(2).padStart(64,'0')+BigInt(job.amount_units).toString(16).padStart(64,'0');
}
export function verifyTransactionShape(tx,job,feeLimit=100000000){
 const raw=tx.raw_data;
 assert.ok(raw&&Array.isArray(raw.contract)&&raw.contract.length===1);
 const c=raw.contract[0],v=c.parameter?.value;
 assert.equal(c.type,'TriggerSmartContract');
 assert.equal(c.parameter.type_url,'type.googleapis.com/protocol.TriggerSmartContract');
 assert.equal(Number(c.Permission_id||0),0);
 assert.equal(String(v.owner_address).toLowerCase(),addressHex(PAYOUT));
 assert.equal(String(v.contract_address).toLowerCase(),addressHex(CONTRACT));
 assert.equal(String(v.data).toLowerCase(),expectedData(job));
 assert.equal(Number(v.call_value||0),0);
 assert.equal(Number(v.call_token_value||0),0);
 assert.equal(Number(v.token_id||0),0);
 assert.ok(Number.isSafeInteger(raw.fee_limit)&&raw.fee_limit>0&&raw.fee_limit<=feeLimit);
 assert.ok(!raw.data);
 assert.match(tx.raw_data_hex,/^[a-fA-F0-9]+$/);
 assert.equal(tx.raw_data_hex.length%2,0);
 assert.equal(sha(Buffer.from(tx.raw_data_hex,'hex')).toString('hex'),tx.txID);
 return true;
}
export function verifyConfirmedPayout(job,receipt,block,head){
 assert.match(job.txid,/^[a-f0-9]{64}$/);
 assert.equal(receipt.id,job.txid);
 assert.equal(receipt.receipt?.result,'SUCCESS');
 assert.notEqual(receipt.result,'FAILED');
 assert.ok(Number.isSafeInteger(head)&&Number.isSafeInteger(receipt.blockNumber)&&receipt.blockNumber>0&&receipt.blockNumber<=head);
 assert.equal(block.block_header?.raw_data?.number,receipt.blockNumber);
 assert.ok((block.transactions||[]).some(t=>t.txID===job.txid));
 const outgoing=extractUsdtTransfers(receipt,block).filter(t=>t.from===PAYOUT);
 assert.equal(outgoing.length,1);
 assert.equal(outgoing[0].to,job.recipient);
 assert.equal(outgoing[0].amountRaw,String(job.amount_units));
 return outgoing[0];
}
