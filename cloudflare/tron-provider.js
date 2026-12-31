export const TRON_REQUEST_BUDGET=Symbol('tron-request-budget');

const API =
 'https://tron-mainnet.core.chainstack.com/walletsolidity';

const METHODS = new Set([
 'getnowblock',
 'getblockbynum',
 'gettransactioninfobyblocknum'
]);

const sleep = ms =>
 new Promise(resolve => setTimeout(resolve, ms));

export async function tronRequest(env, method, body = {}) {

 if (!METHODS.has(method)) {
  throw new Error('INVALID_TRON_METHOD');
 }

 const token = env.CHAINSTACK_TRON_TOKEN;

 if (!token) {
  throw new Error('CHAINSTACK_TOKEN_MISSING');
 }

 const dry=env.VELTRIX_SCANNER_DRY_RUN==='true';
    const attempts=2;
    const timeout=dry?8000:10000;
    for (let attempt=0; attempt<attempts; attempt++) {

  const budget=env[TRON_REQUEST_BUDGET];

  if(budget){
   if(budget.used>=46)
    throw Error('TRON_REQUEST_BUDGET_EXHAUSTED');

   budget.used++;
  }

  let response;

  try {
   response = await fetch(API + '/' + method, {
    method: 'POST',
    // Compatible with older Workers runtimes; never forward the token on redirects.
    redirect: 'manual',
    headers: {
     'Content-Type': 'application/json',
     'x-token': token
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout)
   });
  } catch {
   if (attempt===attempts-1) {
    throw new Error('TRON_CONNECTION_FAILED');
   }
   await sleep(1000 * 2 ** attempt);
   continue;
  }

  // A manual redirect exposes only the status on Workers. Reject all redirects.
  if (response.status >= 300 && response.status < 400) {
   throw new Error('TRON_REDIRECT_BLOCKED');
  }

  if (response.ok) {
   try { return await response.json(); }
   catch {
    if(attempt===attempts-1)throw Error('TRON_RESPONSE_INVALID');
    await sleep(1000+Math.floor(Math.random()*500));
    continue;
   }
  }

  if (response.status === 429 ||
      response.status >= 500) {

   if (attempt===attempts-1) {
    throw new Error('TRON_RETRY_LIMIT');
   }

   await sleep(2000 * 2 ** attempt);
   continue;
  }

  throw new Error('TRON_HTTP_' + response.status);
 }

 throw new Error('TRON_REQUEST_FAILED');
}

export async function getConfirmedHeight(env) {

 const block = await tronRequest(env, 'getnowblock');

 const height = block.block_header?.raw_data?.number;

 if (!Number.isSafeInteger(height) || height <= 0) {
  throw new Error('INVALID_CONFIRMED_HEIGHT');
 }

 return height;
}
