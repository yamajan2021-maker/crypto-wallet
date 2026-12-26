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
    const attempts=dry?2:4;
    const timeout=dry?8000:30000;
    for (let attempt=0; attempt<attempts; attempt++) {

  let response;

  try {
   response = await fetch(API + '/' + method, {
    method: 'POST',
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

  if (response.ok) {
   return await response.json();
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
