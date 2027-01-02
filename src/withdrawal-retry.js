// Keep the same id after a timeout or any ambiguous server response.
export function clearSettledRequest(storage,key,requestId,error=null){
  if(!requestId || (error && !(error.status===409 &&
      error.code==='WITHDRAWAL_NOT_CREATED'))) return false;
  const current=JSON.parse(storage.getItem(key)||'null');
  if(current?.requestId!==requestId) return false;
  storage.removeItem(key);
  return true;
}
