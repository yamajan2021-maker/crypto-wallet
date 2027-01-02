import {deriveTronAddress} from '../server/hd-wallet/index.js';
import {tronRequest} from './tron-provider.js';

// Called only after authentication, fingerprint and public/pilot gates.
export async function checkedReceiveAddress(env,userId,xpub,expectedFingerprint){
  const DB=env.DB;
  const status=await DB.prepare(`
    SELECT c.last_block,c.last_block_hash,c.updated_at,h.next_index
    FROM blockchain_scan_cursors c JOIN hd_wallet_state_v2 h ON c.network=h.network
    JOIN blockchain_address_state a ON a.network=c.network
    WHERE c.network='TRC20' AND h.wallet_fingerprint=? AND a.revision>=0
  `).bind(expectedFingerprint).first();
  if(!status || !Number.isSafeInteger(status.last_block)||status.last_block<1||
     !Number.isSafeInteger(status.updated_at)||!/^[0-9a-f]{64}$/.test(status.last_block_hash)||
     !Number.isSafeInteger(status.next_index)||status.next_index<1||status.next_index>2147483648)
    throw Error('INVALID_SCANNER_STATE');
  const header=(await tronRequest(env,'getnowblock')).block_header?.raw_data;
  const now=Date.now();
  const lag=header?.number-status.last_block;
  if(!Number.isSafeInteger(header?.number)||lag<0||lag>40||
     !Number.isSafeInteger(header.timestamp)||now-header.timestamp>120000||header.timestamp>now+5000||
     now-status.updated_at>120000||status.updated_at>now+5000)
    throw Error('SCANNER_NOT_CURRENT');
  let nextIndex=status.next_index;
  const findAddress = () => DB.prepare(
    `SELECT address,derivation_index,wallet_fingerprint FROM receive_addresses_v2
     WHERE user_id=? AND asset='USDT' AND network='TRC20'`
  ).bind(userId).first();

  let existing = await findAddress();

  if (!existing) {
    const reserved = await DB.prepare(
      `UPDATE hd_wallet_state_v2
       SET next_index=next_index+1
       WHERE network='TRC20' AND wallet_fingerprint=?
       AND next_index>=1
       AND next_index<2147483648
       RETURNING next_index-1 AS idx`
    ).bind(expectedFingerprint).first();

    if (!reserved) {
      throw new Error('HD allocation unavailable');
    }

    const index = Number(reserved.idx);
    nextIndex=index+1;
    const address = deriveTronAddress(xpub,index);

    await DB.prepare(
      `INSERT INTO receive_addresses_v2
       (user_id,asset,network,address,derivation_index,wallet_fingerprint,created_at)
       VALUES (?,'USDT','TRC20',?,?,?,?)
       ON CONFLICT(user_id,asset,network) DO NOTHING`
    ).bind(userId,address,index,expectedFingerprint,Date.now()).run();

    existing = await findAddress();
  }

  if (!existing || existing.wallet_fingerprint!==expectedFingerprint ||
      !Number.isSafeInteger(existing.derivation_index) || existing.derivation_index<1 ||
      existing.derivation_index>=nextIndex) {
    throw new Error('Address unavailable');
  }

  if (
    deriveTronAddress(
      xpub,
      Number(existing.derivation_index)
    ) !== existing.address
  ) {
    throw new Error('Stored HD address mismatch');
  }

  return existing.address;
}
