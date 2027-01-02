import {toUnits, MAX_USDT_UNITS} from './money.js';

const jsonState = "CASE WHEN json_valid(mission_starts) THEN COALESCE(mission_starts,'{}') ELSE '{}' END";
export function missionPath(missionId){
 if(!/^mission_[a-zA-Z0-9_-]{1,80}$/.test(missionId))throw Error('INVALID_MISSION_ID');
 return '$.'+missionId;
}
export function safeMissionLink(value){
 if(typeof value!=='string'||value.length>2000)return null;
 try{const u=new URL(value.trim());return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
export function missionDuration(n){return Number.isInteger(n)&&n>=5&&n<=86400?n:null;}
export function readMissionRun(starts,mission,now=Date.now()){
 const x=starts?.[mission.id];
 const duration=missionDuration(Number(mission.durationSeconds));
 if(!x||typeof x.startId!=='string'||!Number.isSafeInteger(x.startedAt)||!duration||x.startedAt>now)return null;
 return {startId:x.startId,startedAt:x.startedAt,remainingSeconds:Math.max(0,Math.ceil((x.startedAt+duration*1000-now)/1000))};
}
export async function beginMission(DB,userId,mission,startId,now=Date.now()){
 const p=missionPath(mission.id);
 const event='mission:'+mission.id+':'+userId;
 const duration=missionDuration(Number(mission.durationSeconds));
 if(!duration)throw Error('INVALID_MISSION_DURATION');
 await DB.prepare(`UPDATE users SET mission_starts=json_set(${jsonState},?,json(?))
  WHERE id=? AND json_extract(${jsonState},?) IS NULL
  AND NOT EXISTS(SELECT 1 FROM ledger WHERE event_id=?)
  AND EXISTS(SELECT 1 FROM missions WHERE id=? AND json_extract(data_json,'$.active')=1)`)
 .bind(p,JSON.stringify({startId,startedAt:now}),userId,p+'.startId',event,mission.id).run();
 const row=await DB.prepare('SELECT mission_starts FROM users WHERE id=?').bind(userId).first();
 return readMissionRun(JSON.parse(row?.mission_starts||'{}'),mission,now);
}
export async function finishMission(DB,userId,mission,rawMission,run,startId,entryId,now=Date.now()){
 if(!run||startId!==run.startId||run.remainingSeconds>0)return {paid:false,reason:'NOT_READY'};
 const duration=missionDuration(Number(mission.durationSeconds));
 if(!duration)return {paid:false,reason:'NOT_READY'};
 const units=toUnits(mission.reward);
 if(units<=0n||units>MAX_USDT_UNITS)throw Error('INVALID_MISSION_REWARD');
 const amount=Number(units)/1000000;
 const eventId='mission:'+mission.id+':'+userId;
 const p=missionPath(mission.id);
 const entry={id:entryId,eventId,userId,type:'mission_reward',amount,amountUnits:Number(units),currency:'USDT',note:'پاداش مأموریت: '+mission.title,createdAt:new Date(now).toISOString()};
 const results=await DB.batch([
  DB.prepare(`INSERT INTO ledger(id,event_id,user_id,data_json)
   SELECT ?,?,?,? FROM users WHERE id=? AND balance_units BETWEEN 0 AND ?
    AND json_extract(${jsonState},?)=?
    AND json_extract(${jsonState},?)<=?
    AND COALESCE(json_extract(extra_json,'$.status'),'active') NOT IN ('blocked','suspended')
    AND EXISTS(SELECT 1 FROM missions WHERE id=? AND data_json=? AND json_extract(data_json,'$.active')=1)
    AND NOT EXISTS(SELECT 1 FROM ledger WHERE event_id=?)
    AND EXISTS(SELECT 1 FROM company_reward_budget WHERE id=1 AND enabled=1 AND length(trim(funding_reference))>0 AND available_units>=?)`)
   .bind(entryId,eventId,userId,JSON.stringify(entry),userId,Number(MAX_USDT_UNITS-units),p+'.startId',startId,p+'.startedAt',now-duration*1000,mission.id,rawMission,eventId,Number(units)),
  DB.prepare(`UPDATE users SET balance_units=balance_units+?,balance=(balance_units+?)/1000000.0,
   mission_starts=json_remove(${jsonState},?) WHERE id=?
   AND EXISTS(SELECT 1 FROM ledger WHERE id=? AND event_id=? AND user_id=?)`)
   .bind(Number(units),Number(units),p,userId,entryId,eventId,userId)
 ]);
 if(Number(results[0]?.meta?.changes)!==1)return {paid:false,reason:'CONFLICT'};
 const user=await DB.prepare('SELECT balance FROM users WHERE id=?').bind(userId).first();
 return {paid:true,reward:amount,balance:Number(user.balance)};
}
