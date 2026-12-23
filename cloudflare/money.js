export const USDT_SCALE=1000000n;
export const MAX_USDT_UNITS=9007199254740991n;

export function toUnits(value){

 const text=String(value).trim();

 if(!/^-?\d+(\.\d{1,6})?$/.test(text)){
  throw new Error('INVALID_USDT_AMOUNT');
 }

 const negative=text.startsWith('-');

 const clean=negative?text.slice(1):text;

 const [whole,fraction='']=clean.split('.');

 let units=
  BigInt(whole)*USDT_SCALE+
  BigInt(fraction.padEnd(6,'0'));

 if(units>MAX_USDT_UNITS){
  throw new Error('USDT_AMOUNT_OVERFLOW');
 }

 return negative?-units:units;
}

export function fromUnits(value){

 const units=BigInt(value);

 if(units>MAX_USDT_UNITS ||
    units< -MAX_USDT_UNITS){
  throw new Error('USDT_AMOUNT_OVERFLOW');
 }

 const negative=units<0n;
 const absolute=negative?-units:units;

 const whole=absolute/USDT_SCALE;

 const fraction=String(
  absolute%USDT_SCALE
 ).padStart(6,'0');

 return (negative?'-':'')+
  whole.toString()+'.'+fraction;
}

export function addUnits(a,b){

 const result=BigInt(a)+BigInt(b);

 if(result<0n || result>MAX_USDT_UNITS){
  throw new Error('INVALID_ACCOUNT_BALANCE');
 }

 return result;
}
