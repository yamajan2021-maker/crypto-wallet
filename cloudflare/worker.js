import {beginMission,finishMission,readMissionRun,safeMissionLink,missionDuration} from './mission-state.js';
import {runStabilityCheck} from './veltrix-stability.js';
import {syncTronDeposits} from './tron-sync.js';
import {handleTronCatchup} from './tron-catchup.js';
import {toUnits,MAX_USDT_UNITS} from './money.js';
import {readRewardBudget,rewardAvailable,rewardBudgetMessage} from './reward-budget.js';
import {reserveApprovedWithdrawal} from './payout-outbox.js';
// VELTRIX_REGISTRATION_UNITS
import { deriveTronAddress } from '../server/hd-wallet/index.js';
import { sendVeltrixEmail, safeNotice } from './email-template.js';
import { supportApi } from './support.js';
import { Country, State } from 'country-state-city';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import {
  passkeyOptions, verifyPasskey,
  loginOptions, verifyPasskeyLogin
} from './passkeys.js';
import { randomInt, createHmac } from 'node:crypto';
import bcrypt from 'bcryptjs';

const ISSUER = 'crypto-wallet-api';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

const now = () => new Date().toISOString();
const id = (p = '') => p + crypto.randomUUID().replace(/-/g, '').slice(0, 18);
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { ...CORS, 'Content-Type': 'application/json' }
});


function emailCodeHash(env, purpose, email, code) {
  return createHmac('sha256', env.JWT_SECRET)
    .update(JSON.stringify([purpose,email,code]))
    .digest('hex');
}

async function sendBrevoCode(env,email,code,reset=false) {
  await sendVeltrixEmail(env,email,{
    title:reset
      ? 'Password Reset Verification'
      : 'Email Verification',
    message:reset
      ? 'We received a request to reset your password. Use the verification code below. If you did not request this, ignore this email and secure your account.'
      : 'Thank you for choosing VELTRIX WALLET. Use the verification code below to verify your email address.',
    code
  });
}

async function sendFinancialNotice(env,userId,kind,amount,status) {
  try {
    const DB=env.DB;
    const row=await DB.prepare(
      'SELECT setting_value FROM app_settings WHERE setting_key=?'
    ).bind('notifications:'+userId).first();

    const settings=parseJSON(row?.setting_value);
    if(settings[kind]!==true)return;

    const user=await findUser(DB,userId);
    if(!user?.email)return;

    const label=kind==='deposit'?'Deposit':'Withdrawal';

    const statuses={
      'تأیید مدیر؛ انتقال واقعی هنوز انجام نشده':
        'Approved - Blockchain Transfer Pending',
      'رد شد و مبلغ به موجودی داخلی برگشت':
        'Rejected - Balance Refunded',
      'ثبت شد؛ در انتظار بررسی':'Pending Review',
      'رد شد':'Rejected',
      'تأیید شد و موجودی داخلی افزایش یافت':'Approved - Balance Credited',
      pending:'Pending',
      approved:'Approved',
      rejected:'Rejected',
      completed:'Completed',
      credited:'Credited',
      broadcast:'Broadcast',
      sending:'Processing',
      failed:'Failed'
    };

    await safeNotice(env,user.email,{
      title:label+' Notification',
      message:'There is an update regarding your '+label.toLowerCase()+' request.',
      details:{
        'Transaction type':label,
        'Amount':amount+' USDT',
        'Status':statuses[status] || 'Updated',
        'Time (UTC)':new Date().toISOString()
      }
    });
  }catch{
    console.error('Financial notification failed');
  }
}

async function sendLoginNotice(env,req,user,method){
  try{
    const ua=String(req.headers.get('User-Agent')||'Unknown').slice(0,240);
    const ip=req.headers.get('CF-Connecting-IP')||'Unknown';
    const location=[
      req.cf?.city,req.cf?.country
    ].filter(Boolean).join(', ')||'Unknown';

    await safeNotice(env,user.email,{
      title:'New Account Login',
      message:'A successful login to your account was detected. If this was not you, reset your password and contact support immediately.',
      details:{
        'Time (UTC)':new Date().toISOString(),
        'Login method':method,
        'Device / Browser':ua,
        'IP address':ip,
        'Approximate location':location,
        'Location note':'IP-based location may not be accurate.'
      }
    });
  }catch{
    console.error('Login notification failed');
  }
}

    function parseJSON(value, fallback = {}) {
  try { return JSON.parse(value || '{}'); }
  catch { return fallback; }
}

async function readBody(req) {
  try {
    const text = await req.text();
    if (text.length > 1048576) return null;
    return text ? JSON.parse(text) : {};
  } catch {
    return null;
  }
}

function fromRow(r) {
  if (!r) return null;
  const extra = parseJSON(r.extra_json);
  return {
    ...extra,
    id: r.id,
    name: r.name,
    email: r.email,
    passwordHash: r.password_hash,
    kycStatus: r.kyc_status || 'not_verified',
    balance: Number(r.balance || 0),
    referralCode: r.referral_code,
    referredBy: r.referred_by,
    profilePhoto: r.profile_photo || '',
    missionStarts: parseJSON(r.mission_starts),
    createdAt: r.created_at,
    status: extra.status || 'active'
  };
}

function publicUser(u) {
  if (!u) return null;
  const { passwordHash, password, ...safe } = u;
  return {
    ...safe,
    balance: Number(u.balance || 0),
    kycStatus: u.kycStatus || 'not_verified',
    status: u.status || 'active'
  };
}

async function findUser(DB, id) {
  const r = await DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  return fromRow(r);
}

async function findEmail(DB, email) {
  const r = await DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  return fromRow(r);
}

async function saveUser(DB, u) {
  const row = await DB.prepare('SELECT extra_json FROM users WHERE id=?').bind(u.id).first();
  const extra = {
    ...parseJSON(row?.extra_json),
    status: u.status || 'active',
    sessionVersion: Number(u.sessionVersion || 0)
  };
  await DB.prepare(
    `UPDATE users SET name=?, kyc_status=?, referral_code=?,
    referred_by=?, profile_photo=?, extra_json=? WHERE id=?`
  ).bind(
    u.name, u.kycStatus || 'not_verified',
    u.referralCode || null, u.referredBy || null,
    u.profilePhoto || '',
    JSON.stringify(extra), u.id
  ).run();
}

async function getItems(DB, table) {
  const result = await DB.prepare(`SELECT data_json FROM ${table}`).all();
  return (result.results || []).map(x => parseJSON(x.data_json, {}));
}

async function getSettings(DB) {
  const rows = await DB.prepare('SELECT setting_key, setting_value FROM app_settings').all();
  const settings = { referralReward: 50, missionDefaultReward: 2, currency: 'USDT' };
  for (const r of rows.results || []) {
    settings[r.setting_key] = parseJSON(r.setting_value, r.setting_value);
  }
  return settings;
}

async function saveSetting(DB, key, value) {
  await DB.prepare(
    'INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value'
  ).bind(key, JSON.stringify(value)).run();
}

function bytesToBase64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64ToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  s += '='.repeat((4 - s.length % 4) % 4);
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function signToken(payload, secret, seconds) {
  const header = bytesToBase64(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = bytesToBase64(encoder.encode(JSON.stringify({
    ...payload,
    iss: ISSUER,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + seconds
  })));
  const content = header + '.' + body;
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(content));
  return content + '.' + bytesToBase64(new Uint8Array(signature));
}

async function verifyToken(token, secret) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const content = parts[0] + '.' + parts[1];
    const key = await crypto.subtle.importKey(
      'raw', encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']
    );
    const valid = await crypto.subtle.verify(
      'HMAC', key, base64ToBytes(parts[2]), encoder.encode(content)
    );
    if (!valid) return null;
    const payload = JSON.parse(decoder.decode(base64ToBytes(parts[1])));
    if (payload.iss !== ISSUER || payload.exp <= Date.now() / 1000) return null;
    return payload;
  } catch {
    return null;
  }
}

function getBearer(req) {
  const h = req.headers.get('Authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}

async function authenticate(req, env, role) {
  const secret = env.JWT_SECRET;
  if (!secret || secret.length < 32) return null;
  const payload = await verifyToken(getBearer(req), secret);
  if (!payload || payload.role !== role) return null;
  return payload;
}

async function getUserItems(DB, table, userId) {
  const result = await DB.prepare(
    `SELECT data_json FROM ${table} WHERE user_id=? ORDER BY rowid DESC`
  ).bind(userId).all();
  return (result.results || []).map(x => parseJSON(x.data_json, {}));
}

// VELTRIX_PILOT_RELEASE_R1: credited on-chain history, never a second credit.
async function getUserDeposits(DB,userId) {
  const manual=await getUserItems(DB,'deposits',userId);
  const chain=await DB.prepare(`
    SELECT id,amount_raw,tx_hash,credited_at
    FROM blockchain_deposits WHERE user_id=? AND status='credited'
    ORDER BY detected_at DESC LIMIT 100
  `).bind(userId).all();
  const credited=(chain.results||[]).map(d=>({
    id:d.id, amount:Number(BigInt(d.amount_raw))/1000000,
    network:'TRC20',method:'USDT',reference:d.tx_hash,
    txid:d.tx_hash,status:'completed',createdAt:new Date(d.credited_at).toISOString()
  }));
  return [...manual,...credited].sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
}

async function insertItem(DB, table, item, userId) {
  await DB.prepare(
    `INSERT INTO ${table} (id, user_id, data_json) VALUES (?, ?, ?)`
  ).bind(item.id, userId, JSON.stringify(item)).run();
}

async function getLedger(DB) {
  return getItems(DB, 'ledger');
}

async function getMissions(DB) {
  return getItems(DB, 'missions');
}

async function getWithdrawals(DB) {
  return getItems(DB, 'withdrawals');
}

async function getDeposits(DB) {
  return getItems(DB, 'deposits');
}
async function getKyc(DB) {
  return getItems(DB, 'kyc_submissions');
}

async function addLedger(DB, user, type, amount, note, eventId) {
  if (type==='mission_reward'||type==='referral_reward') throw new Error('REWARD_BUDGET_REQUIRED');
  // VELTRIX_INTEGER_REWARD
  const amountUnits=Number(toUnits(amount));
  const n=amountUnits/1000000;
  if (!Number.isSafeInteger(amountUnits) || amountUnits <= 0) throw new Error('مبلغ نامعتبر است.');

  const existing = await DB.prepare(
    'SELECT id FROM ledger WHERE event_id=?'
  ).bind(eventId).first();

  if (existing) return false;

  const entry = {
    id: id('tx_'),
    eventId,
    userId: user.id,
    type,
    amount: n,
    amountUnits,
    currency: 'USDT',
    note,
    createdAt: now()
  };



  // VELTRIX_REWARD_CONCURRENCY_GUARD
  try {
    await DB.batch([
    DB.prepare(
      'INSERT INTO ledger (id, event_id, user_id, data_json) VALUES (?, ?, ?, ?)'
    ).bind(entry.id, eventId, user.id, JSON.stringify(entry)),
    DB.prepare(
      'UPDATE users SET balance_units=balance_units+?, balance=(balance_units+?)/1000000.0 WHERE id=?'
    ).bind(amountUnits,amountUnits,user.id)
    ]);
  } catch (error) {
    const duplicate=await DB.prepare(
      'SELECT user_id,data_json FROM ledger WHERE event_id=?'
    ).bind(eventId).first();

    if(duplicate){
      const recorded=JSON.parse(duplicate.data_json);

      if(
        duplicate.user_id===user.id &&
        recorded.type===type &&
        recorded.amountUnits===amountUnits
      ){
        return false;
      }

      throw new Error('REWARD_RECONCILIATION_REQUIRED');
    }

    throw error;
  }

  const fresh = await DB.prepare(
    'SELECT balance FROM users WHERE id=?'
  ).bind(user.id).first();
  user.balance = Number(fresh.balance);
  return true;
}

async function getAllUsers(DB) {
  const result = await DB.prepare('SELECT * FROM users ORDER BY created_at DESC').all();
  return (result.results || []).map(fromRow);
}

async function requireUser(req, env) {
  const payload = await authenticate(req, env, 'user');
  if (!payload) return { error: json({ message: 'ابتدا وارد حساب شوید.' }, 401) };
  const user = await findUser(env.DB, payload.sub);
  if (!user || Number(payload.sv || 0) !== Number(user.sessionVersion || 0)) {
    return { error: json({ message: 'نشست شما باطل شده است؛ دوباره وارد شوید.' }, 401) };
  }
  if (user.status === 'blocked' || user.status === 'suspended') {
    return { error: json({ message: 'حساب شما مسدود است.' }, 403) };
  }
  return { user };
}

async function getAdminVersion(DB) {
  const row = await DB.prepare(
    "SELECT setting_value FROM app_settings WHERE setting_key='adminTokenVersion'"
  ).first();
  return String(row?.setting_value || 'initial');
}

async function requireAdmin(req, env) {
  let payload = await authenticate(req, env, 'admin');
  if (payload && payload.av !== await getAdminVersion(env.DB)) {
    payload = null;
  }
  return payload ? { admin: true } : {
    error: json({ message: 'ورود مدیر لازم است.' }, 401)
  };
}

async function handleApi(req, env, ctx) {
  const DB = env.DB;
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  if (path.startsWith('/api/support/') ||
      path.startsWith('/api/admin/support/')) {
    return supportApi(req, env, {
      json, requireUser, requireAdmin, readBody, findUser
    });
  }



  if (method === 'GET' && path === '/api/market/coins') {
    const apiKey = env.COINGECKO_API_KEY;
    if (!apiKey) {
      return json({ message: 'کلید CoinGecko در تنظیمات سرور ثبت نشده است.' }, 503);
    }

    const page = Math.min(1000, Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1));
    const perPage = Math.min(250, Math.max(1, Number.parseInt(url.searchParams.get('per_page') || '100', 10) || 100));

    const cgUrl = new URL('https://api.coingecko.com/api/v3/coins/markets');
    cgUrl.search = new URLSearchParams({
      vs_currency: 'usd',
      order: 'market_cap_desc',
      per_page: String(perPage),
      page: String(page),
      sparkline: 'false',
      price_change_percentage: '24h'
    }).toString();

    const upstream = await fetch(cgUrl.toString(), {
      headers: {
        'accept': 'application/json',
        'x-cg-demo-api-key': apiKey
      },
      cf: { cacheTtl: 60, cacheEverything: true }
    });

    const data = await upstream.json().catch(() => null);

    if (!upstream.ok) {
      console.error('CoinGecko API error:', upstream.status);
      return json({
        message: upstream.status === 429
          ? 'محدودیت درخواست CoinGecko؛ کمی بعد تلاش کنید.'
          : 'دریافت اطلاعات بازار ناموفق بود.'
      }, upstream.status === 429 ? 429 : 502);
    }

    return json({
      coins: Array.isArray(data) ? data : [],
      page,
      per_page: perPage,
      provider: 'CoinGecko'
    });
  }

  if (!DB) return json({ message: 'اتصال دیتابیس برقرار نیست.' }, 500);

  if (method === 'GET' && path === '/api/site-settings') {
    const all = await getSettings(DB);
    const keys = ['siteName','siteLogo','siteTitle','siteDescription','theme','primaryColor','fontFamily','fontSize','menuItems','menuIcons','siteTexts'];
    const settings = {};
    for (const key of keys) {
      if (all[key] !== undefined) settings[key] = all[key];
    }
    return json({ settings });
  }

  if (method === 'GET' && path === '/api/health') {
    return json({
      ok:true,service:'crypto-wallet-api',time:now(),
      release:'trc20-hd-v2',siteRevision:'wallet-ui-r2',scannerCatchupHops:3,scannerTurboBuild:'turbo-v1',
      hdV2Configured: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(env.VELTRIX_TRON_XPUB_V2||'').trim()))),b=>b.toString(16).padStart(2,'0')).join('') === 'fa7d1a5c8ab69e512e3e23fdd129cb7efd1ec440d0a82bb60b8dccbdd697b919',
      workerVersion:env.VELTRIX_VERSION_METADATA?.id||null,
      publicDeposits:env.VELTRIX_DEPOSITS_ENABLED==='true'&&env.VELTRIX_PUBLIC_DEPOSITS_READY==='true',
      manualDeposits:env.VELTRIX_MANUAL_DEPOSITS_ENABLED==='true',
      financialScanner:env.VELTRIX_SCANNER_DRY_RUN==='false'&&env.VELTRIX_CHAIN_CREDIT_ENABLED==='true'
    });
  }

  if (method === 'POST' && path === '/api/register') {
    const body = await readBody(req);
    if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

    const name = String(body.name || '').trim().slice(0, 80);
    const surname=String(body.surname||'').trim();
    const country=String(body.country||'').trim().toUpperCase();
    const province=String(body.province||'').trim();
    const mobile=String(body.mobile||'').trim();
    const selectedCountry=Country.getCountryByCode(country);
    const states=selectedCountry?State.getStatesOfCountry(country):[];
    const phone=parsePhoneNumberFromString(mobile);

    if(!surname||surname.length>80||
       !selectedCountry||
       !province||province.length>120||
       (states.length>0&&!states.some(st=>st.name===province))||
       !phone?.isValid()||phone.country!==country){
      return json({
        message:'تخلص، کشور، ولایت و شماره موبایل معتبر الزامی است.'
      },400);
    }
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const referralCode = String(body.referralCode || '').trim().toUpperCase();

    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
      return json({ message: 'نام، ایمیل معتبر و رمز حداقل ۸ حرفی وارد کنید.' }, 400);
    }

    if (await findEmail(DB, email)) {
      return json({ message: 'این ایمیل قبلاً ثبت شده است.' }, 409);
    }

    let referrer = null;
    if (referralCode) {
      const row = await DB.prepare(
        'SELECT * FROM users WHERE referral_code=?'
      ).bind(referralCode).first();
      referrer = fromRow(row);
      if (!referrer || referrer.email === email) {
        return json({ message: 'کد دعوت معتبر نیست.' }, 400);
      }
    }

    const user = {
      id: id('usr_'),
      name,
      firstName:name,
      surname,
      country,
      province,
      mobile:phone.number,
      mobileVerified:false,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      referralCode: crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase(),
      referredBy: referrer ? referrer.id : null,
      balance: 0,
      status: 'active',
      kycStatus: 'not_verified',
      profilePhoto: '',
      missionStarts: {},
      createdAt: now()
    };


    if(new TextEncoder().encode(password).length>72)
      return json({message:'رمز بیش از حد طولانی است.'},400);

    const code=String(randomInt(100000,1000000));
    const t=Date.now();
    const hash=emailCodeHash(env,'register',email,code);
    const saved=await DB.prepare(`
      INSERT INTO pending_registrations
      (email,payload_json,code_hash,expires_at,attempts,created_at)
      VALUES (?,?,?,?,0,?)
      ON CONFLICT(email) DO UPDATE SET
      payload_json=excluded.payload_json,
      code_hash=excluded.code_hash,
      expires_at=excluded.expires_at,
      attempts=0,created_at=excluded.created_at
      WHERE pending_registrations.created_at<=?
    `).bind(email,JSON.stringify(user),hash,t+600000,t,t-60000).run();

    if(!saved.meta.changes)
      return json({message:'یک دقیقه منتظر بمانید.'},429);

    try {
      await sendBrevoCode(env,email,code);
    } catch {
      return json({message:'ارسال ایمیل ناموفق بود.'},503);
    }
    return json({message:'کد تأیید ارسال شد.'});
  }

  if(method==='POST' && path==='/api/register/verify'){
    const b=await readBody(req);
    const email=String(b?.email||'').trim().toLowerCase();
    const code=String(b?.code||'').trim();
    if(!/^\d{6}$/.test(code))
      return json({message:'کد شش رقمی وارد کنید.'},400);

    const hash=emailCodeHash(env,'register',email,code);
    const row=await DB.prepare(`
      SELECT * FROM pending_registrations
      WHERE email=? AND expires_at>? AND attempts<5
    `).bind(email,Date.now()).first();

    if(!row || row.code_hash!==hash){
      if(row) await DB.prepare(`
        UPDATE pending_registrations SET attempts=attempts+1
        WHERE email=? AND code_hash=? AND attempts<5
      `).bind(email,row.code_hash).run();
      return json({message:'کد نامعتبر یا منقضی شده است.'},400);
    }

    const u=JSON.parse(row.payload_json);
    try{
      const result=await DB.batch([
        DB.prepare(`INSERT INTO users
        (id,name,email,password_hash,kyc_status,balance,balance_units,
        referral_code,referred_by,profile_photo,mission_starts,
        created_at,extra_json)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?
        WHERE EXISTS (
          SELECT 1 FROM pending_registrations
          WHERE email=? AND code_hash=? AND expires_at>? AND attempts<5
        )`).bind(u.id,u.name,email,u.passwordHash,'not_verified',0,0,
          u.referralCode,u.referredBy,'','{}',u.createdAt,
          JSON.stringify({
            status:'active',
            sessionVersion:0,
            firstName:u.firstName||u.name,
            surname:u.surname||'',
            country:u.country||'',
            province:u.province||'',
            mobile:u.mobile||'',
            mobileVerified:false
          }),
          email,hash,Date.now()),
        DB.prepare(`DELETE FROM pending_registrations
          WHERE email=? AND code_hash=? AND EXISTS
          (SELECT 1 FROM users WHERE id=?)`).bind(email,hash,u.id)
      ]);
      if(result[0].meta.changes!==1)
        return json({message:'کد دیگر معتبر نیست.'},400);
    }catch{
      return json({message:'ثبت‌نام انجام نشد.'},409);
    }
    const token=await signToken(
      {sub:u.id,role:'user',sv:0},env.JWT_SECRET,604800);
    await safeNotice(env,email,{
      title:'Welcome to VELTRIX WALLET',
      message:'Your email has been verified and your account has been successfully created. Welcome to VELTRIX WALLET.',
      details:{
        'Account status':'Active',
        'Time (UTC)':new Date().toISOString()
      }
    });
    return json({message:'ثبت‌نام موفق بود.',token,user:publicUser(u)},201);
  }

  if(method==='POST' && path==='/api/password/forgot'){
    const b=await readBody(req);
    const email=String(b?.email||'').trim().toLowerCase();
    const response={message:'اگر ایمیل ثبت شده باشد، کد ارسال می‌شود.'};
    const u=await findEmail(DB,email);
    if(!u) return json(response);

    const code=String(randomInt(100000,1000000));
    const t=Date.now();
    const hash=emailCodeHash(env,'reset',email,code);
    const saved=await DB.prepare(`
      INSERT INTO password_reset_codes
      (email,code_hash,expires_at,attempts,created_at)
      VALUES (?,?,?,0,?)
      ON CONFLICT(email) DO UPDATE SET
      code_hash=excluded.code_hash,
      expires_at=excluded.expires_at,
      attempts=0,created_at=excluded.created_at
      WHERE password_reset_codes.created_at<=?
    `).bind(email,hash,t+600000,t,t-60000).run();

    if(saved.meta.changes){
      try{await sendBrevoCode(env,email,code,true);}
      catch{console.error('Reset email failed');}
    }
    return json(response);
  }

  if(method==='POST' && path==='/api/password/reset'){
    const b=await readBody(req);
    const email=String(b?.email||'').trim().toLowerCase();
    const code=String(b?.code||'').trim();
    const password=String(b?.newPassword||'');
    if(!/^\d{6}$/.test(code)||password.length<8||
       new TextEncoder().encode(password).length>72)
      return json({message:'اطلاعات نامعتبر است.'},400);

    const hash=emailCodeHash(env,'reset',email,code);
    const row=await DB.prepare(`
      SELECT * FROM password_reset_codes
      WHERE email=? AND expires_at>? AND attempts<5
    `).bind(email,Date.now()).first();

    if(!row || row.code_hash!==hash){
      if(row) await DB.prepare(`
        UPDATE password_reset_codes SET attempts=attempts+1
        WHERE email=? AND code_hash=? AND attempts<5
      `).bind(email,row.code_hash).run();
      return json({message:'کد نامعتبر یا منقضی شده است.'},400);
    }

    const passwordHash=await bcrypt.hash(password,12);
    const result=await DB.batch([
      DB.prepare(`UPDATE users SET password_hash=?,
        extra_json=json_set(COALESCE(extra_json,'{}'),
        '$.sessionVersion',
        COALESCE(json_extract(extra_json,'$.sessionVersion'),0)+1)
        WHERE email=? AND EXISTS(
          SELECT 1 FROM password_reset_codes
          WHERE email=? AND code_hash=? AND expires_at>? AND attempts<5
        )`).bind(passwordHash,email,email,hash,Date.now()),
      DB.prepare(`DELETE FROM password_reset_codes
        WHERE email=? AND code_hash=?`).bind(email,hash)
    ]);
    if(result[0].meta.changes!==1)
      return json({message:'درخواست معتبر نیست.'},400);
    await safeNotice(env,email,{
      title:'Password Successfully Reset',
      message:'Your password has been reset and previous sessions have been invalidated. If you did not authorize this change, contact support immediately.',
      details:{'Time (UTC)':new Date().toISOString()}
    });
    return json({message:'رمز عبور تغییر کرد.'});
  }


if (method === 'POST' && path.startsWith('/api/passkey/')) {
  if (new URL(req.url).origin !== 'https://veltrixwallet.net' ||
      !['https://veltrixwallet.net', 'https://localhost'].includes(req.headers.get('Origin'))) {
    return json({message:'Invalid origin'},403);
  }

  const body = await readBody(req);
  if (!body) return json({message:'درخواست نامعتبر'},400);

  const fail = () => json({
    message:'تأیید Passkey موفق نشد.'
  },401);

  const action = path.slice('/api/passkey/'.length);
  const registration = ['register-options','register-verify','remove'].includes(action);

  let user;
  if (registration) {
    const auth = await requireUser(req,env);
    if (auth.error) return auth.error;
    user = auth.user;
  } else {
    user = await findEmail(DB,String(body.email||'').trim().toLowerCase());
  }

  if (!user || ['blocked','suspended'].includes(user.status))
    return fail();

  const sv = Number(user.sessionVersion||0);

  if (action === 'register-options' || action === 'remove') {
    if (!await bcrypt.compare(String(body.password||''),user.passwordHash||''))
      return fail();
  }

  if (action === 'remove') {
    await DB.batch([
      DB.prepare('DELETE FROM user_passkeys WHERE user_id=?').bind(user.id),
      DB.prepare('DELETE FROM passkey_challenges WHERE user_id=?').bind(user.id)
    ]);
    return json({message:'Passkey حذف شد.'});
  }

  if (action === 'register-options' || action === 'login-options') {
    const rows = await DB.prepare(
      'SELECT credential_id FROM user_passkeys WHERE user_id=?'
    ).bind(user.id).all();

    const purpose = registration?'register':'login';
    if (!registration && !rows.results.length) return fail();

    const options = registration
      ? await passkeyOptions(user,rows.results)
      : await loginOptions(rows.results);

    const id = crypto.randomUUID();

    await DB.batch([
      DB.prepare('DELETE FROM passkey_challenges WHERE expires_at<=?').bind(Date.now()),
      DB.prepare(`INSERT INTO passkey_challenges
        (id,user_id,challenge,purpose,session_version,expires_at)
        VALUES(?,?,?,?,?,?)`).bind(
          id,user.id,options.challenge,purpose,sv,Date.now()+120000
        )
    ]);

    return json({id,options});
  }

  if (!['register-verify','login-verify'].includes(action))
    return json({message:'مسیر نامعتبر'},404);

  const purpose = registration?'register':'login';

  const challenge = await DB.prepare(
    `DELETE FROM passkey_challenges
     WHERE id=? AND user_id=? AND purpose=?
     AND session_version=? AND expires_at>?
     RETURNING challenge`
  ).bind(String(body.id||''),user.id,purpose,sv,Date.now()).first();

  if (!challenge) return fail();

  try {
    if (registration) {
      const result = await verifyPasskey(body.response,challenge.challenge);
      if (!result.verified || !result.registrationInfo) return fail();

      const credential = result.registrationInfo.credential;

      await DB.prepare(
        `INSERT INTO user_passkeys
        (credential_id,user_id,public_key,counter,transports,created_at)
        VALUES(?,?,?,?,?,?)`
      ).bind(
        credential.id,user.id,
        btoa(String.fromCharCode(...credential.publicKey)),
        credential.counter,
        JSON.stringify(credential.transports||[]),
        Date.now()
      ).run();

      return json({message:'Passkey ثبت شد.'});
    }

    const credential = await DB.prepare(
      'SELECT * FROM user_passkeys WHERE credential_id=? AND user_id=?'
    ).bind(String(body.response?.id||''),user.id).first();

    if (!credential) return fail();

    const result = await verifyPasskeyLogin(
      body.response,challenge.challenge,credential
    );

    if (!result.verified) return fail();

    const updated = await DB.prepare(
      `UPDATE user_passkeys SET counter=?,last_used_at=?
       WHERE credential_id=? AND user_id=? AND counter=?`
    ).bind(
      result.authenticationInfo.newCounter,Date.now(),
      credential.credential_id,user.id,credential.counter
    ).run();

    if (updated.meta.changes!==1) return fail();

    const current = await findUser(DB,user.id);
    if (!current || ['blocked','suspended'].includes(current.status)
        || Number(current.sessionVersion||0)!==sv) return fail();

    const token = await signToken({
      sub:current.id,role:'user',sv
    },env.JWT_SECRET,604800);

    ctx.waitUntil(sendLoginNotice(env,req,current,'Passkey'));
    return json({
      message:'ورود موفق بود.',
      token,user:publicUser(current)
    });

  } catch {
    return fail();
  }
}

if (method === 'POST' && path === '/api/login') {
    const body = await readBody(req);
    if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = await findEmail(DB, email);

    if (!user || !await bcrypt.compare(password, user.passwordHash || '')) {
      return json({ message: 'ایمیل یا رمز اشتباه است.' }, 401);
    }

    if (['blocked','suspended'].includes(user.status)) {
      return json({ message: 'حساب شما مسدود است.' }, 403);
    }

    const token = await signToken({ sub: user.id, role: 'user', sv: Number(user.sessionVersion || 0) }, env.JWT_SECRET, 604800);
    ctx.waitUntil(sendLoginNotice(env,req,user,'Password'));
    return json({ message: 'ورود موفق بود.', token, user: publicUser(user) });
  }

  if (method === 'GET' && path === '/api/me') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;
    const profile = publicUser(auth.user);
    const records = await getUserItems(DB, 'kyc_submissions', auth.user.id);
    const approved = records.find(x => x.status === 'approved');
    const rejected = records.find(x => x.status === 'rejected');

    profile.verifiedName = '';
    profile.verifiedAt = '';
    profile.kycRejectReason = '';

    if (auth.user.kycStatus === 'verified' && approved) {
      const name = String(approved.fullName || '').trim();
      profile.verifiedName = name.includes('@') ? '' : name.slice(0,120);
      profile.verifiedAt = approved.reviewedAt || '';
    }

    if (auth.user.kycStatus === 'rejected' && rejected) {
      profile.kycRejectReason = String(rejected.reason || rejected.rejectReason || '').slice(0,500);
    }

    return json({ user: profile });
  }

  if (method === 'PUT' && path === '/api/profile') {
    const auth=await requireUser(req,env);
    if(auth.error)return auth.error;
    const body=await readBody(req);
    if(!body)return json({message:'اطلاعات نامعتبر است.'},400);

    const user=auth.user;
    const name=String(body.name||'').trim().slice(0,80);
    const photo=String(body.profilePhoto||'').slice(0,500000);
    const theme=body.theme;

    if(name.length>=2){
      await DB.prepare('UPDATE users SET name=? WHERE id=?')
        .bind(name,user.id).run();
    }

    if(photo){
      await DB.prepare('UPDATE users SET profile_photo=? WHERE id=?')
        .bind(photo,user.id).run();
    }

    if(theme==='dark'||theme==='light'){
      await DB.prepare(`
        UPDATE users
        SET extra_json=json_set(
          COALESCE(NULLIF(extra_json,''),'{}'),
          '$.theme',?
        ) WHERE id=?
      `).bind(theme,user.id).run();
    }

    const updated=await findUser(DB,user.id);
    return json({
      message:'پروفایل به‌روز شد.',
      user:publicUser(updated)
    });
  }

  if (method === 'GET' && /^\/api\/admin\/kyc\/[^/]+\/photo\/(selfie|documentFront|documentBack)$/.test(path)) {
    const auth=await requireAdmin(req,env);
    if(auth.error)return auth.error;
    const parts=path.split('/');
    const submissionId=parts[4];
    const kind=parts[6];

    const row=await DB.prepare(
      'SELECT data_json FROM kyc_submissions WHERE id=?'
    ).bind(submissionId).first();

    if(!row)return json({message:'مدرک یافت نشد.'},404);

    const submission=JSON.parse(row.data_json);
    const key=submission.photos?.[kind];
    if(!key)return json({message:'تصویر موجود نیست.'},404);

    const object=await env.KYC_STORAGE.get(key);
    if(!object)return json({message:'تصویر موجود نیست.'},404);

    return new Response(object.body,{
      headers:{
        'Content-Type':object.httpMetadata?.contentType||'application/octet-stream',
        'Cache-Control':'private, no-store',
        'X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'none'; sandbox"
      }
    });
  }

  if (method === 'POST' && path === '/api/kyc') {
    const auth=await requireUser(req,env);
    if(auth.error)return auth.error;

    if(!env.KYC_STORAGE)
      return json({message:'فضای خصوصی مدارک فعال نیست.'},503);

    if(['verified','pending'].includes(auth.user.kycStatus))
      return json({message:'درخواست جدید مجاز نیست.'},409);

    if(Number(req.headers.get('content-length')||0)>16*1024*1024)
      return json({message:'حجم درخواست بیش از حد مجاز است.'},413);

    let form;
    try{form=await req.formData();}
    catch{return json({message:'مدارک نامعتبر است.'},400);}

    const fullName=String(form.get('fullName')||'').trim();
    const country=String(form.get('country')||'').trim();
    const documentNumber=String(form.get('documentNumber')||'').trim();
    const documentType=String(form.get('documentType')||'id');

    if(fullName.length<3||fullName.length>120||
       !Country.getCountryByCode(country)||
       !documentNumber||documentNumber.length>80||
       !['id','passport'].includes(documentType))
      return json({message:'اطلاعات سند نامعتبر است.'},400);

    const kinds=documentType==='passport'?
      ['selfie','documentFront']:
      ['selfie','documentFront','documentBack'];

    const files=[];

    for(const kind of kinds){
      const file=form.get(kind);
      if(!(file instanceof File)||!file.size||
         file.size>5*1024*1024||
         !['image/jpeg','image/png','image/webp'].includes(file.type))
        return json({message:'تصویر نامعتبر یا بزرگ‌تر از ۵ مگابایت است.'},400);

      const h=new Uint8Array(await file.slice(0,12).arrayBuffer());
      const jpeg=h[0]===255&&h[1]===216&&h[2]===255;
      const png=[137,80,78,71,13,10,26,10].every((v,i)=>h[i]===v);
      const webp=String.fromCharCode(...h.slice(0,4))==='RIFF'&&
        String.fromCharCode(...h.slice(8,12))==='WEBP';

      if(!((file.type==='image/jpeg'&&jpeg)||
           (file.type==='image/png'&&png)||
           (file.type==='image/webp'&&webp)))
        return json({message:'محتوای تصویر نامعتبر است.'},400);

      files.push([kind,file]);
    }

    const submission={
      id:id('kyc_'),
      userId:auth.user.id,
      fullName,country,documentNumber,documentType,
      status:'pending',
      createdAt:now(),
      photos:{}
    };

    const uploaded=[];

    try{
      for(const [kind,file] of files){
        const key='kyc/'+submission.id+'/'+kind;
        uploaded.push(key);
        await env.KYC_STORAGE.put(key,file.stream(),{
          httpMetadata:{contentType:file.type}
        });
        submission.photos[kind]=key;
      }

      const results=await DB.batch([
        DB.prepare(`
          INSERT INTO kyc_submissions(id,user_id,data_json)
          SELECT ?,?,?
          WHERE EXISTS(
            SELECT 1 FROM users WHERE id=?
            AND kyc_status NOT IN ('pending','verified')
          )
          AND NOT EXISTS(
            SELECT 1 FROM kyc_submissions
            WHERE user_id=?
            AND json_extract(data_json,'$.status')='pending'
          )
        `).bind(submission.id,auth.user.id,
          JSON.stringify(submission),auth.user.id,auth.user.id),

        DB.prepare(`
          UPDATE users SET kyc_status='pending'
          WHERE id=? AND EXISTS(
            SELECT 1 FROM kyc_submissions WHERE id=?
          )
        `).bind(auth.user.id,submission.id)
      ]);

      if(results[0].meta.changes!==1){
        await Promise.allSettled(uploaded.map(
          key=>env.KYC_STORAGE.delete(key)
        ));
        return json({message:'درخواست قبلی موجود است.'},409);
      }

    }catch(error){
      const existing=await DB.prepare(
        'SELECT id FROM kyc_submissions WHERE id=?'
      ).bind(submission.id).first();

      if(!existing){
        await Promise.allSettled(uploaded.map(
          key=>env.KYC_STORAGE.delete(key)
        ));
        return json({message:'ذخیره مدارک ناموفق بود.'},503);
      }
    }

    return json({
      message:'مدارک ثبت شد و منتظر بررسی مدیر است.',
      status:'pending'
    },201);
  }

  if (method === 'GET' && path === '/api/wallet/receive-address') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;

    const xpub = String(env.VELTRIX_TRON_XPUB_V2 || '').trim();

    const financialReady =
      env.VELTRIX_SCANNER_DRY_RUN === 'false' &&
      env.VELTRIX_CHAIN_CREDIT_ENABLED === 'true';

    const publicEnabled =
      env.VELTRIX_DEPOSITS_ENABLED === 'true' &&
      env.VELTRIX_PUBLIC_DEPOSITS_READY === 'true';

    const pilotHash = String(
      env.VELTRIX_PILOT_USER_HASH || ''
    ).trim();

    const pilotEnabled =
      /^[a-f0-9]{64}$/.test(pilotHash) &&
      Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(String(auth.user.id))
          )
        ),
        b=>b.toString(16).padStart(2,'0')
      ).join('') === pilotHash;

    if (
      env.VELTRIX_DEPOSITS_PAUSED === 'true' ||
      !financialReady ||
      !xpub ||
      (!publicEnabled && !pilotEnabled)
    ) {
      return json({
        available: false,
        message: 'دریافت USDT TRC20 هنوز فعال نشده است.'
      }, 503);
    }

    try {
      // VELTRIX_HD_FINGERPRINT_GUARD
      const expectedFingerprint =
        'fa7d1a5c8ab69e512e3e23fdd129cb7efd1ec440d0a82bb60b8dccbdd697b919';

      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(xpub)
      );

      const fingerprint = Array.from(
        new Uint8Array(digest),
        b => b.toString(16).padStart(2,'0')
      ).join('');

      if (fingerprint !== expectedFingerprint) {
        throw new Error('HD wallet fingerprint mismatch');
      }

      const userId = auth.user.id;

      const findAddress = () => DB.prepare(
        `SELECT address,derivation_index FROM receive_addresses_v2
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
        const address = deriveTronAddress(xpub,index);

        await DB.prepare(
          `INSERT INTO receive_addresses_v2
           (user_id,asset,network,address,derivation_index,wallet_fingerprint,created_at)
           VALUES (?,'USDT','TRC20',?,?,?,?)
           ON CONFLICT(user_id,asset,network) DO NOTHING`
        ).bind(userId,address,index,expectedFingerprint,Date.now()).run();

        existing = await findAddress();
      }

      if (!existing) {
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

      return json({
        available:true,
        asset:'USDT',
        network:'TRC20',
        address:existing.address
      });

    } catch (error) {
      console.error('HD receive address failed');

      return json({
        available:false,
        message:'فعلاً امکان ایجاد آدرس دریافت وجود ندارد.'
      },503);
    }
  }

  if (method === 'GET' && path === '/api/wallet') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;
    return json({
      balance: Number(auth.user.balance || 0),
      currency: 'USDT',
      deposits: await getUserDeposits(DB,auth.user.id),
      notice: env.VELTRIX_DEPOSITS_ENABLED==='true'&&
        env.VELTRIX_PUBLIC_DEPOSITS_READY==='true'&&
        env.VELTRIX_DEPOSITS_PAUSED!=='true'&&
        env.VELTRIX_SCANNER_DRY_RUN==='false'&&
        env.VELTRIX_CHAIN_CREDIT_ENABLED==='true'
        ? '' : 'دریافت USDT TRC20 هنوز فعال نشده است.'
    });
  }


  if (path === '/api/notification-settings' &&
      ['GET','POST'].includes(method)) {
    const auth = await requireUser(req,env);
    if (auth.error) return auth.error;

    const key = 'notifications:' + auth.user.id;

    const row = await DB.prepare(
      'SELECT setting_value FROM app_settings WHERE setting_key=?'
    ).bind(key).first();

    let settings = {
      trade:false,deposit:false,withdrawal:false
    };

    if(row){
      const saved=JSON.parse(row.setting_value);
      for(const k of Object.keys(settings))
        settings[k]=saved[k]===true;
    }

    if(method==='POST'){
      const body=await readBody(req);

      if(!body ||
         !['trade','deposit','withdrawal'].includes(body.kind) ||
         typeof body.enabled!=='boolean'){
        return json({message:'Invalid settings'},400);
      }

      settings[body.kind]=body.enabled;

      await DB.prepare(
        `INSERT INTO app_settings(setting_key,setting_value)
         VALUES(?,?)
         ON CONFLICT(setting_key) DO UPDATE SET
         setting_value=json_set(
           app_settings.setting_value,?,json(?)
         )`
      ).bind(
        key,JSON.stringify(settings),
        '$.'+body.kind,JSON.stringify(body.enabled)
      ).run();
    }

    return json({settings});
  }

if (method === 'GET' && path === '/api/history') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;
    return json({ transactions: (await getUserItems(DB, 'ledger', auth.user.id)).slice(0, 100) });
  }

  if (method === 'GET' && path === '/api/referral') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;
    const invited = await DB.prepare(
      'SELECT COUNT(*) AS total FROM users WHERE referred_by=?'
    ).bind(auth.user.id).first();
    const settings = await getSettings(DB);
    const budget=await readRewardBudget(DB,env);
    const reward=Number(settings.referralReward ?? 50);
    const available=rewardAvailable(budget,reward);
    const verified=await DB.prepare("SELECT COUNT(*) AS total FROM users WHERE referred_by=? AND kyc_status='verified'").bind(auth.user.id).first();
    return json({
      referralCode:auth.user.referralCode,
      invited:Number(invited?.total||0),
      verifiedInvited:Number(verified?.total||0),
      reward:available?reward:null,
      rewardAvailable:available,
      currency:'USDT',
      note:available?'پاداش یک‌مرحله‌ای پس از تأیید هویت، مشروط به بودجه موجود.':rewardBudgetMessage
    });
  }

  if (method === 'GET' && path === '/api/missions') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;

    const [missions, ledgerResult, budget] = await Promise.all([
      getMissions(DB),
      DB.prepare("SELECT event_id FROM ledger WHERE user_id=? AND event_id LIKE 'mission:%'").bind(auth.user.id).all(),
      readRewardBudget(DB,env)
    ]);
    const completedEvents=new Set(
      ledgerResult.results.map(x=>x.event_id)
    );
    return json({
      missions: missions.filter(m => m.active).map(m => ({
        id: m.id,
        title: m.title,
        description: m.description,
        videoUrl: safeMissionLink(m.videoUrl),
        reward: rewardAvailable(budget,m.reward)?m.reward:null,
        rewardAvailable:rewardAvailable(budget,m.reward),
        durationSeconds: m.durationSeconds,
        completed: completedEvents.has(`mission:${m.id}:${auth.user.id}`),
        ...readMissionRun(auth.user.missionStarts,m)
      }))
    });
  }

  let match = path.match(/^\/api\/missions\/([^/]+)\/(start|complete)$/);
  if (match && method === 'POST') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;

    const missionId = decodeURIComponent(match[1]);
    const action = match[2];
    const row=await DB.prepare('SELECT data_json FROM missions WHERE id=?').bind(missionId).first();
    const mission=row&&parseJSON(row.data_json);
    if (!mission || mission.id!==missionId || !mission.active || !/^mission_[a-zA-Z0-9_-]{1,80}$/.test(missionId)) {
      return json({message:'مأموریت پیدا نشد.'},404);
    }
    const eventId = `mission:${mission.id}:${auth.user.id}`;
    const existing=await DB.prepare('SELECT id FROM ledger WHERE event_id=?').bind(eventId).first();
    if(existing)return json({message:'این مأموریت قبلاً تکمیل شده است.'},409);
    if(!rewardAvailable(await readRewardBudget(DB,env),mission.reward))return json({message:rewardBudgetMessage,code:'REWARDS_UNAVAILABLE'},503);
    if(action==='start'){
      const run=await beginMission(DB,auth.user.id,mission,id('start_'));
      if(!run)return json({message:'این مأموریت قبلاً تکمیل شده است.'},409);
      return json({...run,durationSeconds:mission.durationSeconds});
    }
    const body=await readBody(req);
    const run=readMissionRun(auth.user.missionStarts,mission);
    if(!run||body?.startId!==run.startId)return json({message:'ابتدا مأموریت را شروع کنید.'},400);
    if(run.remainingSeconds>0)return json({message:'زمان تماشای ویدیو هنوز تکمیل نشده است.'},400);
    const result=await finishMission(DB,auth.user.id,mission,row.data_json,run,body.startId,id('tx_'));
    if(!result.paid){
      if(!rewardAvailable(await readRewardBudget(DB,env),mission.reward))return json({message:rewardBudgetMessage,code:'REWARDS_UNAVAILABLE'},503);
      return json({message:'این مأموریت قبلاً تکمیل شده است.'},409);
    }
    return json({message:'پاداش به موجودی داخلی اضافه شد.',reward:result.reward,balance:result.balance});
  }


  if (method === 'POST' && path === '/api/deposits') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;
    // Manual requests cannot be used as a second on-chain credit route.
    if(env.VELTRIX_MANUAL_DEPOSITS_ENABLED!=='true'){
      return json({message:'دریافت USDT TRC20 هنوز فعال نشده است.'},503);
    }

    const body = await readBody(req);
    if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

    const amountText = String(body.amount || '').trim();
    const amount = Number(amountText);
    const methodName = String(body.method || '').trim().slice(0, 40);
    const network = String(body.network || '').trim().slice(0, 30);
    const reference = String(body.reference || '').trim().slice(0, 160);

    if (!/^\d+(?:\.\d{1,6})?$/.test(amountText) ||
        !Number.isFinite(amount) || amount <= 0 || amount > 1000000000 ||
        !methodName || !network || reference.length < 3) {
      return json({ message: 'مبلغ، روش، شبکه و شماره پیگیری را درست وارد کنید.' }, 400);
    }

    const deposit = {
      id: id('dp_'),
      userId: auth.user.id,
      amount,
      method: methodName,
      network,
      reference,
      status: 'pending',
      createdAt: now()
    };

    await insertItem(DB, 'deposits', deposit, auth.user.id);
await sendFinancialNotice(env,auth.user.id,'deposit',deposit.amount,'ثبت شد؛ در انتظار بررسی');

    return json({ message: 'درخواست واریز ثبت شد و منتظر بررسی مدیر است.', deposit }, 201);
  }

  if (method === 'GET' && path === '/api/deposits') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;
    return json({
      deposits: await getUserDeposits(DB,auth.user.id)
    });
  }

  if (method === 'POST' && path === '/api/withdrawals') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;

    const user = auth.user;
    if (user.kycStatus !== 'verified') {
      return json({ message: 'ابتدا احراز هویت شوید.' }, 403);
    }

    const body = await readBody(req);
    if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

    const amount = Number(body.amount);
    const address = String(body.address || '').trim();
    const network = String(body.network || '').trim().toUpperCase();

    // VELTRIX_WITHDRAWAL_IDEMPOTENCY
    const requestId = String(body.requestId || '').trim();

    if (!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId)) {
      return json({message:'شناسه درخواست برداشت نامعتبر است.'},400);
    }

    const requestHash = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify([user.id,requestId]))
    );

    const withdrawalId = 'wd_' + Array.from(
      new Uint8Array(requestHash),
      b=>b.toString(16).padStart(2,'0')
    ).join('');

    const findExisting = async () => {
      const row = await DB.prepare(
        'SELECT data_json FROM withdrawals WHERE id=? AND user_id=?'
      ).bind(withdrawalId,user.id).first();

      return row ? JSON.parse(row.data_json) : null;
    };

    const replay = existing => {
      if (
        Number(existing.amount)!==amount ||
        existing.address!==address ||
        existing.network!==network
      ) {
        return json({message:'شناسه درخواست قبلاً با اطلاعات دیگری استفاده شده است.'},409);
      }

      return json({
        message:'این درخواست قبلاً ثبت شده است.',
        withdrawal:existing,
        duplicate:true
      },200);
    };

    const previous = await findExisting();
    if(previous) return replay(previous);

    if (!Number.isFinite(amount) || amount <= 0 ||

        address.length < 8 || !network) {
      return json({ message: 'مبلغ، شبکه یا آدرس نامعتبر است.' }, 400);
    }

    if (
      network.toUpperCase() !== 'TRC20' ||
      !(await isValidTronAddress(address)) ||
      !Number.isSafeInteger(Math.round(amount * 1e6)) ||
      Number(amount.toFixed(6)) !== amount
    ) {
      return json({
        message: 'آدرس TRC20، شبکه یا مبلغ برداشت نامعتبر است.'
      }, 400);
    }

    // VELTRIX_INTEGER_WITHDRAWAL
    let amountUnits;

    try {
      amountUnits = Number(toUnits(amount.toFixed(6)));
      if (!Number.isSafeInteger(amountUnits) || amountUnits <= 0) {
        throw new Error('INVALID_AMOUNT');
      }
    } catch {
      return json({message:'مبلغ برداشت نامعتبر است.'},400);
    }

    const withdrawal = {
      id: withdrawalId,
      amountUnits,
      userId: user.id,
      amount,
      address,
      network,
      status: 'pending',
      createdAt: now()
    };

    const ledgerEntry = {
      id: id('tx_'),
      eventId: `withdrawal-hold:${withdrawal.id}`,
      userId: user.id,
      type: 'withdrawal_hold',
      amount: -amount,
      amountUnits: -amountUnits,
      currency: 'USDT',
      note: 'مبلغ در انتظار تأیید برداشت',
      createdAt: now()
    };

    let results;
    try {
      results = await DB.batch([
      DB.prepare(
        `INSERT INTO withdrawals (id,user_id,data_json)
         SELECT ?,?,? FROM users
         WHERE id=? AND balance_units>=?
         AND kyc_status='verified'`
      ).bind(
        withdrawal.id, user.id,
        JSON.stringify(withdrawal),
        user.id, amountUnits
      ),
      DB.prepare(
        `INSERT INTO ledger (id,event_id,user_id,data_json)
         SELECT ?,?,?,?
         WHERE EXISTS (
           SELECT 1 FROM withdrawals
           WHERE id=? AND user_id=?
         )`
      ).bind(
        ledgerEntry.id, ledgerEntry.eventId,
        user.id, JSON.stringify(ledgerEntry),
        withdrawal.id, user.id
      ),
      DB.prepare(
        `UPDATE users
         SET balance_units=balance_units-?,
             balance=(balance_units-?)/1000000.0
         WHERE id=? AND balance_units>=?
         AND EXISTS (
           SELECT 1 FROM withdrawals
           WHERE id=? AND user_id=?
         )`
      ).bind(
        amountUnits, amountUnits, user.id, amountUnits,
        withdrawal.id, user.id
      )
    ]);

    } catch(error) {
      const existing = await findExisting();
      if(existing) return replay(existing);
      throw error;
    }

    if (Number(results[0]?.meta?.changes || 0) !== 1) {
      const existing = await findExisting();
      if(existing) return replay(existing);
      return json({
        message: 'موجودی کافی نیست یا حساب واجد شرایط برداشت نیست.'
      }, 409);
    }

    await sendFinancialNotice(env,user.id,'withdrawal',withdrawal.amount,'ثبت شد؛ در انتظار بررسی');
return json({
      message: 'درخواست برداشت ثبت شد.',
      withdrawal
    }, 201);
  }

  if (method === 'GET' && path === '/api/withdrawals') {
    const auth = await requireUser(req, env);
    if (auth.error) return auth.error;
    return json({
      withdrawals: await getUserItems(DB, 'withdrawals', auth.user.id)
    });
  }

  if (method === 'POST' && path === '/api/admin/gate') {
    const body = await readBody(req);
    if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

    if (String(body.password || body.gatePassword || '') !== env.ADMIN_GATE_PASSWORD) {
      return json({ message: 'رمز مرحله اول اشتباه است.' }, 401);
    }

    const gateToken = await signToken(
      { sub: 'admin-gate', role: 'admin-gate' },
      env.JWT_SECRET, 300
    );

    return json({ message: 'مرحله اول موفق بود.', gateToken });
  }

  if (method === 'POST' && path === '/api/admin/login') {
    const body = await readBody(req);
    if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

    const authHeader = req.headers.get('Authorization') || '';
    const gateToken = body.gateToken || authHeader.replace(/^Bearer\s+/i, '');
    const gate = await verifyToken(String(gateToken), env.JWT_SECRET);
    if (!gate || gate.role !== 'admin-gate' || gate.sub !== 'admin-gate') {
      return json({ message: 'ابتدا مرحله اول را تکمیل کنید یا دوباره وارد شوید.' }, 401);
    }

    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (
      email !== String(env.ADMIN_EMAIL || '').trim().toLowerCase() ||
      password !== env.ADMIN_PASSWORD
    ) {
      return json({ message: 'ایمیل یا رمز مدیر اشتباه است.' }, 401);
    }

    const token = await signToken(
      { sub: 'admin', role: 'admin', av: await getAdminVersion(DB) },
      env.JWT_SECRET, 1800
    );

    return json({ message: 'ورود مدیر موفق بود.', token });
  }

  if (path.startsWith('/api/admin/')) {
    const auth = await requireAdmin(req, env);
    if (auth.error) return auth.error;

    if (method === 'POST' && path === '/api/admin/logout') {
      await saveSetting(DB, 'adminTokenVersion', crypto.randomUUID());
      return json({ message: 'خروج مدیر موفق بود.' });
    }

    if (method === 'GET' && path === '/api/admin/users') {
      const users = await getAllUsers(DB);
      return json({ users: users.map(publicUser) });
    }

    if (method === 'GET' && path === '/api/admin/stats') {
      const [users, kyc, withdrawals, missions, ledger] = await Promise.all([
        DB.prepare('SELECT COUNT(*) AS n FROM users').first(),
        getKyc(DB),
        getWithdrawals(DB),
        getMissions(DB),
        DB.prepare('SELECT COUNT(*) AS n FROM ledger').first()
      ]);

      return json({
        users: Number(users?.n || 0),
        pendingKyc: kyc.filter(x => x.status === 'pending').length,
        pendingWithdrawals: withdrawals.filter(x => x.status === 'pending').length,
        activeMissions: missions.filter(x => x.active).length,
        ledgerEntries: Number(ledger?.n || 0)
      });
    }

    if (method === 'GET' && path === '/api/admin/kyc') {
      return json({ submissions: await getKyc(DB) });
    }

    let kycMatch = path.match(/^\/api\/admin\/kyc\/([^/]+)\/review$/);
    if (method === 'POST' && kycMatch) {
      const body = await readBody(req);
      if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

      const submissions = await getKyc(DB);
      const sub = submissions.find(x => x.id === decodeURIComponent(kycMatch[1]));

      if (!sub || sub.status !== 'pending') {
        return json({ message: 'درخواست پیدا نشد یا قبلاً بررسی شده است.' }, 404);
      }

      const action = String(body.action || '');
      if (!['approve', 'reject'].includes(action)) {
        return json({ message: 'عملیات نامعتبر است.' }, 400);
      }

      const user = await findUser(DB, sub.userId);
      if (!user) return json({ message: 'کاربر پیدا نشد.' }, 404);

      sub.status = action === 'approve' ? 'approved' : 'rejected';
      sub.reviewedAt = now();
      sub.reviewId = id('review_');

      user.kycStatus = action === 'approve' ? 'verified' : 'rejected';

      const statements = [
        DB.prepare("UPDATE kyc_submissions SET data_json=? WHERE id=? AND json_extract(data_json,'$.status')='pending'")
          .bind(JSON.stringify(sub), sub.id),
        DB.prepare("UPDATE users SET kyc_status=? WHERE id=? AND EXISTS(SELECT 1 FROM kyc_submissions WHERE id=? AND user_id=? AND json_extract(data_json,'$.reviewId')=?)")
          .bind(user.kycStatus,user.id,sub.id,user.id,sub.reviewId)
      ];

      if (action === 'approve' && user.referredBy && user.referredBy!==user.id && env.VELTRIX_FUNDED_REWARDS_ENABLED==='true') {
        const referrer = await findUser(DB, user.referredBy);
        if (referrer) {
          const settings = await getSettings(DB);
          const eventId = `referral:${user.id}`;
          const exists = await DB.prepare(
            'SELECT id FROM ledger WHERE event_id=?'
          ).bind(eventId).first();

          if (!exists && rewardAvailable(await readRewardBudget(DB,env),settings.referralReward ?? 50)) {
            // VELTRIX_INTEGER_REFERRAL
            const rewardUnits=Number(toUnits(settings.referralReward ?? 50));
            if(!Number.isSafeInteger(rewardUnits) || rewardUnits<=0){
              throw new Error('INVALID_REFERRAL_REWARD');
            }
            const reward=rewardUnits/1000000;
            const entry = {
              id: id('tx_'), eventId, userId: referrer.id,
              type: 'referral_reward', amount: reward,
              amountUnits: rewardUnits,
              currency: 'USDT', note: 'پاداش دعوت کاربر تأییدشده',
              createdAt: now()
            };
            statements.push(
              DB.prepare("INSERT INTO ledger (id,event_id,user_id,data_json) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM kyc_submissions WHERE id=? AND user_id=? AND json_extract(data_json,'$.reviewId')=?) AND EXISTS(SELECT 1 FROM users WHERE id=? AND balance_units BETWEEN 0 AND ? AND COALESCE(json_extract(extra_json,'$.status'),'active') NOT IN ('blocked','suspended')) AND NOT EXISTS(SELECT 1 FROM ledger WHERE event_id=?) AND EXISTS(SELECT 1 FROM company_reward_budget WHERE id=1 AND enabled=1 AND length(trim(funding_reference))>0 AND available_units>=?)")
                .bind(entry.id,eventId,referrer.id,JSON.stringify(entry),sub.id,user.id,sub.reviewId,referrer.id,Number(MAX_USDT_UNITS)-rewardUnits,eventId,rewardUnits),
              DB.prepare("UPDATE users SET balance_units=balance_units+?, balance=(balance_units+?)/1000000.0 WHERE id=? AND EXISTS(SELECT 1 FROM ledger WHERE id=? AND event_id=? AND user_id=?)")
                .bind(rewardUnits,rewardUnits,referrer.id,entry.id,eventId,referrer.id)
            );
          }
        }
      }

      // VELTRIX_KYC_REVIEW_GUARD
      const results=await DB.batch(statements);

      if(Number(results[0]?.meta?.changes || 0)!==1){
        return json({
          message:'این درخواست قبلاً بررسی شده است.'
        },409);
      }
      await safeNotice(env,user.email,{
      title:action==='approve'
        ? 'Identity Verification Approved'
        : 'Identity Verification Rejected',
      message:action==='approve'
        ? 'Your identity verification has been successfully approved.'
        : 'Your identity verification was not approved. Please sign in to review your status or contact support.',
      details:{
        'Verification status':action==='approve'
          ? 'Verified':'Rejected',
        'Time (UTC)':new Date().toISOString()
      }
    });
    return json({
        message: action === 'approve' ? 'احراز هویت تأیید شد.' : 'درخواست رد شد.'
      });
    }

    let passwordMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/password$/);
    if (method === 'POST' && passwordMatch) {
      const body = await readBody(req);
      if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);
      const newPassword = String(body.newPassword || '');
      if (newPassword.length < 8 || newPassword.length > 128) {
        return json({ message: 'رمز جدید باید حداقل ۸ و حداکثر ۱۲۸ حرف باشد.' }, 400);
      }
      const userId = decodeURIComponent(passwordMatch[1]);
      const user = await findUser(DB, userId);
      if (!user) return json({ message: 'کاربر پیدا نشد.' }, 404);
      const row = await DB.prepare('SELECT extra_json FROM users WHERE id=?').bind(userId).first();
      const sessionVersion = Number(user.sessionVersion || 0) + 1;
      const extra = { ...parseJSON(row?.extra_json), status: user.status || 'active', sessionVersion };
      const passwordHash = await bcrypt.hash(newPassword, 12);
      await DB.prepare('UPDATE users SET password_hash=?, extra_json=? WHERE id=?')
        .bind(passwordHash, JSON.stringify(extra), userId).run();
      await safeNotice(env,user.email,{
      title:'Account Password Changed',
      message:'Your password has been changed by an administrator. Previous sessions have been invalidated. Contact support if you did not authorize this action.',
      details:{'Time (UTC)':new Date().toISOString()}
    });
    return json({ message: 'رمز جدید ثبت شد و نشست‌های قبلی کاربر باطل شدند.' });
    }

    let statusMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
    if (method === 'POST' && statusMatch) {
      const body = await readBody(req);
      if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

      const user = await findUser(DB, decodeURIComponent(statusMatch[1]));
      if (!user) return json({ message: 'کاربر پیدا نشد.' }, 404);

      const status = String(body.status || '');
      if (!['active', 'suspended'].includes(status)) {
        return json({ message: 'وضعیت نامعتبر است.' }, 400);
      }

      user.status = status;
      await saveUser(DB, user);
      await safeNotice(env,user.email,{
      title:status==='active'
        ? 'Account Reactivated':'Account Suspended',
      message:status==='active'
        ? 'Your account has been reactivated.'
        : 'Your account has been suspended. Please contact support for assistance.',
      details:{
        'Account status':status==='active'
          ? 'Active':'Suspended',
        'Time (UTC)':new Date().toISOString()
      }
    });
    return json({ message: 'وضعیت کاربر تغییر کرد.' });
    }

    if (method === 'POST' && path === '/api/admin/missions') {
      const body = await readBody(req);
      if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

      const title = String(body.title || '').trim().slice(0, 150);
      const reward = Number(body.reward);
      const durationSeconds = Number(body.durationSeconds ?? 30);
      const videoUrl = body.videoUrl ? safeMissionLink(body.videoUrl) : '';

      if (!title || !isValidRewardAmount(body.reward) ||
          !missionDuration(durationSeconds) || videoUrl===null) {
        return json({ message: 'عنوان، پاداش یا زمان نامعتبر است.' }, 400);
      }

      const mission = {
        id: id('mission_'),
        title,
        description: String(body.description || '').slice(0, 1000),
        videoUrl,
        reward,
        durationSeconds,
        active: body.active !== false,
        createdAt: now()
      };

      await DB.prepare(
        'INSERT INTO missions (id,data_json) VALUES (?,?)'
      ).bind(mission.id, JSON.stringify(mission)).run();

      return json({ message: 'مأموریت ساخته شد.', mission }, 201);
    }

    let missionMatch = path.match(/^\/api\/admin\/missions\/([^/]+)$/);
    if (method === 'PATCH' && missionMatch) {
      const body = await readBody(req);
      if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

      const missionId = decodeURIComponent(missionMatch[1]);
      const row = await DB.prepare(
        'SELECT data_json FROM missions WHERE id=?'
      ).bind(missionId).first();

      if (!row) return json({ message: 'مأموریت پیدا نشد.' }, 404);

      const mission = parseJSON(row.data_json);
      if (body.title !== undefined) {
        mission.title = String(body.title).trim().slice(0, 150);
        if(!mission.title)return json({message:'عنوان، پاداش یا زمان نامعتبر است.'},400);
      }
      if (body.description !== undefined) {
        mission.description = String(body.description).slice(0, 1000);
      }
      if (body.videoUrl !== undefined) {
        const link=body.videoUrl?safeMissionLink(body.videoUrl):'';
        if(link===null)return json({message:'عنوان، پاداش یا زمان نامعتبر است.'},400);
        mission.videoUrl=link;
      }
      if (body.reward !== undefined) {
        const reward = Number(body.reward);
        if (!isValidRewardAmount(body.reward)) {
          return json({ message: 'مقدار پاداش نامعتبر است.' }, 400);
        }
        mission.reward = reward;
      }
      if (body.durationSeconds !== undefined) {
        const duration = Number(body.durationSeconds);
        if (!missionDuration(duration)) {
          return json({ message: 'زمان نامعتبر است.' }, 400);
        }
        mission.durationSeconds = duration;
      }
      if (body.active !== undefined) {
        if(typeof body.active!=='boolean')return json({message:'اطلاعات نامعتبر است.'},400);
        mission.active=body.active;
      }

      const changed=await DB.prepare(
        'UPDATE missions SET data_json=? WHERE id=? AND data_json=?'
      ).bind(JSON.stringify(mission), missionId,row.data_json).run();
      if(Number(changed.meta?.changes)!==1)return json({message:'اطلاعات به‌روز شد.'},409);

      return json({ message: 'مأموریت ویرایش شد.', mission });
    }

    if (method === 'GET' && path === '/api/admin/missions') {
      return json({ missions: await getMissions(DB) });
    }


    if (method === 'GET' && path === '/api/admin/deposits') {
      return json({ deposits: await getDeposits(DB) });
    }

    const depositMatch = path.match(/^\/api\/admin\/deposits\/([^/]+)\/review$/);
    if (method === 'POST' && depositMatch) {
      const body = await readBody(req);
      if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

      const depositId = decodeURIComponent(depositMatch[1]);
      const deposit = (await getDeposits(DB)).find(x => x.id === depositId);
      if (!deposit || deposit.status !== 'pending') {
        return json({ message: 'درخواست پیدا نشد یا قبلاً بررسی شده است.' }, 404);
      }

      const action = String(body.action || '');
      if (!['approve', 'reject'].includes(action)) {
        return json({ message: 'عملیات نامعتبر است.' }, 400);
      }

      if (action === 'reject') {
        deposit.status = 'rejected';
        deposit.reviewedAt = now();
        const result = await DB.prepare(
          "UPDATE deposits SET data_json=? WHERE id=? AND json_extract(data_json,'$.status')='pending'"
        ).bind(JSON.stringify(deposit), deposit.id).run();
        if (!result.meta || result.meta.changes !== 1) {
          return json({ message: 'این درخواست قبلاً بررسی شده است.' }, 409);
        }

await sendFinancialNotice(env,deposit.userId,'deposit',deposit.amount,'رد شد');
return json({ message: 'درخواست واریز رد شد.' });
      }

      if(env.VELTRIX_MANUAL_DEPOSITS_ENABLED!=='true'){
        return json({message:'دریافت USDT TRC20 هنوز فعال نشده است.'},409);
      }
      const amount = Number(deposit.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
        return json({ message: 'مبلغ درخواست نامعتبر است.' }, 400);
      }

      const user = await findUser(DB, deposit.userId);
      if (!user) return json({ message: 'کاربر پیدا نشد.' }, 404);

      // VELTRIX_INTEGER_MANUAL_DEPOSIT
      let amountUnits;

      try {
        amountUnits=Number(toUnits(deposit.amount));

        if(!Number.isSafeInteger(amountUnits) || amountUnits<=0){
          throw new Error('INVALID_DEPOSIT_AMOUNT');
        }
      } catch {
        return json({
          message:'مبلغ واریز نیازمند بررسی مالی است.'
        },409);
      }

      const eventId = 'deposit:' + deposit.id;
      deposit.status = 'approved';
      deposit.reviewedAt = now();

      const entry = {
        id: id('tx_'),
        eventId,
        userId: user.id,
        type: 'deposit_credit',
        amount,
        amountUnits,
        currency: 'USDT',
        note: 'تأیید درخواست واریز توسط مدیر',
        createdAt: now()
      };

      const result = await DB.batch([
        DB.prepare("UPDATE users SET balance_units=balance_units+?, balance=(balance_units+?)/1000000.0 WHERE id=? AND EXISTS(SELECT 1 FROM deposits WHERE id=? AND json_extract(data_json,'$.status')='pending') AND NOT EXISTS(SELECT 1 FROM ledger WHERE event_id=?)")
          .bind(amountUnits,amountUnits,user.id,deposit.id,eventId),
        DB.prepare("INSERT INTO ledger (id,event_id,user_id,data_json) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=?) AND EXISTS(SELECT 1 FROM deposits WHERE id=? AND json_extract(data_json,'$.status')='pending') AND NOT EXISTS(SELECT 1 FROM ledger WHERE event_id=?)")
          .bind(entry.id, eventId, user.id, JSON.stringify(entry), user.id, deposit.id, eventId),
        DB.prepare("UPDATE deposits SET data_json=? WHERE id=? AND json_extract(data_json,'$.status')='pending' AND EXISTS(SELECT 1 FROM ledger WHERE id=? AND event_id=? AND user_id=?)")
          .bind(JSON.stringify(deposit),deposit.id,entry.id,eventId,user.id)
      ]);

      if (!result[0].meta || result[0].meta.changes !== 1 ||
          !result[1].meta || result[1].meta.changes !== 1 ||
          !result[2].meta || result[2].meta.changes !== 1) {
        return json({ message: 'تأیید انجام نشد؛ درخواست احتمالاً قبلاً بررسی شده است.' }, 409);
      }


await sendFinancialNotice(env,deposit.userId,'deposit',deposit.amount,'تأیید شد و موجودی داخلی افزایش یافت');
return json({ message: 'واریز تأیید شد و موجودی داخلی کاربر افزایش یافت.' });
    }
    if (method === 'GET' && path === '/api/admin/withdrawals') {
      return json({ withdrawals: await getWithdrawals(DB) });
    }

    let withdrawalMatch = path.match(/^\/api\/admin\/withdrawals\/([^/]+)\/review$/);
    if (method === 'POST' && withdrawalMatch) {
      const body = await readBody(req);
      if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

      const withdrawalId = decodeURIComponent(withdrawalMatch[1]);
      const withdrawals = await getWithdrawals(DB);
      const withdrawal = withdrawals.find(x => x.id === withdrawalId);

      if (!withdrawal || withdrawal.status !== 'pending') {
        return json({ message: 'درخواست پیدا نشد یا قبلاً بررسی شده است.' }, 404);
      }

      const action = String(body.action || '');
      if (!['approve', 'reject'].includes(action)) {
        return json({ message: 'عملیات نامعتبر است.' }, 400);
      }

      const user = await findUser(DB, withdrawal.userId);
      if (!user) return json({ message: 'کاربر پیدا نشد.' }, 404);

      // VELTRIX_D1_PAYOUT_RESERVATION
      if(action==='approve'){
        try {
          const persisted=await DB.prepare(
            'SELECT id,user_id,data_json FROM withdrawals WHERE id=?'
          ).bind(withdrawal.id).first();
          await reserveApprovedWithdrawal(DB,persisted,isValidTronAddress);
        } catch(error) {
          console.error('VELTRIX_PAYOUT_RESERVATION_FAILED');
          return json({message:'درخواست برداشت نیازمند بررسی مالی است.'},409);
        }
        await sendFinancialNotice(env,user.id,'withdrawal',withdrawal.amount,
          'تأیید مدیر؛ انتقال واقعی هنوز انجام نشده');
        return json({
          message:'درخواست تأیید شد؛ انتقال واقعی باید جداگانه انجام شود.'
        });
      }

      withdrawal.status = 'rejected';
      withdrawal.reviewedAt = now();

      const statements = [];

    if (action === 'reject') {
      const amount = Number(withdrawal.amount);

      if (!Number.isFinite(amount) || amount <= 0) {
        return json({message:'مبلغ نامعتبر است.'},400);
      }

      // VELTRIX_INTEGER_REFUND
      let amountUnits;

      try {
        amountUnits=Number(toUnits(withdrawal.amount));

        if(
          !Number.isSafeInteger(amountUnits) ||
          amountUnits<=0 ||
          (
            withdrawal.amountUnits!==undefined &&
            withdrawal.amountUnits!==amountUnits
          )
        ){
          throw new Error('INVALID_REFUND_AMOUNT');
        }
      } catch {
        return json({
          message:'مبلغ برداشت نیازمند بررسی مالی است.'
        },409);
      }

      const eventId = `withdrawal-refund:${withdrawal.id}`;

      const entry = {
        id: id('tx_'),
        eventId,
        userId: user.id,
        type: 'withdrawal_refund',
        amount,
        amountUnits,
        currency: 'USDT',
        note: 'بازگشت مبلغ برداشت ردشده',
        createdAt: now()
      };

      statements.push(
        DB.prepare(
          `INSERT INTO ledger
           (id,event_id,user_id,data_json)
           SELECT ?,?,?,?
           WHERE EXISTS (
             SELECT 1 FROM withdrawals
             WHERE id=? AND user_id=?
             AND json_extract(data_json,'$.status')='pending'
             AND NOT EXISTS(SELECT 1 FROM blockchain_payout_jobs
               WHERE withdrawal_id=withdrawals.id)
           )`
        ).bind(
          entry.id,eventId,user.id,
          JSON.stringify(entry),
          withdrawal.id,user.id
        ),

        DB.prepare(
          `UPDATE users
           SET balance_units=balance_units+?,
               balance=(balance_units+?)/1000000.0
           WHERE id=?
           AND EXISTS (
             SELECT 1 FROM ledger
             WHERE id=? AND event_id=?
           )
           AND EXISTS (
             SELECT 1 FROM withdrawals
             WHERE id=? AND user_id=?
             AND json_extract(data_json,'$.status')='pending'
             AND NOT EXISTS(SELECT 1 FROM blockchain_payout_jobs
               WHERE withdrawal_id=withdrawals.id)
           )`
        ).bind(
          amountUnits,amountUnits,user.id,
          entry.id,eventId,withdrawal.id,user.id
        )
      );
    }

    statements.push(
      DB.prepare(
        `UPDATE withdrawals SET data_json=?
         WHERE id=?
         AND json_extract(data_json,'$.status')='pending'
             AND NOT EXISTS(SELECT 1 FROM blockchain_payout_jobs
               WHERE withdrawal_id=withdrawals.id)`
      ).bind(JSON.stringify(withdrawal),withdrawal.id)
    );

    const results = await DB.batch(statements);

    if (Number(results[results.length-1]?.meta?.changes || 0) !== 1) {
      return json({
        message:'درخواست قبلاً بررسی شده است.'
      },409);
    }

    await sendFinancialNotice(
 env,user.id,'withdrawal',withdrawal.amount,
 action==='approve'
 ? 'تأیید مدیر؛ انتقال واقعی هنوز انجام نشده'
 : 'رد شد و مبلغ به موجودی داخلی برگشت'
);
return json({
        message: action === 'approve'
          ? 'درخواست تأیید شد؛ انتقال واقعی باید جداگانه انجام شود.'
          : 'درخواست رد شد و مبلغ به موجودی داخلی برگشت.'
      });
    }

    if (method === 'GET' && path === '/api/admin/ledger') {
      const result = await DB.prepare(
        'SELECT data_json FROM ledger ORDER BY rowid DESC LIMIT 500'
      ).all();

      return json({
        ledger: (result.results || []).map(x => parseJSON(x.data_json))
      });
    }

    if (method === 'GET' && path === '/api/admin/settings') {
      return json({ settings: await getSettings(DB) });
    }

    if (method === 'PATCH' && path === '/api/admin/settings') {
      const body = await readBody(req);
      if (!body) return json({ message: 'اطلاعات نامعتبر است.' }, 400);

      const settings = await getSettings(DB);

      if (body.referralReward !== undefined) {
        const value = Number(body.referralReward);
        if (!isValidRewardAmount(body.referralReward,100)) {
          return json({ message: 'پاداش دعوت نامعتبر است.' }, 400);
        }
        settings.referralReward = value;
        await saveSetting(DB, 'referralReward', value);
      }

      const allowedSiteKeys = ["siteName","siteLogo","siteTitle","siteDescription","theme","primaryColor","fontFamily","fontSize","menuItems","menuIcons","siteTexts"];
      for (const key of allowedSiteKeys) {
        if (body[key] !== undefined) {
          const value = body[key];
          if (JSON.stringify(value).length > 20000) {
            return json({ message: "حجم تنظیمات بیش از حد مجاز است." }, 400);
          }
          await saveSetting(DB, key, value);
        }
      }

      if (body.missionDefaultReward !== undefined) {
        const value = Number(body.missionDefaultReward);
        if (!isValidRewardAmount(body.missionDefaultReward,100)) {
          return json({ message: 'پاداش پیش‌فرض مأموریت نامعتبر است.' }, 400);
        }
        settings.missionDefaultReward = value;
        await saveSetting(DB, 'missionDefaultReward', value);
      }

      return json({ message: 'تنظیمات ذخیره شد.', settings: await getSettings(DB) });
    }

    return json({ message: 'مسیر مدیریت پیدا نشد.' }, 404);
  }

  return json({ message: 'مسیر پیدا نشد.' }, 404);
}

export default {
  // VELTRIX_SCHEDULED_SCANNER
  async queue(batch, env, ctx) {

    for(const message of batch.messages){

      const b=message.body;

      const dry=
        env.VELTRIX_SCANNER_DRY_RUN==='true' &&
        env.VELTRIX_CHAIN_CREDIT_ENABLED==='false' &&
        env.VELTRIX_DEPOSITS_ENABLED==='false';

      const financial=
        env.VELTRIX_SCANNER_DRY_RUN==='false' &&
        env.VELTRIX_CHAIN_CREDIT_ENABLED==='true';

      const mode=dry?'dry':financial?'financial':null;

      if(
        env.VELTRIX_MAINTENANCE_MODE==='true' ||
        !mode ||
        b?.type!=='tron-catchup' ||
        b.mode!==mode ||
        !Number.isInteger(b.hops) ||
        b.hops<1 ||
        b.hops>3 ||
        !Number.isFinite(b.createdAt) ||
        Date.now()-b.createdAt<0 ||
        Date.now()-b.createdAt>(dry?300000:120000)
      ){
        message.ack();
        continue;
      }

      const result=await syncTronDeposits(env,dry ? 10 : 12);

      // VELTRIX_BOUNDED_BUSY_RECOVERY
      if(result.skipped && result.reason==='SCANNER_BUSY'){
        if(b.hops<3 && Date.now()-b.createdAt<(dry?295000:115000)){
          await env.TRON_SCAN_QUEUE.send({
            ...b,
            hops:b.hops+1
          },{delaySeconds:5});
        }
        message.ack();
        continue;
      }

      console.log(
        'VELTRIX queue scanner',
        JSON.stringify(result)
      );

      if((result.blocks>0 && result.more) && b.hops < 3){
        await env.TRON_SCAN_QUEUE.send({
          ...b,
          hops:b.hops+1
        });
      }

      message.ack();
    }
  },

  async scheduled(controller,env,ctx){
    if(controller.cron==='*/5 * * * *'){
      return runStabilityCheck(controller,env);
    }


    if(env.VELTRIX_MAINTENANCE_MODE==='true'){
      return;
    }

    const dry=
      env.VELTRIX_SCANNER_DRY_RUN==='true' &&
      env.VELTRIX_CHAIN_CREDIT_ENABLED==='false' &&
      env.VELTRIX_DEPOSITS_ENABLED==='false';

    const financial=
      env.VELTRIX_SCANNER_DRY_RUN==='false' &&
      env.VELTRIX_CHAIN_CREDIT_ENABLED==='true';

    if(!dry&&!financial)return;

    const result=await syncTronDeposits(env,dry ? 20 : 12);

    console.log(
      'VELTRIX scanner result',
      JSON.stringify(result)
    );

    const busy=result.skipped &&
      result.reason==='SCANNER_BUSY';

    if(busy || (result.blocks>0 && result.more)){
      await env.TRON_SCAN_QUEUE.send({
        type:'tron-catchup',
        mode:dry?'dry':'financial',
        hops:1,
        createdAt:Date.now()
      },busy?{delaySeconds:10}:{});
    }
  },

  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    const url = new URL(req.url);

    try {
      if(url.pathname==='/api/internal/tron-catchup'){
    return handleTronCatchup(req,env);
  }

  if (url.pathname.startsWith('/api/')) {

        // VELTRIX_MAINTENANCE_GUARD
        if(env.VELTRIX_MAINTENANCE_MODE==='true'){
          return json({
            maintenance:true,
            message:'سامانه موقتاً در حال به‌روزرسانی است.'
          },503);
        }

        const protectedPaths = [
  '/api/register',
  '/api/register/verify',
  '/api/login',
  '/api/password/forgot',
  '/api/password/reset',
  '/api/admin/gate',
  '/api/admin/login'
];

if (req.method === 'POST' &&
    (protectedPaths.includes(url.pathname) || url.pathname.startsWith('/api/passkey/'))) {
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  const result = await env.AUTH_LIMITER.limit({key: ip});
  if (!result.success) {
    return json({message:'درخواست بیش از حد؛ کمی صبر کنید.'},429);
  }
}
return await handleApi(req, env, ctx);
      }

      return await env.ASSETS.fetch(req);
    } catch (error) {
      console.error('Worker request failed:', error?.message || 'unknown error');
      return json({ message: 'خطای داخلی سرور رخ داد.' }, 500);
    }
  }
};


async function isValidTronAddress(address) {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) {
    return false;
  }

  const alphabet =
    '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

  let n = 0n;

  for (const c of address) {
    n = n * 58n + BigInt(alphabet.indexOf(c));
  }

  let hex = n.toString(16);
  if (hex.length % 2) hex = '0' + hex;

  const bytes = Uint8Array.from(
    hex.match(/../g).map(x => parseInt(x, 16))
  );

  if (bytes.length !== 25 || bytes[0] !== 0x41) {
    return false;
  }

  const first = await crypto.subtle.digest(
    'SHA-256', bytes.slice(0, 21)
  );

  const second = new Uint8Array(
    await crypto.subtle.digest('SHA-256', first)
  );

  return bytes.slice(21).every(
    (b, i) => b === second[i]
  );
}


function isValidRewardAmount(value,max=null){
  try{
    if(typeof value!=='number' && typeof value!=='string'){
      return false;
    }
    const units=toUnits(value);
    if(units<=0n)return false;
    if(max!==null && units>toUnits(max))return false;
    return toUnits(Number(value))===units;
  }catch{
    return false;
  }
}
