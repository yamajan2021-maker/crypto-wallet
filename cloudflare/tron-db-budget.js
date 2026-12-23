export function createScannerBudget(raw,maximum=36){

 let used=0;
 const originals=new WeakMap();

 function consume(){
  if(used>=maximum){
   throw Error('SCANNER_DB_BUDGET_EXHAUSTED');
  }
  used++;
 }

 function wrap(statement){
  const proxy=new Proxy(statement,{
   get(target,property){
    if(property==='bind'){
     return (...args)=>wrap(target.bind(...args));
    }

    if(['first','all','run','raw'].includes(property)){
     return (...args)=>{
      consume();
      return target[property](...args);
     };
    }

    const value=target[property];

    return typeof value==='function'
     ?value.bind(target):value;
   }
  });

  originals.set(proxy,statement);
  return proxy;
 }

 const DB={
  prepare(sql){
   return wrap(raw.prepare(sql));
  },

  batch(statements){
   consume();
   return raw.batch(
    statements.map(s=>originals.get(s)||s)
   );
  }
 };

 return {
  DB,
  used:()=>used
 };
}
