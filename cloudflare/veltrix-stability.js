import {getConfirmedHeight} from './tron-provider.js';

export async function runStabilityCheck(controller,env){

 const DB=env.DB;
 const time=Math.floor(Number(controller.scheduledTime)/300000)*300000;

 const completed=await DB.prepare(`
  WITH recent AS (
   SELECT * FROM veltrix_stability_samples
   ORDER BY scheduled_at DESC LIMIT 289
  )
  SELECT
   COUNT(*) AS samples,
   COALESCE(SUM(result='PASS'),0) AS passed,
   MIN(scheduled_at) AS started,
   MAX(scheduled_at) AS latest,
   COUNT(DISTINCT version_id) AS versions,
   MAX(version_id) AS version_id
  FROM recent
 `).first();

 if(
  completed.samples===289 &&
  completed.passed===289 &&
  completed.versions===1 &&
  completed.latest-completed.started===86400000 &&
  completed.version_id===env.VELTRIX_VERSION_METADATA?.id
 ){
  return;
 }

 const previous=await DB.prepare(`
  SELECT scanner_height,version_id,scheduled_at
  FROM veltrix_stability_samples
  WHERE scheduled_at<?
  ORDER BY scheduled_at DESC LIMIT 1
 `).bind(time).first();

 let network=null;
 let scanner=null;
 let lag=null;
 let asset=null;
 let legacy=null;
 let result='PASS';
 let reason=null;

 const version=env.VELTRIX_VERSION_METADATA?.id||null;

 try{

  if(
   env.VELTRIX_SCANNER_DRY_RUN!=='true' ||
   env.VELTRIX_CHAIN_CREDIT_ENABLED!=='false' ||
   env.VELTRIX_DEPOSITS_ENABLED!=='false' ||
   env.VELTRIX_MAINTENANCE_MODE!=='false'
  ){
   throw Error('UNSAFE_CONFIGURATION');
  }

  if(!version){
   throw Error('VERSION_UNAVAILABLE');
  }

  if(previous && previous.version_id!==version){
   throw Error('DEPLOYMENT_CHANGED');
  }

  if(previous && time-previous.scheduled_at!==300000){
   throw Error('MONITOR_SAMPLE_GAP');
  }

  if(Date.now()-time>360000){
   throw Error('CRON_DELAY');
  }

  const state=await DB.prepare(`
   SELECT last_block,
   (SELECT COUNT(*) FROM blockchain_deposits) AS deposits,
   (SELECT COUNT(*) FROM blockchain_payout_jobs) AS payouts,
   (SELECT COUNT(*) FROM blockchain_legacy_events) AS legacy_events
   FROM blockchain_scan_cursors
   WHERE network='TRC20'
  `).first();

  if(!state)throw Error('CURSOR_MISSING');

  scanner=state.last_block;
  legacy=state.legacy_events;
  network=await getConfirmedHeight(env);
  lag=network-scanner;

  if(lag<0||lag>40){
   throw Error('SCANNER_LAG');
  }

  if(
   previous?.scanner_height!=null &&
   scanner<=previous.scanner_height
  ){
   throw Error('SCANNER_STOPPED');
  }

  if(state.deposits!==0||state.payouts!==0){
   throw Error('UNEXPECTED_FINANCIAL_ACTIVITY');
  }

  const response=await env.ASSETS.fetch(
   new Request('https://veltrixwallet.net/')
  );

  asset=response.status;

  if(!response.ok){
   throw Error('ASSET_UNAVAILABLE');
  }

 }catch(error){

  result='FAIL';

  const allowed=[
   'UNSAFE_CONFIGURATION',
   'VERSION_UNAVAILABLE',
   'DEPLOYMENT_CHANGED',
   'MONITOR_SAMPLE_GAP',
   'CRON_DELAY',
   'CURSOR_MISSING',
   'SCANNER_LAG',
   'SCANNER_STOPPED',
   'UNEXPECTED_FINANCIAL_ACTIVITY',
   'ASSET_UNAVAILABLE'
  ];

  reason=allowed.includes(error.message)
   ?error.message:'UPSTREAM_ERROR';
 }

 await DB.prepare(`
  INSERT INTO veltrix_stability_samples
  (
   scheduled_at,observed_at,version_id,
   network_height,scanner_height,lag,
   asset_status,legacy_events,result,reason
  )
  VALUES(?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(scheduled_at) DO NOTHING
 `).bind(
  time,Date.now(),version,
  network,scanner,lag,asset,
  legacy,result,reason
 ).run();

 console.log('VELTRIX CLOUD STABILITY',{
  time,network,scanner,lag,result,reason
 });
}
