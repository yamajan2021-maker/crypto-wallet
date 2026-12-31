'use strict';

const API = 'https://api.trongrid.io';
const CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
let running = false;

async function get(url, options = {}) {
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  if (process.env.TRONGRID_API_KEY) {
    headers['TRON-PRO-API-KEY'] = process.env.TRONGRID_API_KEY;
  }

  // No credentials in error messages, no redirect, and bound every network call.
  let response;
  try {
    response = await fetch(url, {
      ...options, headers, redirect: 'error', signal: AbortSignal.timeout(15000)
    });
  } catch (error) {
    const code = String(error?.cause?.code || error?.name || 'NETWORK');
    throw new Error('TRON_NETWORK_' + (/^[A-Z0-9_]{1,50}$/i.test(code) ? code : 'UNKNOWN'));
  }
  if (!response.ok) throw new Error('TRON HTTP ' + response.status);
  return response.json();
}

async function scan(db) {
  if (process.env.VELTRIX_LOCAL_SCANNER_ENABLED !== 'true' || running) return [];
  running = true;
  const credited = [];

  try {
    const { creditConfirmedTransfer } = require('./chain-credit.cjs');

    const addresses = db.prepare(
      "SELECT user_id,address FROM receive_addresses WHERE asset='USDT' AND network='TRC20'"
    ).all();

    for (const item of addresses) {
      let fingerprint = '';
      const seenFingerprints = new Set();
      let page = 0;

      while (page < 1000) {
        page++;

        const url = new URL(
          `${API}/v1/accounts/${item.address}/transactions/trc20`
        );

        url.searchParams.set('only_confirmed', 'true');
        url.searchParams.set('only_to', 'true');
        url.searchParams.set('limit', '200');
        url.searchParams.set('contract_address', CONTRACT);

        if (fingerprint) {
          url.searchParams.set('fingerprint', fingerprint);
        }

        const history = await get(url);
        const transactions = history.data || [];

        for (const tx of transactions) {
          if (
            tx.type !== 'Transfer' ||
            tx.to !== item.address ||
            tx.token_info?.address !== CONTRACT ||
            !/^\d+$/.test(String(tx.value)) ||
            !tx.transaction_id
          ) continue;

          const events = await get(
            `${API}/v1/transactions/${tx.transaction_id}/events?only_confirmed=true`
          );

          const event = (events.data || []).find(e =>
            e.transaction_id === tx.transaction_id &&
            e.event_name === 'Transfer' &&
            e.contract_address === CONTRACT &&
            Number.isInteger(e.event_index) &&
            e.result?.to === item.address &&
            String(e.result?.value) === String(tx.value) &&
            e.result?.from === tx.from &&
            e._unconfirmed !== true
          );

          if (!event) continue;

          const receipt = await get(
            `${API}/walletsolidity/gettransactioninfobyid`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ value: tx.transaction_id })
            }
          );

          if (
            receipt.id !== tx.transaction_id ||
            receipt.receipt?.result !== 'SUCCESS' ||
            Number(receipt.blockNumber) !== Number(event.block_number)
          ) continue;

          const block = await get(
            `${API}/walletsolidity/getblockbynum`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ num: Number(receipt.blockNumber) })
            }
          );

          const blockHash = block.blockID;
          if (!/^[0-9a-f]{64}$/i.test(String(blockHash || ''))) continue;

          const result = creditConfirmedTransfer(db, {
            txHash: tx.transaction_id,
            eventIndex: event.event_index,
            from: tx.from,
            to: item.address,
            amountRaw: String(tx.value),
            decimals: 6,
            blockNumber: Number(receipt.blockNumber),
            blockHash,
            contract: CONTRACT
          }, receipt);

          if (result.credited) {
            credited.push(result);
            console.log('واریز USDT تأیید و ثبت شد:', result.amount);
          }
        }

        const nextFingerprint = history.meta?.fingerprint;

        if (
          !nextFingerprint ||
          nextFingerprint === fingerprint ||
          seenFingerprints.has(nextFingerprint)
        ) {
          break;
        }

        seenFingerprints.add(nextFingerprint);
        fingerprint = nextFingerprint;
      }

      if (page >= 1000) {
        console.error(
          'هشدار: محدودیت ۱۰۰۰ صفحه برای آدرس اسکن‌شده رسید؛ بررسی ادامه تاریخچه لازم است:',
          item.address
        );
      }
    }
  } catch (error) {
    console.error('خطای اسکن TRON:', error.message);
  } finally {
    running = false;
  }

  return credited;
}

module.exports = { scan };
