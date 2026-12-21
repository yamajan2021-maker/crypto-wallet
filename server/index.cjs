'use strict';
require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

const useBrevo = process.env.MAIL_PROVIDER === 'brevo';
const mailFrom = useBrevo
  ? `"VELTRIX WALLET" <${process.env.BREVO_FROM}>`
  : process.env.GMAIL_USER;

const mailer = nodemailer.createTransport(useBrevo ? {
  host: process.env.BREVO_SMTP_HOST,
  port: Number(process.env.BREVO_SMTP_PORT || 465),
  secure: true,
  auth: {
    user: process.env.BREVO_SMTP_USER,
    pass: process.env.BREVO_SMTP_KEY
  }
} : {
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '')
  }
});

// کدهای بازیابی رمز در SQLite ذخیره می‌شوند.
let adminTokenVersion = crypto.randomInt(1, 2147483647);


const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ADMIN_GATE_PASSWORD = process.env.ADMIN_GATE_PASSWORD || '';
const USERS_FILE = path.join(__dirname, 'users.json');
const DATA_FILE = path.join(__dirname, 'exchange-data.json');

const { DatabaseSync } = require('node:sqlite');


let withdrawalDb;

function readSqlWithdrawals() {
 return withdrawalDb.prepare(
   'SELECT payload_json FROM withdrawals ORDER BY created_at DESC'
 ).all().map(r => JSON.parse(r.payload_json));
}

function writeSqlWithdrawal(w) {
 withdrawalDb.prepare(`
   INSERT INTO withdrawals(
     id,user_id,amount,address,network,status,txid,
     payload_json,created_at,updated_at
   ) VALUES(?,?,?,?,?,?,?,?,?,?)
   ON CONFLICT(id) DO UPDATE SET
     status=excluded.status,
     txid=COALESCE(excluded.txid,withdrawals.txid),
     payload_json=excluded.payload_json,
     updated_at=excluded.updated_at
 `).run(
   w.id,w.userId,Number(w.amount),w.address,w.network,
   w.status||'pending',w.txid||null,JSON.stringify(w),
   w.createdAt||null,w.updatedAt||w.reviewedAt||null
 );
}

const DB_FILE = path.join(__dirname, 'database', 'exchange.sqlite');
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

const db = new DatabaseSync(DB_FILE);
withdrawalDb = db;
db.exec(`
 CREATE TABLE IF NOT EXISTS withdrawals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  amount REAL NOT NULL,
  address TEXT NOT NULL,
  network TEXT NOT NULL,
  status TEXT NOT NULL,
  txid TEXT,
  payload_json TEXT NOT NULL,
  created_at TEXT,
  updated_at TEXT
 );
 CREATE UNIQUE INDEX IF NOT EXISTS withdrawals_txid_unique
 ON withdrawals(txid)
 WHERE txid IS NOT NULL AND txid <> '';
`);

const { setup: setupChainCredit } = require('./chain-credit.cjs');
const { scan: scanTronDeposits } = require('./tron-scanner.cjs');
setupChainCredit(db);
db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA journal_mode = WAL;');

const requiredTables = ['users', 'wallets', 'trades'];
const existingTables = new Set(
  db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x => x.name)
);
const missingTables = requiredTables.filter(x => !existingTables.has(x));

if (missingTables.length) {
  throw new Error('جدول‌های ضروری SQLite پیدا نشدند: ' + missingTables.join(', '));
}

console.log('اتصال SQLite برقرار شد؛ جدول‌های ضروری بررسی شدند.');
db.exec(`
  CREATE TABLE IF NOT EXISTS pending_registrations (
    email TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    referral_code TEXT DEFAULT '',
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS password_reset_codes (
    email TEXT PRIMARY KEY,
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
`);



if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('JWT_SECRET باید حداقل ۳۲ حرف باشد.');
  process.exit(1);
}
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_GATE_PASSWORD) {
  console.error('تنظیمات مدیر در فایل .env ناقص است.');
  process.exit(1);
}

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: ['http://localhost:5173', 'http://127.0.0.1:5173'] }));
app.use(express.json({ limit: '1mb' }));

const PRIVATE_KYC_DIR = path.join(__dirname, 'private-uploads', 'kyc');
fs.mkdirSync(PRIVATE_KYC_DIR, { recursive: true, mode: 0o700 });
try { fs.chmodSync(path.dirname(PRIVATE_KYC_DIR), 0o700); fs.chmodSync(PRIVATE_KYC_DIR, 0o700); } catch (_) {}

const kycUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, PRIVATE_KYC_DIR),
    filename: (req, file, cb) => {
      const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[file.mimetype];
      cb(null, file.fieldname + '-' + crypto.randomBytes(16).toString('hex') + ext);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 3, fields: 3 },
  fileFilter: (req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return cb(new Error('فقط عکس JPG، PNG یا WebP پذیرفته می‌شود.'));
    }
    cb(null, true);
  }
}).fields([
  { name: 'selfie', maxCount: 1 },
  { name: 'documentFront', maxCount: 1 },
  { name: 'documentBack', maxCount: 1 }
]);


const authLimiter = rateLimit({ windowMs: 900000, limit: 30 });
const adminLimiter = rateLimit({ windowMs: 900000, limit: 20 });

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error('فایل ' + path.basename(file) + ' خراب است؛ سرور برای محافظت از اطلاعات متوقف شد: ' + error.message);
  }
}
function writeJson(file, value) {
  const temp = file + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(temp, file);
}
function id(prefix = '') {
  return prefix + crypto.randomBytes(9).toString('hex');
}
function now() {
  return new Date().toISOString();
}
function cleanUser(u) {
  const { password, passwordHash, ...safe } = u;
  return safe;
}
function initialData() {
  return {
    missions: [],
    withdrawals: [],
    deposits: [],
    ledger: [],
    kycSubmissions: [],
    settings: { referralReward: 2, missionDefaultReward: 2, currency: 'USDT' }
  };
}

function readUsersFromSqlite() {
  const rows = db.prepare('SELECT id, user_data FROM users').all();
  const walletRows = db.prepare('SELECT user_id, asset, available, locked FROM wallets').all();
  const walletMap = new Map();

  for (const row of walletRows) {
    if (!walletMap.has(row.user_id)) walletMap.set(row.user_id, {});
    walletMap.get(row.user_id)[row.asset] = {
      available: Number(row.available || 0),
      locked: Number(row.locked || 0)
    };
  }

  return rows.map(row => {
    let user;
    try {
      user = JSON.parse(row.user_data);
    } catch (_) {
      throw new Error('اطلاعات کاربر در SQLite خراب است: ' + row.id);
    }
    if (!user || typeof user !== 'object' || user.id !== row.id) {
      throw new Error('شناسه کاربر در SQLite نامعتبر است: ' + row.id);
    }
    const savedWallets = walletMap.get(row.id);
    if (savedWallets && Object.keys(savedWallets).length) {
      user.wallets = savedWallets;
    }
    return user;
  });
}

const sqliteUserCount = Number(db.prepare('SELECT COUNT(*) AS n FROM users').get().n);
let rawUsers = readJson(USERS_FILE, []);
let users = sqliteUserCount > 0
  ? readUsersFromSqlite()
  : (Array.isArray(rawUsers) ? rawUsers : (Array.isArray(rawUsers.users) ? rawUsers.users : []));
let data = Object.assign(initialData(), readJson(DATA_FILE, {}));

if (!Array.isArray(data.missions)) data.missions = [];
if (!Array.isArray(data.withdrawals)) data.withdrawals = [];
if (!Array.isArray(data.deposits)) data.deposits = [];
if (!Array.isArray(data.ledger)) data.ledger = [];
if (!Array.isArray(data.kycSubmissions)) data.kycSubmissions = [];

function saveUsers() {
  db.exec('BEGIN IMMEDIATE');
  try {
    const saveUser = db.prepare(
      'INSERT INTO users (id, user_data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET user_data = excluded.user_data'
    );
    const deleteWallets = db.prepare('DELETE FROM wallets WHERE user_id = ?');
    const saveWallet = db.prepare(
      'INSERT INTO wallets (user_id, asset, available, locked) VALUES (?, ?, ?, ?)'
    );

    for (const user of users) {
      if (!user || !user.id) throw new Error('شناسه کاربر نامعتبر است.');
      saveUser.run(String(user.id), JSON.stringify(user));
      deleteWallets.run(String(user.id));

      const wallets = user.wallets && typeof user.wallets === 'object' ? user.wallets : {};
      for (const [asset, wallet] of Object.entries(wallets)) {
        const available = Number(wallet && wallet.available || 0);
        const locked = Number(wallet && wallet.locked || 0);
        if (!Number.isFinite(available) || !Number.isFinite(locked) || available < 0 || locked < 0) {
          throw new Error('موجودی کیف پول نامعتبر است.');
        }
        saveWallet.run(String(user.id), String(asset), available, locked);
      }
    }

    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw error;
  }

  try {
    writeJson(USERS_FILE, users);
  } catch (error) {
    console.error('هشدار: نسخه JSON به‌روزرسانی نشد؛ SQLite ذخیره شده است:', error.message);
  }
}
function saveData() {
  writeJson(DATA_FILE, data);
}

if (sqliteUserCount === 0 && users.length > 0) {
  console.log('انتقال اولیه کاربران از JSON به SQLite آغاز شد.');
  saveUsers();
  console.log('انتقال اولیه کاربران به SQLite تکمیل شد.');
}
function makeToken(payload, expiresIn) {
  return jwt.sign(payload, JWT_SECRET, {
    expiresIn,
    issuer: 'crypto-wallet-api'
  });
}
function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET, { issuer: 'crypto-wallet-api' });
}
function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}
function userAuth(req, res, next) {
  try {
    const p = verifyToken(bearer(req));
    if (p.role !== 'user') throw new Error();
    const u = users.find(x => x.id === p.sub);
    if (!u || u.status === 'blocked') {
      return res.status(403).json({ message: 'حساب شما مسدود است.' });
    }
    if (Number(p.ver || 0) !== Number(u.tokenVersion || 0)) {
      return res.status(401).json({ message: 'نشست شما منقضی شده است. دوباره وارد شوید.' });
    }
    req.user = u;
    next();
  } catch {
    return res.status(401).json({ message: 'ابتدا وارد حساب شوید.' });
  }
}
function adminAuth(req, res, next) {
  try {
    const p = verifyToken(bearer(req));
    if (p.role !== 'admin' || Number(p.ver) !== adminTokenVersion) throw new Error();
    next();
  } catch {
    return res.status(401).json({ message: 'ورود مدیر لازم است.' });
  }
}
function addLedger(userId, type, amount, note, eventId) {
  if (data.ledger.some(x => x.eventId === eventId)) return false;
  const u = users.find(x => x.id === userId);
  if (!u) return false;
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) throw new Error('مبلغ نامعتبر است.');
  u.balance = Number((Number(u.balance || 0) + n).toFixed(8));
  if (!u.wallets || typeof u.wallets !== 'object') u.wallets = {};
  if (!u.wallets.USDT) u.wallets.USDT = { available: Number(u.balance || 0) - n, locked: 0 };
  u.wallets.USDT.available = Number((Number(u.wallets.USDT.available || 0) + n).toFixed(8));
  u.wallets.USDT.locked = Number(u.wallets.USDT.locked || 0);
  data.ledger.unshift({
    id: id('tx_'), eventId, userId, type,
    amount: n, currency: 'USDT', note, createdAt: now()
  });
  saveUsers();
  saveData();
  return true;
}
function publicUser(u) {
  return {
    ...cleanUser(u),
    balance: Number(u.balance || 0),
    kycStatus: u.kycStatus || 'not_verified',
    status: u.status || 'active'
  };
}
function requireVerified(req, res, next) {
  if (req.user.kycStatus !== 'verified') {
    return res.status(403).json({ message: 'ابتدا احراز هویت شوید.' });
  }
  next();
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'crypto-wallet-api', time: now() });
});
const marketCache = new Map();

app.get('/api/market/coins', async (req, res) => {
  try {
    const page = Math.max(1, Math.min(1000, Number.parseInt(req.query.page, 10) || 1));
    const perPage = Math.max(1, Math.min(100, Number.parseInt(req.query.per_page, 10) || 100));
    const cacheKey = page + ':' + perPage;
    const cached = marketCache.get(cacheKey);

    if (cached && Date.now() - cached.time < 30000) {
      return res.json(cached.data);
    }

    const params = new URLSearchParams({
      vs_currency: 'usd',
      order: 'market_cap_desc',
      per_page: String(perPage),
      page: String(page),
      sparkline: 'false'
    });

    const headers = { accept: 'application/json' };
    if (process.env.COINGECKO_API_KEY) {
      headers['x-cg-demo-api-key'] = process.env.COINGECKO_API_KEY;
    }

    const response = await fetch(
      'https://api.coingecko.com/api/v3/coins/markets?' + params.toString(),
      { headers, signal: AbortSignal.timeout(15000) }
    );

    if (!response.ok) {
      console.error('CoinGecko status:', response.status);
      return res.status(502).json({ message: 'دریافت قیمت‌ها از CoinGecko ناموفق بود. لطفاً کمی بعد دوباره تلاش کنید.' });
    }

    const coins = await response.json();
    if (!Array.isArray(coins)) {
      return res.status(502).json({ message: 'پاسخ بازار معتبر نیست.' });
    }

    const result = { coins, page, per_page: perPage };
    marketCache.set(cacheKey, { time: Date.now(), data: result });
    res.json(result);
  } catch (error) {
    console.error('Market API error:', error.message);
    res.status(502).json({ message: 'ارتباط با بازار ارزها برقرار نشد.' });
  }
});


app.post('/api/register', authLimiter, async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const referralCode = String(req.body?.referralCode || '').trim().toUpperCase();

    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ message: 'نام، ایمیل معتبر و رمز حداقل ۸ حرفی وارد کنید.' });
    }

    if (users.some(u => String(u.email).toLowerCase() === email)) {
      return res.status(409).json({ message: 'این ایمیل قبلاً ثبت شده است.' });
    }

    const referrer = referralCode ? users.find(u => u.referralCode === referralCode) : null;
    if (referralCode && (!referrer || referrer.email === email)) {
      return res.status(400).json({ message: 'کد دعوت معتبر نیست.' });
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    const passwordHash = await bcrypt.hash(password, 12);

    db.prepare(`
      INSERT INTO pending_registrations
      (email, name, password_hash, referral_code, code_hash, expires_at, attempts, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?)
      ON CONFLICT(email) DO UPDATE SET
      name=excluded.name,
      password_hash=excluded.password_hash,
      referral_code=excluded.referral_code,
      code_hash=excluded.code_hash,
      expires_at=excluded.expires_at,
      attempts=0,
      created_at=excluded.created_at
    `).run(email, name, passwordHash, referralCode, codeHash, Date.now() + 10 * 60 * 1000, Date.now());

    try {
      await mailer.sendMail({
        from: mailFrom,
        to: email,
        subject: 'کد تأیید ثبت‌نام CRYPTO WALLET',
        text: 'کد تأیید ثبت‌نام شما: ' + code + '\nاین کد تا ۱۰ دقیقه اعتبار دارد. اگر شما درخواست نداده‌اید، این پیام را نادیده بگیرید.'
      });
    } catch (mailError) {
      db.prepare('DELETE FROM pending_registrations WHERE email = ?').run(email);
      console.error('Registration email failed:', mailError.message);
      return res.status(503).json({ message: 'ارسال ایمیل انجام نشد. تنظیمات Gmail را بررسی کنید.' });
    }

    res.status(200).json({ message: 'کد تأیید به ایمیل شما ارسال شد. کد شش‌رقمی را وارد کنید.' });
  } catch (e) {
    console.error('Registration start error:', e);
    res.status(500).json({ message: 'خطای سرور در شروع ثبت‌نام.' });
  }
});

app.post('/api/register/verify', authLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ message: 'ایمیل معتبر و کد شش‌رقمی وارد کنید.' });
    }

    const record = db.prepare('SELECT * FROM pending_registrations WHERE email = ?').get(email);
    if (!record || Date.now() > record.expires_at) {
      db.prepare('DELETE FROM pending_registrations WHERE email = ?').run(email);
      return res.status(400).json({ message: 'کد نامعتبر یا منقضی شده است. دوباره ثبت‌نام کنید.' });
    }

    if (record.attempts >= 5) {
      db.prepare('DELETE FROM pending_registrations WHERE email = ?').run(email);
      return res.status(429).json({ message: 'تعداد تلاش‌ها تمام شد. دوباره ثبت‌نام کنید.' });
    }

    const submittedHash = crypto.createHash('sha256').update(code).digest();
    const storedHash = Buffer.from(record.code_hash, 'hex');
    const validCode = storedHash.length === submittedHash.length &&
      crypto.timingSafeEqual(storedHash, submittedHash);

    if (!validCode) {
      const attempts = record.attempts + 1;
      db.prepare('UPDATE pending_registrations SET attempts = ? WHERE email = ?').run(attempts, email);
      if (attempts >= 5) {
        db.prepare('DELETE FROM pending_registrations WHERE email = ?').run(email);
      }
      return res.status(400).json({ message: 'کد تأیید اشتباه است.' });
    }

    if (users.some(u => String(u.email).toLowerCase() === email)) {
      db.prepare('DELETE FROM pending_registrations WHERE email = ?').run(email);
      return res.status(409).json({ message: 'این ایمیل قبلاً ثبت شده است.' });
    }

    const referrer = record.referral_code
      ? users.find(u => u.referralCode === record.referral_code)
      : null;

    if (record.referral_code && !referrer) {
      return res.status(400).json({ message: 'کد دعوت دیگر معتبر نیست. دوباره ثبت‌نام کنید.' });
    }

    const u = {
      id: id('usr_'),
      name: record.name,
      email,
      passwordHash: record.password_hash,
      referralCode: crypto.randomBytes(4).toString('hex').toUpperCase(),
      referredBy: referrer ? referrer.id : null,
      balance: 0,
      status: 'active',
      kycStatus: 'not_verified',
      profilePhoto: '',
      createdAt: now()
    };

    db.exec('BEGIN IMMEDIATE');
    try {
      const currentPending = db.prepare(
        'SELECT email FROM pending_registrations WHERE email = ?'
      ).get(email);

      if (!currentPending) {
        throw new Error('درخواست ثبت‌نام قبلاً مصرف شده است.');
      }

      const inserted = db.prepare(
        'INSERT INTO users (id, user_data) VALUES (?, ?)'
      ).run(String(u.id), JSON.stringify(u));

      if (Number(inserted.changes) !== 1) {
        throw new Error('ثبت کاربر در SQLite انجام نشد.');
      }

      const deleted = db.prepare(
        'DELETE FROM pending_registrations WHERE email = ?'
      ).run(email);

      if (Number(deleted.changes) !== 1) {
        throw new Error('درخواست ثبت‌نام حذف نشد.');
      }

      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch (_) {}
      throw error;
    }

    users.push(u);

    try {
      writeJson(USERS_FILE, users);
    } catch (error) {
      console.error('هشدار: نسخه JSON ثبت‌نام به‌روزرسانی نشد؛ SQLite ذخیره شده است:', error.message);
    }

    const token = makeToken({ sub: u.id, role: 'user', ver: Number(u.tokenVersion || 0) }, '7d');
    res.status(201).json({
      message: 'ایمیل تأیید شد و ثبت‌نام موفق بود.',
      token,
      user: publicUser(u)
    });
  } catch (e) {
    console.error('Registration verification error:', e);
    res.status(500).json({ message: 'خطای سرور هنگام تأیید ایمیل.' });
  }
});

app.post('/api/password/forgot', authLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'ایمیل معتبر وارد کنید.' });
    }

    const u = users.find(x => String(x.email).toLowerCase() === email);

    if (u) {
      const code = String(crypto.randomInt(100000, 1000000));
      const codeHash = crypto.createHash('sha256').update(code).digest('hex');
      const createdAt = Date.now();

      db.prepare(`
        INSERT INTO password_reset_codes
          (email, code_hash, expires_at, attempts, created_at)
        VALUES (?, ?, ?, 0, ?)
        ON CONFLICT(email) DO UPDATE SET
          code_hash = excluded.code_hash,
          expires_at = excluded.expires_at,
          attempts = 0,
          created_at = excluded.created_at
      `).run(email, codeHash, createdAt + 10 * 60 * 1000, createdAt);

      try {
        await mailer.sendMail({
          from: mailFrom,
          to: email,
          subject: 'کد بازیابی رمز عبور VELTRIX WALLET',
          text: 'کد بازیابی شما: ' + code +
            '\nاین کد تا ۱۰ دقیقه اعتبار دارد. اگر شما درخواست نداده‌اید، این پیام را نادیده بگیرید.'
        });
      } catch (mailError) {
        db.prepare('DELETE FROM password_reset_codes WHERE email = ?').run(email);
        console.error('Password reset email failed:', mailError.message);
        return res.status(503).json({
          message: 'ارسال ایمیل انجام نشد. تنظیمات Gmail را بررسی کنید.'
        });
      }
    }

    res.json({
      message: 'اگر این ایمیل در سیستم ثبت شده باشد، کد بازیابی ارسال می‌شود.'
    });
  } catch (e) {
    console.error('Forgot password error:', e.message);
    res.status(500).json({ message: 'خطای سرور.' });
  }
});

app.post('/api/password/reset', authLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^\d{6}$/.test(code) ||
      newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72
    ) {
      return res.status(400).json({
        message: 'ایمیل، کد شش‌رقمی و رمز حداقل ۸ کاراکتری با حداکثر ۷۲ بایت وارد کنید.'
      });
    }

    const record = db.prepare(
      'SELECT * FROM password_reset_codes WHERE email = ?'
    ).get(email);

    if (!record || Date.now() > Number(record.expires_at)) {
      db.prepare('DELETE FROM password_reset_codes WHERE email = ?').run(email);
      return res.status(400).json({
        message: 'کد نامعتبر یا منقضی شده است. دوباره درخواست کد کنید.'
      });
    }

    if (Number(record.attempts) >= 5) {
      db.prepare('DELETE FROM password_reset_codes WHERE email = ?').run(email);
      return res.status(429).json({
        message: 'تعداد تلاش‌ها تمام شد. دوباره درخواست کد کنید.'
      });
    }

    const submittedHash = crypto.createHash('sha256').update(code).digest();
    const storedHash = Buffer.from(record.code_hash, 'hex');
    const validCode = storedHash.length === submittedHash.length &&
      crypto.timingSafeEqual(storedHash, submittedHash);

    if (!validCode) {
      const attempts = Number(record.attempts) + 1;

      if (attempts >= 5) {
        db.prepare('DELETE FROM password_reset_codes WHERE email = ?').run(email);
      } else {
        db.prepare(
          'UPDATE password_reset_codes SET attempts = ? WHERE email = ?'
        ).run(attempts, email);
      }

      return res.status(400).json({
        message: 'کد تأیید اشتباه است.'
      });
    }

    const u = users.find(x => String(x.email).toLowerCase() === email);

    if (!u) {
      db.prepare('DELETE FROM password_reset_codes WHERE email = ?').run(email);
      return res.status(400).json({
        message: 'درخواست بازیابی معتبر نیست.'
      });
    }

    const updatedUser = {
      ...u,
      passwordHash: await bcrypt.hash(newPassword, 12),
      tokenVersion: Number(u.tokenVersion || 0) + 1
    };

    db.exec('BEGIN IMMEDIATE');
    try {
      const saved = db.prepare(
        'UPDATE users SET user_data = ? WHERE id = ?'
      ).run(JSON.stringify(updatedUser), String(u.id));

      if (Number(saved.changes) !== 1) {
        throw new Error('ذخیره کاربر در SQLite انجام نشد.');
      }

      const consumed = db.prepare(
        'DELETE FROM password_reset_codes WHERE email = ?'
      ).run(email);

      if (Number(consumed.changes) !== 1) {
        throw new Error('کد بازیابی قبلاً مصرف شده یا معتبر نیست.');
      }

      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch (_) {}
      throw error;
    }

    Object.assign(u, updatedUser);

    try {
      writeJson(USERS_FILE, users);
    } catch (error) {
      console.error('هشدار: نسخه JSON به‌روزرسانی نشد؛ SQLite ذخیره شده است:', error.message);
    }

    res.json({
      message: 'رمز عبور تغییر کرد. نشست‌های قبلی باطل شدند؛ اکنون دوباره وارد شوید.'
    });
  } catch (e) {
    console.error('Password reset error:', e.message);
    res.status(500).json({ message: 'خطای سرور.' });
  }
});

app.post('/api/login', authLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    const u = users.find(x => String(x.email).toLowerCase() === email);

    if (!u || !await bcrypt.compare(password, u.passwordHash || '')) {
      return res.status(401).json({ message: 'ایمیل یا رمز اشتباه است.' });
    }

    if (u.status === 'blocked') {
      return res.status(403).json({ message: 'حساب شما مسدود است.' });
    }

    const token = makeToken({ sub: u.id, role: 'user', ver: Number(u.tokenVersion || 0) }, '7d');

    res.json({
      message: 'ورود موفق بود.',
      token,
      user: publicUser(u)
    });
  } catch (e) {
    res.status(500).json({ message: 'خطای سرور.' });
  }
});

app.get('/api/me', userAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

app.post('/api/password/change', userAuth, authLimiter, async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (newPassword.length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
      return res.status(400).json({ message: 'رمز جدید باید حداقل ۸ کاراکتر و حداکثر ۷۲ بایت باشد.' });
    }

    if (!await bcrypt.compare(currentPassword, req.user.passwordHash || '')) {
      return res.status(400).json({ message: 'رمز فعلی اشتباه است.' });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({ message: 'رمز جدید باید با رمز فعلی متفاوت باشد.' });
    }

    req.user.passwordHash = await bcrypt.hash(newPassword, 12);
    req.user.tokenVersion = Number(req.user.tokenVersion || 0) + 1;
    saveUsers();

    res.json({ message: 'رمز عبور تغییر کرد. لطفاً دوباره وارد شوید.' });
  } catch (e) {
    console.error('Change password error:', e.message);
    res.status(500).json({ message: 'خطای سرور هنگام تغییر رمز.' });
  }
});

app.put('/api/profile', userAuth, (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const photo = String(req.body?.profilePhoto || '').slice(0, 500000);
  const theme = String(req.body?.theme || '');
  if (theme === 'dark' || theme === 'light') req.user.theme = theme;

  if (name.length >= 2) req.user.name = name;
  if (photo) req.user.profilePhoto = photo;

  saveUsers();

  res.json({
    message: 'پروفایل به‌روز شد.',
    user: publicUser(req.user)
  });
});

function removeKycUploads(files) {
  for (const list of Object.values(files || {})) {
    for (const file of list || []) {
      try { fs.unlinkSync(file.path); } catch (_) {}
    }
  }
}

function detectKycImage(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { ext: '.jpg' };
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return { ext: '.png' };
  if (buffer.length >= 12 && buffer.toString('ascii',0,4) === 'RIFF' && buffer.toString('ascii',8,12) === 'WEBP') return { ext: '.webp' };
  return null;
}

app.post('/api/kyc', userAuth, (req,res,next) => {
  kycUpload(req,res,err => {
    if (err) {
      removeKycUploads(req.files);
      return res.status(400).json({message:err.code==='LIMIT_FILE_SIZE'?'حجم هر عکس نباید بیشتر از ۵ مگابایت باشد.':(err.message||'آپلود عکس ناموفق بود.')});
    }
    next();
  });
}, (req,res) => {
  const fullName=String(req.body?.fullName||'').trim().slice(0,120);
  const country=String(req.body?.country||'').trim().slice(0,80);
  const documentNumber=String(req.body?.documentNumber||'').trim().slice(0,80);
  const required=['selfie','documentFront','documentBack'];

  if(fullName.length<3||!country||!documentNumber||required.some(k=>!req.files?.[k]?.[0])){
    removeKycUploads(req.files);
    return res.status(400).json({message:'نام، کشور، شماره سند و هر سه عکس الزامی است.'});
  }

  const existing=data.kycSubmissions.find(x=>x.userId===req.user.id&&x.status==='pending');
  if(existing){
    removeKycUploads(req.files);
    return res.status(409).json({message:'درخواست شما در حال بررسی است.'});
  }

  const photos={};
  try {
    for(const kind of required){
      const file=req.files[kind][0];
      const signature=detectKycImage(fs.readFileSync(file.path).subarray(0,12));
      if(!signature) throw new Error('یکی از فایل‌ها عکس معتبر JPG، PNG یا WebP نیست.');
      const expectedPath=file.path.replace(/\.(jpg|png|webp)$/i,signature.ext);
      if(expectedPath!==file.path) fs.renameSync(file.path,expectedPath);
      photos[kind]=path.basename(expectedPath);
    }
  } catch(error) {
    removeKycUploads(req.files);
    for(const name of Object.values(photos)){try{fs.unlinkSync(path.join(PRIVATE_KYC_DIR,name));}catch(_){}}
    return res.status(400).json({message:error.message||'بررسی عکس‌ها ناموفق بود.'});
  }

  const sub={id:id('kyc_'),userId:req.user.id,fullName,country,documentNumber,photos,status:'pending',createdAt:now()};
  data.kycSubmissions.unshift(sub);
  req.user.kycStatus='pending';
  saveUsers();
  saveData();
  return res.status(201).json({message:'درخواست احراز هویت همراه با سه عکس ثبت شد.',status:'pending'});
});

app.get('/api/wallet', userAuth, (req, res) => {
  const wallets = req.user.wallets || {};
  const assets = {};
  for (const coin of ['USDT', 'BTC', 'ETH', 'SOL']) {
    const w = wallets[coin] || {};
    assets[coin] = {
      available: Number(w.available ?? (coin === 'USDT' ? req.user.balance ?? 0 : 0)),
      locked: Number(w.locked || 0)
    };
  }
  res.json({
    balance: assets.USDT.available,
    currency: 'USDT',
    wallets: assets,
    deposits: db.prepare("SELECT id, tx_hash, amount_raw, decimals, network, status, detected_at FROM blockchain_deposits WHERE user_id = ? ORDER BY detected_at DESC").all(req.user.id).map(d => ({
      id: d.id, amount: Number(d.amount_raw) / (10 ** Number(d.decimals)),
      method: 'واریز بلاکچینی', network: d.network,
      reference: d.tx_hash, status: d.status,
      source: 'blockchain', createdAt: new Date(d.detected_at).toISOString()
    })),
    notice: 'واریزهای واقعی TRC20 پس از تأیید شبکه نمایش داده می‌شوند.'
  });
});

app.get('/api/wallet/receive-address', userAuth, async (req, res) => {
  const xpub = String(process.env.VELTRIX_TRON_XPUB || '').trim();

  if (!xpub) {
    return res.status(503).json({
      available: false,
      message: 'دریافت USDT TRC20 هنوز فعال نشده است.'
    });
  }

  try {
    const { deriveTronAddress } = await import('./hd-wallet/index.js');

    db.exec('BEGIN IMMEDIATE');

    try {
      const existing = db.prepare(
        'SELECT address FROM receive_addresses WHERE user_id = ? AND asset = ? AND network = ?'
      ).get(req.user.id, 'USDT', 'TRC20');

      if (existing) {
        db.exec('COMMIT');
        return res.json({
          available: true,
          asset: 'USDT',
          network: 'TRC20',
          address: existing.address
        });
      }

      const row = db.prepare(
        'SELECT MAX(derivation_index) AS max_index FROM receive_addresses'
      ).get();

      const index = Number(row.max_index ?? -1) + 1;
      const address = deriveTronAddress(xpub, index);

      db.prepare(
        'INSERT INTO receive_addresses (user_id, asset, network, address, derivation_index, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(req.user.id, 'USDT', 'TRC20', address, index, Date.now());

      db.exec('COMMIT');

      return res.json({
        available: true,
        asset: 'USDT',
        network: 'TRC20',
        address
      });
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch (_) {}
      throw error;
    }
  } catch (error) {
    console.error('Receive address error:', error.message);
    return res.status(503).json({
      available: false,
      message: 'فعلاً امکان ایجاد آدرس دریافت وجود ندارد.'
    });
  }
});

app.get('/api/history', userAuth, (req, res) => {
  res.json({
    transactions: data.ledger
      .filter(x => x.userId === req.user.id)
      .slice(0, 100)
  });
});

app.get('/api/referral', userAuth, (req, res) => {
  const invited = users.filter(x => x.referredBy === req.user.id).length;

  res.json({
    referralCode: req.user.referralCode,
    invited,
    reward: Number(data.settings.referralReward || 2),
    currency: 'USDT',
    note: 'پاداش پس از تأیید احراز هویت کاربر دعوت‌شده پرداخت می‌شود.'
  });
});

app.get('/api/missions', userAuth, (req, res) => {
  const missions = data.missions
    .filter(m => m.active)
    .map(m => ({
      id: m.id,
      title: m.title,
      description: m.description,
      videoUrl: m.videoUrl,
      reward: m.reward,
      durationSeconds: m.durationSeconds,
      completed: data.ledger.some(
        x => x.eventId === `mission:${m.id}:${req.user.id}`
      )
    }));

  res.json({ missions });
});

app.post('/api/missions/:id/start', userAuth, (req, res) => {
  const m = data.missions.find(
    x => x.id === req.params.id && x.active
  );

  if (!m) {
    return res.status(404).json({ message: 'مأموریت پیدا نشد.' });
  }

  if (data.ledger.some(
    x => x.eventId === `mission:${m.id}:${req.user.id}`
  )) {
    return res.status(409).json({ message: 'این مأموریت قبلاً تکمیل شده است.' });
  }

  const startId = id('start_');

  req.user.missionStarts = req.user.missionStarts || {};
  req.user.missionStarts[m.id] = {
    startId,
    startedAt: Date.now()
  };

  saveUsers();

  res.json({
    startId,
    durationSeconds: m.durationSeconds
  });
});

app.post('/api/missions/:id/complete', userAuth, (req, res) => {
  const m = data.missions.find(
    x => x.id === req.params.id && x.active
  );

  const start = m && req.user.missionStarts &&
    req.user.missionStarts[m.id];

  if (!m || !start || req.body?.startId !== start.startId) {
    return res.status(400).json({ message: 'ابتدا مأموریت را شروع کنید.' });
  }

  if (
    Date.now() - start.startedAt <
    Math.max(5, Number(m.durationSeconds || 30)) * 1000
  ) {
    return res.status(400).json({
      message: 'زمان تماشای ویدیو هنوز تکمیل نشده است.'
    });
  }

  const eventId = `mission:${m.id}:${req.user.id}`;

  if (data.ledger.some(x => x.eventId === eventId)) {
    return res.status(409).json({ message: 'پاداش قبلاً پرداخت شده است.' });
  }

  addLedger(
    req.user.id,
    'mission_reward',
    m.reward,
    `پاداش مأموریت: ${m.title}`,
    eventId
  );

  delete req.user.missionStarts[m.id];
  saveUsers();

  res.json({
    message: 'پاداش به موجودی داخلی اضافه شد.',
    reward: m.reward,
    balance: req.user.balance
  });
});

function isValidTronAddress(address) {
  const tron = require('tronweb');
  const TronWebClass = tron.TronWeb || tron.default || tron;
  if (typeof TronWebClass.isAddress === 'function') {
    return Boolean(TronWebClass.isAddress(address));
  }
  const instance = new TronWebClass({ fullHost: 'https://api.trongrid.io' });
  if (typeof instance.isAddress === 'function') {
    return Boolean(instance.isAddress(address));
  }
  throw new Error('TronWeb address validator unavailable');
}

app.post('/api/withdrawals', userAuth, requireVerified, (req, res) => {
  const withdrawalAddress = String(req.body?.address || '').trim();
  if (!isValidTronAddress(withdrawalAddress)) {
    return res.status(400).json({ error: 'آدرس TRON معتبر نیست.' });
  }

  const amount = Number(req.body?.amount);
  const address = String(req.body?.address || '').trim();
  const network = String(req.body?.network || '').trim().toUpperCase();
  const usdt = req.user.wallets?.USDT;

  if (!Number.isFinite(amount) || amount <= 0 ||
      !address.startsWith('T') || network !== 'TRC20' ||
      !usdt || amount > Number(usdt.available || 0)) {
    return res.status(400).json({message:'مبلغ، موجودی یا اطلاعات TRC20 نامعتبر است.'});
  }

  const w = {
    id:id('wd_'), userId:req.user.id, amount,
    address, network, status:'pending', createdAt:now()
  };

  try {
    db.exec('BEGIN IMMEDIATE');
    const wallet = db.prepare(
      'SELECT available FROM wallets WHERE user_id=? AND asset=?'
    ).get(req.user.id, 'USDT');

    if (!wallet || Number(wallet.available) < amount) {
      db.exec('ROLLBACK');
      return res.status(400).json({message:'موجودی کافی نیست.'});
    }

    const balance = Number((Number(wallet.available)-amount).toFixed(8));
    db.prepare('UPDATE wallets SET available=? WHERE user_id=? AND asset=?')
      .run(balance, req.user.id, 'USDT');

    writeSqlWithdrawal(w);
    db.exec('COMMIT');

    usdt.available = balance;
    req.user.balance = balance;
    saveUsers();

    data.ledger.unshift({
      id:id('tx_'), eventId:`withdrawal-hold:${w.id}`,
      userId:req.user.id, type:'withdrawal_hold',
      amount:-amount, currency:'USDT',
      note:'مبلغ در انتظار تأیید برداشت', createdAt:now()
    });
    saveData();

    res.status(201).json({message:'درخواست برداشت ثبت شد.', withdrawal:w});
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    console.error('Withdrawal error:', e.message);
    res.status(500).json({message:'ثبت برداشت انجام نشد.'});
  }
});

app.get('/api/withdrawals', userAuth, (req,res) => {
  res.json({withdrawals:readSqlWithdrawals().filter(w=>w.userId===req.user.id)});
});

app.get('/api/admin/withdrawals', adminAuth, (req,res) => {
  res.json({withdrawals:readSqlWithdrawals()});
});

app.post('/api/admin/withdrawals/:id/review', adminAuth, (req,res) => {
  const w = readSqlWithdrawals().find(x=>x.id===req.params.id);
  if (!w || w.status!=='pending')
    return res.status(404).json({message:'درخواست پیدا نشد یا قبلاً بررسی شده است.'});

  const action = String(req.body?.action || '');
  if (!['approve','reject'].includes(action))
    return res.status(400).json({message:'عملیات نامعتبر است.'});

  try {
    db.exec('BEGIN IMMEDIATE');
    const current = readSqlWithdrawals().find(x=>x.id===req.params.id);
    if (!current || current.status!=='pending') {
      db.exec('ROLLBACK');
      return res.status(409).json({message:'درخواست قبلاً بررسی شده است.'});
    }

    current.status = action==='approve'?'approved':'rejected';
    current.reviewedAt = now();
    current.updatedAt = now();

    if (action==='reject') {
      const u = users.find(x=>x.id===current.userId);
      const wallet = db.prepare(
        'SELECT available FROM wallets WHERE user_id=? AND asset=?'
      ).get(current.userId,'USDT');

      if (!wallet) throw new Error('کیف پول کاربر پیدا نشد.');

      const balance = Number((Number(wallet.available)+current.amount).toFixed(8));
      db.prepare('UPDATE wallets SET available=? WHERE user_id=? AND asset=?')
        .run(balance,current.userId,'USDT');

      if (u) {
        if (!u.wallets) u.wallets={};
        if (!u.wallets.USDT) u.wallets.USDT={available:0,locked:0};
        u.wallets.USDT.available=balance;
        u.balance=balance;
      }

      data.ledger.unshift({
        id:id('tx_'), eventId:`withdrawal-refund:${current.id}`,
        userId:current.userId, type:'withdrawal_refund',
        amount:current.amount, currency:'USDT',
        note:'بازگشت مبلغ برداشت ردشده', createdAt:now()
      });
    }

    writeSqlWithdrawal(current);
    db.exec('COMMIT');

    if (action==='reject') {
      saveUsers();
      saveData();
    }

    res.json({
      message:action==='approve'
        ?'درخواست تأیید شد؛ پرداخت واقعی هنوز انجام نشده است.'
        :'درخواست رد شد و مبلغ بازگشت داده شد.',
      withdrawal:current
    });
  } catch(e) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    console.error('Withdrawal review error:',e.message);
    res.status(500).json({message:'بررسی درخواست انجام نشد.'});
  }
});

app.post('/api/admin/logout', adminAuth, (req, res) => {
  adminTokenVersion += 1;
  res.json({ message: 'خروج مدیر موفق بود.' });
});

/* ورود مدیر - مرحله اول */
app.post('/api/admin/gate', adminLimiter, (req, res) => {
  const password = String(
    req.body?.password || req.body?.gatePassword || ''
  );

  if (password.trim() !== String(ADMIN_GATE_PASSWORD).trim()) {
    return res.status(401).json({
      message: 'رمز مرحله اول اشتباه است.'
    });
  }

  const gateToken = makeToken(
    { sub: 'admin-gate', role: 'admin-gate' },
    '5m'
  );

  res.json({
    message: 'مرحله اول موفق بود.',
    gateToken
  });
});

/* ورود مدیر - مرحله دوم */
app.post('/api/admin/login', adminLimiter, async (req, res) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    const gateToken = String(
      req.body?.gateToken || authHeader.replace(/^Bearer\s+/i, '')
    );
    const gate = verifyToken(gateToken);

    if (
      gate.role !== 'admin-gate' ||
      gate.sub !== 'admin-gate'
    ) {
      throw new Error('gate');
    }

    const email = String(req.body?.email || '')
      .trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (
      email !== String(ADMIN_EMAIL).trim().toLowerCase() ||
      password.trim() !== String(ADMIN_PASSWORD).trim()
    ) {
      return res.status(401).json({
        message: 'ایمیل یا رمز مدیر اشتباه است.'
      });
    }

    const token = makeToken(
      { sub: 'admin', role: 'admin', ver: adminTokenVersion },
      '30m'
    );

    res.json({
      message: 'ورود مدیر موفق بود.',
      token
    });
  } catch (error) {
    // جزئیات خطای ورود مدیر در لاگ ثبت نمی‌شود.
    res.status(401).json({
      message: 'ابتدا مرحله اول را تکمیل کنید یا دوباره وارد شوید.'
    });
  }
});app.get('/api/admin/users', adminAuth, (req, res) => {
  res.json({ users: users.map(publicUser) });
});

app.post('/api/admin/users/:id/test-credit', adminAuth, (req, res) => {
  try {
    const user = users.find(x => String(x.id) === String(req.params.id));
    if (!user) return res.status(404).json({ message: 'کاربر پیدا نشد.' });

    const amount = Number(req.body?.amount);
    const requestId = String(req.body?.requestId || '');

    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000) {
      return res.status(400).json({ message: 'مبلغ باید بیشتر از صفر و حداکثر ۱۰۰۰ USDT باشد.' });
    }

    if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId)) {
      return res.status(400).json({ message: 'شناسه درخواست معتبر نیست.' });
    }

    const eventId = 'admin_test_credit:' + requestId;
    if (data.ledger.some(x => x.eventId === eventId)) {
      return res.status(409).json({ message: 'این شارژ قبلاً ثبت شده است.' });
    }

    const saved = addLedger(
      user.id,
      'admin_test_credit',
      amount,
      'شارژ آزمایشی توسط مدیر؛ واریز واقعی نیست.',
      eventId
    );

    if (!saved) return res.status(409).json({ message: 'شارژ ثبت نشد یا قبلاً انجام شده است.' });

    return res.json({
      message: 'شارژ آزمایشی ثبت شد.',
      balance: Number(user.balance || 0),
      wallet: user.wallets.USDT
    });
  } catch (error) {
    console.error('Admin test credit error:', error.message);
    return res.status(500).json({ message: 'ثبت شارژ آزمایشی ناموفق بود.' });
  }
});


app.get('/api/admin/stats', adminAuth, (req, res) => {
  res.json({
    users: users.length,
    pendingKyc: data.kycSubmissions.filter(
      x => x.status === 'pending'
    ).length,
    pendingWithdrawals: data.withdrawals.filter(
      x => x.status === 'pending'
    ).length,
    activeMissions: data.missions.filter(
      x => x.active
    ).length,
    ledgerEntries: data.ledger.length
  });
});

app.get('/api/admin/kyc', adminAuth, (req,res) => {
  const submissions=data.kycSubmissions.map(({photos,...sub})=>({
    ...sub,
    photos:{selfie:!!photos?.selfie,documentFront:!!photos?.documentFront,documentBack:!!photos?.documentBack}
  }));
  res.json({submissions});
});

app.get('/api/admin/kyc/:id/photo/:kind', adminAuth, (req,res) => {
  const sub=data.kycSubmissions.find(x=>x.id===req.params.id);
  const kind=req.params.kind;
  const filename=sub?.photos?.[kind];
  if(!filename||!['selfie','documentFront','documentBack'].includes(kind)||!/^(selfie|documentFront|documentBack)-[a-f0-9]{32}\.(jpg|png|webp)$/.test(filename)){
    return res.status(404).json({message:'عکس پیدا نشد.'});
  }
  const filePath=path.join(PRIVATE_KYC_DIR,filename);
  if(!fs.existsSync(filePath)) return res.status(404).json({message:'فایل عکس موجود نیست.'});
  const ext=path.extname(filename).toLowerCase();
  res.setHeader('Content-Type',ext==='.jpg'?'image/jpeg':ext==='.png'?'image/png':'image/webp');
  res.setHeader('Cache-Control','private, no-store');
  return fs.createReadStream(filePath).pipe(res);
});

app.post('/api/admin/kyc/:id/review', adminAuth, (req, res) => {
  const sub = data.kycSubmissions.find(
    x => x.id === req.params.id
  );

  if (!sub || sub.status !== 'pending') {
    return res.status(404).json({
      message: 'درخواست پیدا نشد یا قبلاً بررسی شده است.'
    });
  }

  const action = String(req.body?.action || '');

  if (!['approve', 'reject'].includes(action)) {
    return res.status(400).json({
      message: 'عملیات نامعتبر است.'
    });
  }

  const u = users.find(x => x.id === sub.userId);

  sub.status = action === 'approve' ? 'approved' : 'rejected';
  sub.reviewedAt = now();

  if (u) {
    u.kycStatus = action === 'approve' ? 'verified' : 'rejected';

    if (action === 'approve' && u.referredBy) {
      const referrer = users.find(
        x => x.id === u.referredBy
      );

      if (referrer) {
        addLedger(
          referrer.id,
          'referral_reward',
          Number(data.settings.referralReward || 2),
          'پاداش دعوت کاربر تأییدشده',
          `referral:${u.id}`
        );
      }
    }
  }

  saveUsers();
  saveData();

  res.json({
    message: action === 'approve'
      ? 'احراز هویت تأیید شد.'
      : 'درخواست رد شد.'
  });
});

app.post('/api/admin/users/:id/status', adminAuth, (req, res) => {
  const u = users.find(x => x.id === req.params.id);

  if (!u) {
    return res.status(404).json({
      message: 'کاربر پیدا نشد.'
    });
  }

  const status = String(req.body?.status || '');

  if (!['active', 'blocked'].includes(status)) {
    return res.status(400).json({
      message: 'وضعیت نامعتبر است.'
    });
  }

  u.status = status;
  saveUsers();

  res.json({ message: 'وضعیت کاربر تغییر کرد.' });
});app.post('/api/admin/missions', adminAuth, (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const description = String(req.body?.description || '').trim().slice(0, 500);
  const videoUrl = String(req.body?.videoUrl || '').trim().slice(0, 1000);
  const reward = Number(req.body?.reward ?? 2);
  const durationSeconds = Number(req.body?.durationSeconds ?? 30);

  if (
    title.length < 2 ||
    !Number.isFinite(reward) ||
    reward <= 0 ||
    reward > 1000 ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds < 5 ||
    durationSeconds > 7200
  ) {
    return res.status(400).json({ message: 'اطلاعات مأموریت نامعتبر است.' });
  }

  const m = {
    id: id('ms_'),
    title,
    description,
    videoUrl,
    reward,
    durationSeconds,
    active: req.body?.active !== false,
    createdAt: now()
  };

  data.missions.unshift(m);
  saveData();

  res.status(201).json({
    message: 'مأموریت ساخته شد.',
    mission: m
  });
});

app.patch('/api/admin/missions/:id', adminAuth, (req, res) => {
  const m = data.missions.find(x => x.id === req.params.id);

  if (!m) {
    return res.status(404).json({ message: 'مأموریت پیدا نشد.' });
  }

  if (req.body?.title !== undefined) {
    m.title = String(req.body.title).trim().slice(0, 120);
  }
  if (req.body?.description !== undefined) {
    m.description = String(req.body.description).trim().slice(0, 500);
  }
  if (req.body?.videoUrl !== undefined) {
    m.videoUrl = String(req.body.videoUrl).trim().slice(0, 1000);
  }
  if (req.body?.reward !== undefined && Number(req.body.reward) > 0) {
    m.reward = Number(req.body.reward);
  }
  if (req.body?.durationSeconds !== undefined && Number(req.body.durationSeconds) >= 5) {
    m.durationSeconds = Number(req.body.durationSeconds);
  }
  if (req.body?.active !== undefined) {
    m.active = Boolean(req.body.active);
  }

  saveData();
  res.json({ message: 'مأموریت به‌روز شد.', mission: m });
});

app.get('/api/admin/missions', adminAuth, (req, res) => {
  res.json({ missions: data.missions });
});


app.post('/api/deposits', userAuth, (req, res) => {
  const amount = Number(req.body?.amount);
  const method = String(req.body?.method || '').trim().slice(0, 40);
  const network = String(req.body?.network || '').trim().toUpperCase();
  const reference = String(req.body?.reference || '').trim().slice(0, 160);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
    return res.status(400).json({message:'مبلغ نامعتبر است.'});
  }
  if (!method || !['TRC20','ERC20','BEP20'].includes(network) || reference.length < 3) {
    return res.status(400).json({message:'روش، شبکه یا شماره پیگیری نامعتبر است.'});
  }
  const duplicate = data.deposits.some(x =>
    x.network === network &&
    String(x.reference).toLowerCase() === reference.toLowerCase() &&
    !['rejected','cancelled'].includes(x.status)
  );
  if (duplicate) return res.status(409).json({message:'این شماره پیگیری قبلاً ثبت شده است.'});
  const deposit = {
    id:id('dep_'), userId:req.user.id, amount:Number(amount.toFixed(8)),
    method, network, reference, status:'pending', createdAt:now(), reviewedAt:null
  };
  data.deposits.unshift(deposit);
  saveData();
  res.status(201).json({message:'درخواست واریز ثبت شد و منتظر بررسی مدیر است.',deposit});
});

app.get('/api/deposits', userAuth, (req, res) => {
  const manual = data.deposits.filter(x => x.userId === req.user.id);
  const chain = db.prepare("SELECT id, user_id, tx_hash, amount_raw, decimals, network, status, detected_at FROM blockchain_deposits WHERE user_id = ? ORDER BY detected_at DESC").all(req.user.id).map(d => ({
    id: d.id, userId: d.user_id,
    amount: Number(d.amount_raw) / (10 ** Number(d.decimals)),
    method: 'واریز بلاکچینی', network: d.network,
    reference: d.tx_hash, status: d.status, source: 'blockchain',
    createdAt: new Date(d.detected_at).toISOString()
  }));
  res.json({deposits: [...chain, ...manual].sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt))});
});

app.post('/api/admin/deposits/:id/review', adminAuth, (req, res) => {
  const d = data.deposits.find(x => x.id === req.params.id);
  if (!d || d.status !== 'pending') return res.status(404).json({message:'درخواست پیدا نشد یا قبلاً بررسی شده است.'});
  const action = String(req.body?.action || '');
  if (!['approve','reject'].includes(action)) return res.status(400).json({message:'عملیات نامعتبر است.'});
  if (action === 'approve') {
    const ok = addLedger(d.userId,'deposit_manual_credit',d.amount,
      'واریز دستی تأییدشده؛ پیگیری: '+d.reference,'deposit-manual:'+d.id);
    if (!ok) return res.status(409).json({message:'اعتباردهی انجام نشد.'});
    d.status = 'approved';
  } else d.status = 'rejected';
  d.reviewedAt = now();
  saveData();
  res.json({message:action === 'approve' ? 'واریز دستی تأیید شد؛ این تأیید بلاکچین نیست.' : 'درخواست رد شد.',deposit:d});
});

app.get('/api/admin/deposits', adminAuth, (req, res) => {
  const chain = db.prepare("SELECT id, user_id, tx_hash, amount_raw, decimals, network, status, detected_at, to_address FROM blockchain_deposits ORDER BY detected_at DESC").all().map(d => ({
    id: d.id, userId: d.user_id,
    amount: Number(d.amount_raw) / (10 ** Number(d.decimals)),
    method: 'واریز بلاکچینی', network: d.network,
    reference: d.tx_hash, address: d.to_address,
    status: d.status, source: 'blockchain',
    createdAt: new Date(d.detected_at).toISOString()
  }));
  res.json({ deposits: [...chain, ...(data.deposits || [])] });
});

app.get('/api/admin/ledger', adminAuth, (req, res) => {
  try {
    const chain = db.prepare(`
      SELECT id, user_id, tx_hash, amount, asset, created_at
      FROM blockchain_ledger
      ORDER BY created_at DESC
      LIMIT 500
    `).all().map(x => ({
      id: x.id,
      userId: x.user_id,
      type: 'deposit',
      amount: Number(x.amount),
      asset: x.asset,
      note: 'واریز تأییدشده بلاک‌چین TRON',
      reference: x.tx_hash,
      createdAt: new Date(Number(x.created_at)).toISOString(),
      source: 'TRC20'
    }));
    const ledger = [...chain, ...data.ledger]
      .sort((a,b) => new Date(b.createdAt || b.created_at || 0) -
                     new Date(a.createdAt || a.created_at || 0))
      .slice(0,500);
    res.json({ ledger });
  } catch (e) {
    console.error('خطای دفتر کل:', e.message);
    res.status(500).json({ message: 'خطا در خواندن دفتر کل.' });
  }
});

const publicSiteSettingKeys = [
  'siteName', 'siteTitle', 'siteDescription', 'siteLogo',
  'theme', 'primaryColor', 'fontFamily', 'fontSize',
  'menuItems', 'menuIcons', 'siteTexts'
];

app.get('/api/site-settings', (req, res) => {
  const settings = {};
  for (const key of publicSiteSettingKeys) {
    if (data.settings[key] !== undefined) settings[key] = data.settings[key];
  }
  res.json({ settings });
});

app.get('/api/admin/settings', adminAuth, (req, res) => {
  res.json({ settings: data.settings });
});

app.patch('/api/admin/settings', adminAuth, (req, res) => {
  const body = req.body || {};
  const reward = Number(body.referralReward);

  if (Number.isFinite(reward) && reward > 0 && reward <= 100) {
    data.settings.referralReward = reward;
  }

  const limits = {
    siteName: 60,
    siteTitle: 120,
    siteDescription: 2000,
    siteLogo: 2000,
    fontFamily: 80
  };

  for (const [key, max] of Object.entries(limits)) {
    if (typeof body[key] === 'string' && body[key].length <= max) {
      data.settings[key] = body[key];
    }
  }

  if (body.theme === 'dark' || body.theme === 'light') data.settings.theme = body.theme;
  if (typeof body.primaryColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.primaryColor)) data.settings.primaryColor = body.primaryColor;
  if (Number.isInteger(body.fontSize) && body.fontSize >= 12 && body.fontSize <= 24) data.settings.fontSize = body.fontSize;

  if (Array.isArray(body.menuItems) && body.menuItems.length <= 20 &&
      body.menuItems.every(x => typeof x === 'string' && x.length <= 40)) {
    data.settings.menuItems = body.menuItems;
  }

  if (body.menuIcons && typeof body.menuIcons === 'object' &&
      !Array.isArray(body.menuIcons) && JSON.stringify(body.menuIcons).length <= 5000) {
    data.settings.menuIcons = body.menuIcons;
  }

  if (body.siteTexts && typeof body.siteTexts === 'object' &&
      !Array.isArray(body.siteTexts) && JSON.stringify(body.siteTexts).length <= 10000) {
    data.settings.siteTexts = body.siteTexts;
  }

  saveData();
  res.json({ settings: data.settings, message: 'تنظیمات ذخیره شد.' });
});

if (!Array.isArray(data.trades)) data.trades = [];

if (!Array.isArray(data.trades)) data.trades = [];

app.post('/api/trade', userAuth, async (req, res) => {
  try {
    const side = String(req.body?.side || '').toUpperCase();
    const symbol = String(req.body?.symbol || '').toUpperCase();
    const amount = Number(req.body?.amount);
    const clientOrderId = String(req.body?.clientOrderId || '');
    const coinIds = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana' };

    if (!['BUY', 'SELL'].includes(side) || !coinIds[symbol]) {
      return res.status(400).json({ message: 'نوع معامله یا ارز معتبر نیست.' });
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
      return res.status(400).json({ message: 'مقدار معامله معتبر نیست.' });
    }
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(clientOrderId)) {
      return res.status(400).json({ message: 'شناسه سفارش معتبر نیست.' });
    }

    const duplicate = db.prepare('SELECT 1 FROM trades WHERE client_order_id = ?').get(clientOrderId);
    if (duplicate) {
      return res.status(409).json({ message: 'این سفارش قبلاً ثبت شده است.' });
    }

    const priceResponse = await fetch(
      'https://data-api.binance.vision/api/v3/ticker/price?symbol=' + symbol + 'USDT',
      { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(12000) }
    );

    if (!priceResponse.ok) {
      return res.status(502).json({ message: 'دریافت قیمت از Binance ناموفق بود؛ دوباره تلاش کنید.' });
    }

    const priceData = await priceResponse.json();
    const price = Number(priceData?.price);
    if (!Number.isFinite(price) || price <= 0) {
      return res.status(502).json({ message: 'قیمت معتبر برای این ارز دریافت نشد.' });
    }

    const userIndex = users.findIndex(u => u.id === req.user.id);
    if (userIndex < 0) {
      return res.status(404).json({ message: 'کاربر پیدا نشد.' });
    }

    const user = JSON.parse(JSON.stringify(users[userIndex]));
    if (!user.wallets || typeof user.wallets !== 'object') user.wallets = {};
    for (const coin of ['USDT', 'BTC', 'ETH', 'SOL']) {
      if (!user.wallets[coin]) user.wallets[coin] = { available: 0, locked: 0 };
    }

    const usdt = user.wallets.USDT;
    const asset = user.wallets[symbol];
    const feeRate = 0.001;
    let fee, quantity, total;

    if (side === 'BUY') {
      total = amount;
      fee = Number((total * feeRate).toFixed(8));
      quantity = Number(((total - fee) / price).toFixed(8));

      if (Number(usdt.available || 0) < total) {
        return res.status(400).json({ message: 'موجودی USDT کافی نیست.' });
      }
      if (quantity <= 0) {
        return res.status(400).json({ message: 'مقدار خرید پس از کارمزد صفر است.' });
      }

      usdt.available = Number((Number(usdt.available || 0) - total).toFixed(8));
      asset.available = Number((Number(asset.available || 0) + quantity).toFixed(8));
    } else {
      quantity = amount;
      if (Number(asset.available || 0) < quantity) {
        return res.status(400).json({ message: 'موجودی این ارز برای فروش کافی نیست.' });
      }

      const gross = quantity * price;
      fee = Number((gross * feeRate).toFixed(8));
      total = Number((gross - fee).toFixed(8));

      if (total <= 0) {
        return res.status(400).json({ message: 'مبلغ فروش پس از کارمزد معتبر نیست.' });
      }

      asset.available = Number((Number(asset.available || 0) - quantity).toFixed(8));
      usdt.available = Number((Number(usdt.available || 0) + total).toFixed(8));
    }

    user.balance = Number(Number(usdt.available || 0).toFixed(8));

    const trade = {
      id: id('trade_'),
      clientOrderId,
      userId: user.id,
      side,
      symbol,
      price,
      quantity,
      total,
      fee,
      feeCurrency: 'USDT',
      status: 'FILLED',
      createdAt: now()
    };

    db.exec('BEGIN IMMEDIATE');
    try {
      const alreadySaved = db.prepare(
        'SELECT 1 FROM trades WHERE client_order_id = ?'
      ).get(clientOrderId);

      if (alreadySaved) {
        db.exec('ROLLBACK');
        return res.status(409).json({ message: 'این سفارش قبلاً ثبت شده است.' });
      }

      db.prepare(
        'UPDATE users SET user_data = ? WHERE id = ?'
      ).run(JSON.stringify(user), String(user.id));

      db.prepare('DELETE FROM wallets WHERE user_id = ?').run(String(user.id));

      const saveWallet = db.prepare(
        'INSERT INTO wallets (user_id, asset, available, locked) VALUES (?, ?, ?, ?)'
      );

      for (const [coin, wallet] of Object.entries(user.wallets)) {
        const available = Number(wallet?.available || 0);
        const locked = Number(wallet?.locked || 0);
        if (!Number.isFinite(available) || !Number.isFinite(locked) || available < 0 || locked < 0) {
          throw new Error('موجودی کیف پول نامعتبر است.');
        }
        saveWallet.run(String(user.id), coin, available, locked);
      }

      db.prepare(
        'INSERT INTO trades (id, client_order_id, user_id, side, symbol, price, quantity, total, fee, fee_currency, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        trade.id, trade.clientOrderId, trade.userId, trade.side,
        trade.symbol, trade.price, trade.quantity, trade.total,
        trade.fee, trade.feeCurrency, trade.status, trade.createdAt
      );

      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch (_) {}
      throw error;
    }

    users[userIndex] = user;
    data.trades.unshift(trade);

    try { writeJson(USERS_FILE, users); }
    catch (error) { console.error('هشدار: نسخه JSON کاربران به‌روز نشد:', error.message); }

    try { saveData(); }
    catch (error) { console.error('هشدار: نسخه JSON معاملات به‌روز نشد:', error.message); }

    return res.status(201).json({
      message: side === 'BUY' ? 'خرید آزمایشی با موفقیت ثبت شد.' : 'فروش آزمایشی با موفقیت ثبت شد.',
      trade,
      wallets: user.wallets
    });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ message: 'این سفارش قبلاً ثبت شده است.' });
    }
    console.error('Trade error:', error.message);
    return res.status(500).json({ message: 'ثبت معامله انجام نشد؛ دوباره تلاش کنید.' });
  }
});

app.get('/api/trades', userAuth, (req, res) => {
  try {
    const rows = db.prepare(
      'SELECT * FROM trades WHERE user_id = ? ORDER BY created_at DESC LIMIT 100'
    ).all(req.user.id);

    const trades = rows.map(row => ({
      id: row.id,
      clientOrderId: row.client_order_id,
      userId: row.user_id,
      side: row.side,
      symbol: row.symbol,
      price: Number(row.price),
      quantity: Number(row.quantity),
      total: Number(row.total),
      fee: Number(row.fee),
      feeCurrency: row.fee_currency,
      status: row.status,
      createdAt: row.created_at
    }));

    return res.json({ trades });
  } catch (error) {
    console.error('Trade history error:', error.message);
    return res.status(500).json({ message: 'خواندن تاریخچه معاملات ناموفق بود.' });
  }
});

app.use(require('express').static(path.join(__dirname, '../dist')));

app.use((req,res,next)=>{console.log('DEBUG 404:',req.method,JSON.stringify(req.originalUrl),JSON.stringify(req.path));next();});
app.use((req, res) => {
  res.status(404).json({ message: 'مسیر پیدا نشد.' });
});

app.use((err, req, res, next) => {
  console.error('API error:', err);
  res.status(500).json({ message: 'خطای داخلی سرور.' });
});

console.log('REGISTERED ROUTES:', app.router.stack.filter(x => x.route).map(x => ({path:x.route.path,methods:x.route.methods})));
let tronScanBusy = false;
async function runTronDepositScan() {
  if (tronScanBusy) return;
  tronScanBusy = true;
  try {
    const results = await scanTronDeposits(db);
    for (const result of results) {
      const row = db.prepare('SELECT user_data FROM users WHERE id=?').get(result.userId);
      if (row) {
        const index = users.findIndex(u => String(u.id) === String(result.userId));
        if (index !== -1) users[index] = JSON.parse(row.user_data);
      }
    }
  } catch (e) {
    console.error('خطای اتصال اسکنر:', e.message);
  } finally {
    tronScanBusy = false;
  }
}
runTronDepositScan();
setInterval(runTronDepositScan, 60000);

app.listen(PORT, HOST, () => {
  console.log(`CRYPTO WALLET API running at http://${HOST}:${PORT}`);
  console.log('Database: SQLite (users and wallets); JSON (exchange data)');
});
