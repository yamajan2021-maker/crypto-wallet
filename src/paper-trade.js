// Virtual practice only. Never accepts or updates a wallet balance.
const SYMBOLS=['BTC','ETH','SOL'];
export function emptyPaper(){return {cash:10000,coins:{BTC:0,ETH:0,SOL:0},records:[]};}
export function readPaper(value){
 try{
  const s=JSON.parse(value);
  if(!s||!Number.isFinite(s.cash)||s.cash<0||s.cash>1e10||
    !SYMBOLS.every(k=>Number.isFinite(s.coins?.[k])&&s.coins[k]>=0&&s.coins[k]<=1e12)||!Array.isArray(s.records))return emptyPaper();
  return {cash:s.cash,coins:Object.fromEntries(SYMBOLS.map(k=>[k,s.coins[k]])),records:s.records.filter(r=>SYMBOLS.includes(r?.symbol)&&['BUY','SELL'].includes(r.side)&&Number.isFinite(r.quantity)&&typeof r.id==='string'&&typeof r.createdAt==='string').slice(0,30)};
 }catch{return emptyPaper();}
}
export function paperOrder(account,{symbol,side,amount,price,id,createdAt}){
 if(!SYMBOLS.includes(symbol)||!['BUY','SELL'].includes(side)||!Number.isFinite(amount)||amount<=0||!Number.isFinite(price)||price<=0||!id)throw Error('invalidOrder');
 if(account.records.some(x=>x.id===id))return account;
 const fee=.001;
 let quantity,cash;
 const coins={...account.coins};
 if(side==='BUY'){
  // Amount is virtual USD inclusive of the simulated fee.
  if(amount>account.cash)throw Error('insufficientDemo');
  quantity=amount*(1-fee)/price;cash=account.cash-amount;coins[symbol]+=quantity;
 }else{
  quantity=amount;if(quantity>coins[symbol])throw Error('insufficientDemo');
  cash=account.cash+quantity*price*(1-fee);coins[symbol]-=quantity;
 }
 if(!Number.isFinite(cash)||cash<0||cash>1e10||!Number.isFinite(coins[symbol])||coins[symbol]>1e12||quantity<=0)throw Error('invalidOrder');
 return {cash,coins,records:[{id,side,symbol,quantity,createdAt},...account.records].slice(0,30)};
}
