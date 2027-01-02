import {toUnits,MAX_USDT_UNITS} from './money.js';

// Not a proof of treasury funds. The separate budget must be reconciled before activation.
export async function readRewardBudget(DB,env){
 if(env.VELTRIX_FUNDED_REWARDS_ENABLED!=='true')return 0;
 try{
  const row=await DB.prepare("SELECT available_units FROM company_reward_budget WHERE id=1 AND enabled=1 AND length(trim(funding_reference))>0 AND (SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name IN ('veltrix_reward_budget_guard','veltrix_reward_budget_consume','veltrix_reward_ledger_no_update','veltrix_reward_ledger_no_delete'))=4").first();
  const n=row?.available_units;
  return Number.isSafeInteger(n)&&n>0&&BigInt(n)<=MAX_USDT_UNITS?n:0;
 }catch{return 0;} // missing migration or unavailable budget must fail closed
}
export function rewardAvailable(budget,amount){
 try{
  const units=toUnits(amount);
  return Number.isSafeInteger(budget)&&units>0n&&units<=BigInt(budget);
 }catch{return false;}
}
export const rewardBudgetMessage='پرداخت پاداش در حال حاضر فعال نیست؛ نیازی به واریز برای آزاد کردن موجودی ندارید.';
