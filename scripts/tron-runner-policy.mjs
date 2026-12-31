export const CALL_LIMIT=1240;
export const MIN_BATCH=6;
export const MAX_BATCH=18;
export function busyDelay(hint){
  const n=Number(hint);
  return Number.isFinite(n)&&n>0?Math.max(5000,Math.min(30000,n)):15000;
}
export function adjustBatch(batch,outcome){
  if(outcome.retryable || outcome.timeStopped || outcome.budgetStopped)
    return Math.max(MIN_BATCH,Math.floor(batch/2));
  if(outcome.blocks===batch && outcome.elapsedMs<15000)
    return Math.min(MAX_BATCH,batch+2);
  return batch;
}
export function progressStalled(sample,lag,now,windowMs=20*60000){
  if(!sample || lag<sample.lag)return {sample:{lag,now},stalled:false};
  return {sample,stalled:now-sample.now>=windowMs};
}
