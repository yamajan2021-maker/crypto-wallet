export const RETRYABLE_SCAN_REASONS=new Set([
  'TRON_CONNECTION_FAILED','TRON_RETRY_LIMIT','TRON_RESPONSE_INVALID'
]);
export function classifyScanError(error){
  return RETRYABLE_SCAN_REASONS.has(error?.message) ? error.message : 'SCANNER_FAILED';
}
export function validCatchupLimit(value){
  return Number.isSafeInteger(value) && value>=1 && value<=18;
}
