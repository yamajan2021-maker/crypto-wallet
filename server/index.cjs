'use strict';
require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ADMIN_GATE_PASSWORD = process.env.ADMIN_GATE_PASSWORD || '';
const USERS_FILE = path.join(__dirname, 'users.json');
const DATA_FILE = path.join(__dirname, 'exchange-data.json');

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

const authLimiter = rateLimit({ windowMs: 900000, limit: 30 });
const adminLimiter = rateLimit({ windowMs: 900000, limit: 20 });

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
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
  const { passwordHash, ...safe } = u;
  return safe;
}
function initialData() {
  return {
    missions: [],
    withdrawals: [],
    ledger: [],
    kycSubmissions: [],
    settings: { referralReward: 2, missionDefaultReward: 2, currency: 'USDT' }
  };
}

let rawUsers = readJson(USERS_FILE, []);
let users = Array.isArray(rawUsers) ? rawUsers :
  (Array.isArray(rawUsers.users) ? rawUsers.users : []);
let data = Object.assign(initialData(), readJson(DATA_FILE, {}));

if (!Array.isArray(data.missions)) data.missions = [];
if (!Array.isArray(data.withdrawals)) data.withdrawals = [];
if (!Array.isArray(data.ledger)) data.ledger = [];
if (!Array.isArray(data.kycSubmissions)) data.kycSubmissions = [];

function saveUsers() {
  writeJson(USERS_FILE, users);
}
function saveData() {
  writeJson(DATA_FILE, data);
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
    req.user = u;
    next();
  } catch {
    return res.status(401).json({ message: 'ابتدا وارد حساب شوید.' });
  }
}
function adminAuth(req, res, next) {
  try {
    const p = verifyToken(bearer(req));
    if (p.role !== 'admin') throw new Error();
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
});app.post('/api/register', authLimiter, async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const referralCode = String(req.body?.referralCode || '').trim().toUpperCase();

    if (name.length < 2 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        password.length < 8) {
      return res.status(400).json({ message: 'نام، ایمیل معتبر و رمز حداقل ۸ حرفی وارد کنید.' });
    }

    if (users.some(u => String(u.email).toLowerCase() === email)) {
      return res.status(409).json({ message: 'این ایمیل قبلاً ثبت شده است.' });
    }

    const referrer = referralCode
      ? users.find(u => u.referralCode === referralCode)
      : null;

    if (referralCode && (!referrer || referrer.email === email)) {
      return res.status(400).json({ message: 'کد دعوت معتبر نیست.' });
    }

    const u = {
      id: id('usr_'),
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      referralCode: crypto.randomBytes(4).toString('hex').toUpperCase(),
      referredBy: referrer ? referrer.id : null,
      balance: 0,
      status: 'active',
      kycStatus: 'not_verified',
      profilePhoto: '',
      createdAt: now()
    };

    users.push(u);
    saveUsers();

    const token = makeToken({ sub: u.id, role: 'user' }, '7d');

    res.status(201).json({
      message: 'ثبت‌نام موفق بود.',
      token,
      user: publicUser(u)
    });
  } catch (e) {
    console.error(e);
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

    const token = makeToken({ sub: u.id, role: 'user' }, '7d');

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

app.put('/api/profile', userAuth, (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const photo = String(req.body?.profilePhoto || '').slice(0, 500000);

  if (name.length >= 2) req.user.name = name;
  if (photo) req.user.profilePhoto = photo;

  saveUsers();

  res.json({
    message: 'پروفایل به‌روز شد.',
    user: publicUser(req.user)
  });
});

app.post('/api/kyc', userAuth, (req, res) => {
  const fullName = String(req.body?.fullName || req.body?.name || '').trim().slice(0, 120);
  const country = String(req.body?.country || '').trim().slice(0, 80);
  const documentNumber = String(req.body?.documentNumber || '').trim().slice(0, 80);

  if (fullName.length < 3 || !country || !documentNumber) {
    return res.status(400).json({ message: 'نام کامل، کشور و شماره سند را وارد کنید.' });
  }

  const existing = data.kycSubmissions.find(
    x => x.userId === req.user.id && x.status === 'pending'
  );

  if (existing) {
    return res.status(409).json({ message: 'درخواست شما در حال بررسی است.' });
  }

  const sub = {
    id: id('kyc_'),
    userId: req.user.id,
    fullName,
    country,
    documentNumber,
    status: 'pending',
    createdAt: now()
  };

  data.kycSubmissions.unshift(sub);
  req.user.kycStatus = 'pending';

  saveUsers();
  saveData();

  res.status(201).json({
    message: 'درخواست احراز هویت ثبت شد.',
    status: 'pending'
  });
});app.get('/api/wallet', userAuth, (req, res) => {
  res.json({
    balance: Number(req.user.balance || 0),
    currency: 'USDT',
    deposits: [],
    notice: 'این نسخه هنوز به بلاکچین وصل نیست.'
  });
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
});app.post('/api/withdrawals', userAuth, requireVerified, (req, res) => {
  const amount = Number(req.body?.amount);
  const address = String(req.body?.address || '').trim();
  const network = String(req.body?.network || '').trim().slice(0, 30);

  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > Number(req.user.balance || 0) ||
    address.length < 8 ||
    !network
  ) {
    return res.status(400).json({
      message: 'مبلغ، شبکه یا آدرس نامعتبر است.'
    });
  }

  req.user.balance = Number(
    (req.user.balance - amount).toFixed(8)
  );

  const w = {
    id: id('wd_'),
    userId: req.user.id,
    amount,
    address,
    network,
    status: 'pending',
    createdAt: now()
  };

  data.withdrawals.unshift(w);

  data.ledger.unshift({
    id: id('tx_'),
    eventId: `withdrawal-hold:${w.id}`,
    userId: req.user.id,
    type: 'withdrawal_hold',
    amount: -amount,
    currency: 'USDT',
    note: 'مبلغ در انتظار تأیید برداشت',
    createdAt: now()
  });

  saveUsers();
  saveData();

  res.status(201).json({
    message: 'درخواست برداشت ثبت شد.',
    withdrawal: w
  });
});

app.get('/api/withdrawals', userAuth, (req, res) => {
  res.json({
    withdrawals: data.withdrawals.filter(
      x => x.userId === req.user.id
    )
  });
});

/* ورود مدیر - مرحله اول */
app.post('/api/admin/gate', adminLimiter, (req, res) => {
  const password = String(
    req.body?.password || req.body?.gatePassword || ''
  );

  if (password !== ADMIN_GATE_PASSWORD) {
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
    const gateToken = String(req.body?.gateToken || '');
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
      email !== ADMIN_EMAIL ||
      password !== ADMIN_PASSWORD
    ) {
      return res.status(401).json({
        message: 'ایمیل یا رمز مدیر اشتباه است.'
      });
    }

    const token = makeToken(
      { sub: 'admin', role: 'admin' },
      '30m'
    );

    res.json({
      message: 'ورود مدیر موفق بود.',
      token
    });
  } catch {
    res.status(401).json({
      message: 'ابتدا مرحله اول را تکمیل کنید یا دوباره وارد شوید.'
    });
  }
});app.get('/api/admin/users', adminAuth, (req, res) => {
  res.json({ users: users.map(publicUser) });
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

app.get('/api/admin/kyc', adminAuth, (req, res) => {
  res.json({ submissions: data.kycSubmissions });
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

app.get('/api/admin/withdrawals', adminAuth, (req, res) => {
  res.json({ withdrawals: data.withdrawals });
});

app.post('/api/admin/withdrawals/:id/review', adminAuth, (req, res) => {
  const w = data.withdrawals.find(x => x.id === req.params.id);

  if (!w || w.status !== 'pending') {
    return res.status(404).json({
      message: 'درخواست پیدا نشد یا قبلاً بررسی شده است.'
    });
  }

  const action = String(req.body?.action || '');

  if (!['approve', 'reject'].includes(action)) {
    return res.status(400).json({ message: 'عملیات نامعتبر است.' });
  }

  w.status = action === 'approve' ? 'approved' : 'rejected';
  w.reviewedAt = now();

  if (action === 'reject') {
    const u = users.find(x => x.id === w.userId);

    if (u) {
      u.balance = Number((Number(u.balance || 0) + w.amount).toFixed(8));

      data.ledger.unshift({
        id: id('tx_'),
        eventId: `withdrawal-refund:${w.id}`,
        userId: u.id,
        type: 'withdrawal_refund',
        amount: w.amount,
        currency: 'USDT',
        note: 'بازگشت مبلغ برداشت ردشده',
        createdAt: now()
      });
    }
  }

  saveUsers();
  saveData();

  res.json({
    message: action === 'approve'
      ? 'درخواست تأیید شد؛ انتقال واقعی باید جداگانه انجام شود.'
      : 'درخواست رد شد و مبلغ به موجودی داخلی برگشت.'
  });
});app.get('/api/admin/ledger', adminAuth, (req, res) => {
  res.json({ ledger: data.ledger.slice(0, 500) });
});

app.get('/api/admin/settings', adminAuth, (req, res) => {
  res.json({ settings: data.settings });
});

app.patch('/api/admin/settings', adminAuth, (req, res) => {
  const reward = Number(req.body?.referralReward);

  if (Number.isFinite(reward) && reward > 0 && reward <= 100) {
    data.settings.referralReward = reward;
  }

  saveData();
  res.json({ settings: data.settings });
});

app.use(require('express').static(path.join(__dirname, '../dist')));

app.use((req, res) => {
  res.status(404).json({ message: 'مسیر پیدا نشد.' });
});

app.use((err, req, res, next) => {
  console.error('API error:', err);
  res.status(500).json({ message: 'خطای داخلی سرور.' });
});

app.listen(PORT, HOST, () => {
  console.log(`CRYPTO WALLET API running at http://${HOST}:${PORT}`);
  console.log('Database: local JSON files (prototype mode)');
});
0
