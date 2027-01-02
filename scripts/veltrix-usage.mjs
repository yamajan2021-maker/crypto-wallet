// One-shot Cloudflare Analytics query. No access to D1 records or wallet files.
import {pathToFileURL} from 'node:url';
const account='ef97b576b97b01abb514ef3ebd51dc54';
export async function usage(env,send=fetch,log=console.log,now=Date.now()){
 const key=(env.CLOUDFLARE_ANALYTICS_TOKEN?.trim()||env.CLOUDFLARE_API_TOKEN?.trim());
 if(!key){log('NO ANALYTICS TOKEN');return false}
 const end=new Date(now).toISOString(),start=new Date(now-3600000).toISOString();
 const day=end.slice(0,10);
 async function rows(dataset,fields){
   const query='{viewer{accounts(filter:{accountTag:"'+account+'"}){'+dataset+fields+'}}}';
   const r=await send('https://api.cloudflare.com/client/v4/graphql',{
     method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
     headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({query})});
   const j=await r.json().catch(()=>null);
   const data=j?.data?.viewer?.accounts?.[0]?.[dataset];
   if(!r.ok||j?.errors?.length||!Array.isArray(data)){
     const permission=[401,403].includes(r.status)||j?.errors?.some(e=>/access|permission|authoriz|authenticat/i.test(e.message));
     log(dataset,permission?'CHECK ANALYTICS ACCESS':'QUERY FAILED','HTTP',r.status);
     return null;
   }
   if(!data.length){log(dataset,'NO SAMPLES');return null}
   return data;
 }
 let worker=false,d1=false;
 log('WORKER UTC',start,end);
 try{
   const data=await rows('workersInvocationsAdaptive',`(limit:100,filter:{scriptName:"crypto-wallet",datetime_geq:"${start}",datetime_lt:"${end}"}){dimensions{status}sum{requests errors}quantiles{cpuTimeP99}}`);
   if(data){
     for(const row of data){
       const {requests,errors}=row.sum;
       const cpu=row.quantiles?.cpuTimeP99;
       if(![requests,errors].every(n=>Number.isFinite(n)&&n>=0))throw Error();
       const status=row.dimensions.status;
       log(/^[a-zA-Z_]{1,40}$/.test(status)?status:'other','REQUESTS',requests,'ERRORS',errors,'P99_US',Number.isFinite(cpu)?cpu:'N/A');
     }
     worker=data.some(r=>r.sum.requests>0&&Number.isFinite(r.quantiles?.cpuTimeP99));
     if(!worker)log('CPU SAMPLES UNAVAILABLE');
   }
 }catch{log('WORKER DATA UNAVAILABLE')}
 try{
   const data=await rows('d1AnalyticsAdaptiveGroups',`(limit:10000,filter:{date_geq:"${day}",date_leq:"${day}"}){sum{rowsRead rowsWritten}}`);
   if(data){
     let read=0,write=0;
     for(const {sum} of data){
       if(![sum.rowsRead,sum.rowsWritten].every(n=>Number.isFinite(n)&&n>=0))throw Error();
       read+=sum.rowsRead;write+=sum.rowsWritten;
     }
     log('ACCOUNT D1 UTC',day,'READ',read,'WRITTEN',write);
     d1=true;
   }
 }catch{log('D1 METRICS UNAVAILABLE')}
 log('ANALYTICS ONLY | NO DEPLOY | NO TRANSFER');
 return worker&&d1;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(!await usage(process.env))process.exitCode=1;
}
