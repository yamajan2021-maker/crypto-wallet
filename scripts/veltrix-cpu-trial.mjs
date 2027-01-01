// Termux / Node 24. No project writes. Only --trial or --rollback can change routing.
import fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import dns from 'node:dns'
dns.setDefaultResultOrder('ipv4first')
const old='3790bb9b-c51a-42b5-b852-d48a2f64f0da'
const db='b8b96f76-adfc-43ee-b00c-6e16230c30e6'
const base='https://api.cloudflare.com/client/v4'
const main=process.env.CLOUDFLARE_API_TOKEN
const token=process.env.CLOUDFLARE_WORKER_TOKEN||main
const stats=process.env.CLOUDFLARE_ANALYTICS_TOKEN||main
const file=process.env.HOME+'/.veltrix-cpu-'+old+'.json'
let root,path,trial,armed=false
function check(ok,msg){if(!ok)throw Error(msg)}
async function req(url,t,body,raw=false){
 const headers={}
 if(t)headers.Authorization='Bearer '+t
 if(body && !(body instanceof FormData)){
  headers['Content-Type']='application/json'
  body=JSON.stringify(body)
 }
 const r=await fetch(url,{method:body?'POST':'GET',headers,body,redirect:'error',signal:AbortSignal.timeout(18000)})
 check(r.ok,'HTTP '+r.status+' '+new URL(url).pathname.split('/').pop())
 if(raw)return r
 const j=await r.json()
 check(j.success!==false&&!j.errors?.length,'API error '+(j.errors?.[0]?.code||''))
 return j
}
async function cf(p,b){return (await req(path+p,token,b)).result}
async function current(){
 const v=(await cf('/deployments')).deployments[0].versions
 check(v.length===1&&v[0].percentage===100,'Multiple active versions')
 return v[0].version_id
}
async function health(){
 const h=await req('https://veltrixwallet.net/api/health')
 check(h.ok===true&&h.service==='crypto-wallet-api'&&h.financialScanner===true&&h.hdV2Configured===true&&h.publicDeposits===false&&h.manualDeposits===false&&h.scannerTurboBuild==='turbo-v2'&&h.scannerCatchupHops===3,'Health guard')
 return h.workerVersion
}
async function sample(){
 const d=await req(root+'/d1/database/'+db+'/query',main,{sql:"SELECT last_block,updated_at FROM blockchain_scan_cursors WHERE network='TRC20'"})
 const row=d.result[0].results[0]
 const height=Number(row.last_block),age=Math.round((Date.now()-row.updated_at)/1000)
 check(Number.isSafeInteger(height)&&height>0&&age>=0,'Cursor invalid')
 for(const host of ['api.trongrid.io','tron-mainnet.core.chainstack.com']){
  try{
   const n=(await req('https://'+host+'/walletsolidity/getnowblock',null,{})).block_header.raw_data
   const lag=n.number-height
   if(!Number.isSafeInteger(lag)||lag<0||!(Math.abs(Date.now()-n.timestamp)<180000))continue
   console.log('SCANNER',height,'LAG',lag,'AGE_SEC',age)
   return {height,age,lag}
  }catch{}
 }
 throw Error('No confirmed network height')
}
async function metrics(start,end){
 const query='query {viewer{accounts(filter:{accountTag:"'+root.split('/').pop()+'"}){workersInvocationsAdaptive(limit:50 filter:{scriptName:"crypto-wallet" datetime_geq:"'+new Date(start).toISOString()+'" datetime_lt:"'+new Date(end).toISOString()+'"}){dimensions{status} sum{requests errors} quantiles{cpuTimeP99}}}}}'
 const rows=(await req(base+'/graphql',stats,{query})).data.viewer.accounts[0].workersInvocationsAdaptive
 let total=0,errors=0,limited=0
 for(const r of rows){
  total+=r.sum.requests;errors+=r.sum.errors
  if(['exceededResources','exceededCpu'].includes(r.dimensions.status))limited+=r.sum.requests
  console.log(r.dimensions.status,r.sum.requests,'P99_US',r.quantiles.cpuTimeP99)
 }
 check(total>0,'Metrics missing')
 return {total,errors,limited}
}
export function patch(src){
 check(src.includes('turbo-v2')&&src.includes('tron-catchup')&&src.includes('VELTRIX_SCANNER_DRY_RUN'),'Unknown Worker')
 const a=src.search(/async\s+queue\s*\(/),b=src.search(/async\s+scheduled\s*\(/)
 const c=src.slice(b).search(/async\s+fetch\s*\(/)+b
 check(a>=0&&a<b&&b<c,'Handler mismatch')
 function change(part,dry){
  const re=new RegExp('(\\b[\\w$]+\\(\\s*[\\w$]+\\s*,\\s*[\\w$]+\\s*\\?\\s*'+dry+'\\s*:\\s*)18(\\s*\\))','g')
  const matches=[...part.matchAll(re)]
  check(matches.length===1&&matches[0][0].startsWith('syncTronDeposits('),'Unexpected scanner call')
  return part.replace(re,(_,x,y)=>x+'12'+y)
 }
 const next=src.slice(0,a)+change(src.slice(a,b),10)+change(src.slice(b,c),20)+src.slice(c)
 check(next.length===src.length&&spawnSync(process.execPath,['--input-type=module','--check'],{input:next}).status===0,'Syntax')
 return next
}
function verify(v){
 const bindings=v.resources.bindings
 const get=k=>bindings.find(x=>x.name===k)
 check((get('DB')?.id||get('DB')?.database_id)===db&&get('ASSETS')&&get('TRON_SCAN_QUEUE'),'Binding mismatch')
 for(const [key,value] of Object.entries({CHAIN_CREDIT_ENABLED:true,SCANNER_DRY_RUN:false,DEPOSITS_ENABLED:false,MANUAL_DEPOSITS_ENABLED:false,PUBLIC_DEPOSITS_READY:false,DEPOSITS_PAUSED:true,MAINTENANCE_MODE:false})){
  check(get('VELTRIX_'+key)?.text===String(value),'Guard '+key)
 }
 return bindings
}
async function route(from,to){
 check(await current()===from,'Deployment changed')
 await cf('/deployments',{strategy:'percentage',versions:[{version_id:to,percentage:100}]})
}
async function confirm(id){
 for(let n=0;n<8;n++){
  await wait(5000)
  try{if(await health()===id&&await current()===id)return}catch{}
 }
 throw Error('Version unconfirmed')
}
async function revert(){
 const active=await current()
 if(active===trial)await route(trial,old)
 else check(active===old,'Another version is live. No rollback attempted')
 await confirm(old)
 console.log('ORIGINAL VERIFIED',old)
}
async function run(){
 const accounts=(await req(base+'/accounts',main)).result
 check(accounts.length===1,'Account mismatch')
 root=base+'/accounts/'+accounts[0].id
 path=root+'/workers/scripts/crypto-wallet'
 if(process.argv[2]==='--rollback'){
  trial=JSON.parse(fs.readFileSync(file,'utf8')).trial
  check(trial&&trial!==old,'Missing trial')
  return revert()
 }
 check(await current()===old&&await health()===old,'Live version changed')
 const v=await cf('/versions/'+old), bindings=verify(v)
 let settings=v.resources.script_runtime
 if(!settings?.compatibility_date) settings=await cf('/settings')
 if(!settings?.compatibility_date) settings=(await req(root+'/workers/services/crypto-wallet/environments/production',token)).result.script
 check(settings?.compatibility_date&&Array.isArray(settings.compatibility_flags),'Compatibility settings unavailable')
 const latest=async()=>check((await cf('/versions')).items[0].id===old,'Latest upload differs')
 await latest()
 let r=await req(path+'/content/v2',token,null,true)
 const type=r.headers.get('content-type')||''
 if(type.startsWith('multipart/mixed'))r=new Response(r.body,{headers:{'content-type':type.replace('multipart/mixed','multipart/form-data')}})
 const parts=[...await r.formData()].filter(([k])=>k!=='metadata')
 check(parts.length===1&&typeof parts[0][1].text==='function','Expected one bundled module')
 const [name,blob]=parts[0]
 const source=await blob.text()
 const next=patch(source)
 check(!source.includes('\uFFFD')&&Buffer.byteLength(source)===blob.size,'Encoding mismatch')
 console.log('VALIDATED: only two 18 -> 12 changes')
 const before=await metrics(Date.now()-600000,Date.now())
 const first=await sample()
 check(first.lag<=40&&first.age<120,'Unstable baseline')
 if(process.argv[2]!=='--trial')return console.log('READ ONLY')
 check(!fs.existsSync(file),'Trial already recorded')
 const form=new FormData()
 form.set('metadata',JSON.stringify({main_module:name,keep_assets:true,
 compatibility_date:settings.compatibility_date,compatibility_flags:settings.compatibility_flags,
 bindings:bindings.map(({name})=>({name,type:'inherit'})),
 annotations:{'workers/message':'VELTRIX scanner batch 12 trial'}}))
 form.set(name,new Blob([next],{type:'application/javascript+module'}),name)
 await latest()
 check(await current()===old,'Concurrent deployment')
 trial=(await cf('/versions',form)).id
 check(trial&&trial!==old,'Missing version')
 const candidate=await cf('/versions/'+trial)
 const signatures=b=>b.map(x=>x.type+':'+x.name).sort().join('|')
 check(signatures(verify(candidate))===signatures(bindings),'Bindings differ')
 fs.writeFileSync(file,JSON.stringify({old,trial}),{flag:'wx',mode:0o600})
 console.log('ORIGINAL',old,'TRIAL',trial)
 armed=true
 await route(old,trial)
 await confirm(trial)
 const start=Date.now()
 let last=first,bad=0,miss=0
 for(let i=1;i<=10;i++){
  await wait(60000)
  check(await health()===trial,'Health changed')
  let s
  try{s=await sample()}catch(e){if(++miss>=2)throw e;continue}
  miss=0
  check(s.height>=last.height&&s.age<180&&s.lag<90,'Scanner stalled')
  bad=s.lag>40?bad+1:0
  check(bad<2,'Lag sustained')
  last=s
 }
 check(!miss&&last.lag<=40&&last.age<120&&last.height>first.height,'Final scanner check failed')
 const after=await metrics(start,Date.now())
 console.log({before,after})
 check(after.total>=10&&after.limited===0&&after.errors===0,'Errors or insufficient data')
 check(await current()===trial&&await health()===trial,'Final version mismatch')
 armed=false
 console.log('10 MIN PASS. Trial remains active. Check 24h metrics.')
}
if(process.argv[2]!=='--test'){
 for(const sig of ['SIGINT','SIGTERM'])process.once(sig,async()=>{
  if(armed)try{await revert()}catch{console.error('CHECK DEPLOYMENTS',old)}
  process.exit(1)
 })
 run().catch(async e=>{
  console.error('STOP',e.message)
  process.exitCode=1
  if(armed)try{await revert()}catch{console.error('ROLLBACK UNVERIFIED. Check Cloudflare Deployments',old)}
 })
}
