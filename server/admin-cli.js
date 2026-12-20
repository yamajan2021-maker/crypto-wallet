import 'dotenv/config';
import readline from 'node:readline/promises';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const ask = async (q) => (await rl.question(q)).trim();
const DB_FILE = fileURLToPath(new URL('./database/exchange.sqlite', import.meta.url));
let db;

try {
  const email = (await ask('ایمیل مدیر: ')).toLowerCase();
  const password = await ask('رمز مدیر: ');

  if (
    email !== (process.env.ADMIN_EMAIL || '').trim().toLowerCase() ||
    password !== (process.env.ADMIN_PASSWORD || '')
  ) {
    console.log('\nدسترسی رد شد؛ ایمیل یا رمز اشتباه است.');
    process.exitCode = 1;
  } else {
    db = new DatabaseSync(DB_FILE);
    db.exec('PRAGMA busy_timeout = 5000;');

    console.log('\nورود مدیر موفق بود.');
    console.log('منبع اطلاعات: SQLite');

    const getUsers = () => {
      return db.prepare('SELECT id, user_data FROM users ORDER BY rowid').all()
        .map(row => {
          const user = JSON.parse(row.user_data);
          if (!user || user.id !== row.id) {
            throw new Error('شناسه کاربر در SQLite نامعتبر است.');
          }
          return user;
        });
    };

    while (true) {
      console.log('\n========== پنل مدیریت VELTRIX ==========');
      console.log('1. نمایش کاربران');
      console.log('2. تغییر وضعیت KYC کاربر');
      console.log('3. آمار کاربران');
      console.log('0. خروج');

      const choice = await ask('\nشماره گزینه: ');

      if (choice === '1') {
        const users = getUsers();
        console.log('\nتعداد کاربران:', users.length);

        users.forEach((u, i) => {
          console.log('\n--------------------');
          console.log('شماره:', i + 1);
          console.log('نام:', u.name || '-');
          console.log('ایمیل:', u.email || '-');
          console.log('وضعیت KYC:', u.kycStatus || 'not_verified');
          console.log('تاریخ ثبت:', u.createdAt || '-');
        });

      } else if (choice === '2') {
        const users = getUsers();

        if (!users.length) {
          console.log('هیچ کاربری وجود ندارد.');
          continue;
        }

        users.forEach((u, i) => {
          console.log(`${i + 1}. ${u.email || u.id} | ${u.kycStatus || 'not_verified'}`);
        });

        const number = Number(await ask('\nشماره کاربر: '));

        if (!Number.isInteger(number) || number < 1 || number > users.length) {
          console.log('شماره نامعتبر است.');
          continue;
        }

        console.log('\nوضعیت جدید را انتخاب کن:');
        console.log('1. not_verified');
        console.log('2. pending');
        console.log('3. verified');
        console.log('4. rejected');

        const statusChoice = await ask('شماره وضعیت: ');
        const statuses = {
          '1': 'not_verified',
          '2': 'pending',
          '3': 'verified',
          '4': 'rejected'
        };

        const newStatus = statuses[statusChoice];

        if (!newStatus) {
          console.log('وضعیت نامعتبر است.');
          continue;
        }

        const selected = users[number - 1];

        const result = db.prepare(`
          UPDATE users
          SET user_data = json_set(user_data, '$.kycStatus', ?)
          WHERE id = ?
        `).run(newStatus, String(selected.id));

        if (Number(result.changes) !== 1) {
          console.log('تغییر انجام نشد؛ کاربر در دیتابیس پیدا نشد.');
          continue;
        }

        console.log('\nوضعیت KYC در SQLite تغییر کرد.');

      } else if (choice === '3') {
        const users = getUsers();

        console.log('\nمجموع کاربران:', users.length);
        console.log('تأییدشده:', users.filter(u => u.kycStatus === 'verified').length);
        console.log('در انتظار:', users.filter(u => u.kycStatus === 'pending').length);
        console.log('تأییدنشده:', users.filter(u => !u.kycStatus || u.kycStatus === 'not_verified').length);
        console.log('ردشده:', users.filter(u => u.kycStatus === 'rejected').length);

      } else if (choice === '0') {
        console.log('از پنل مدیریت خارج شدی.');
        break;

      } else {
        console.log('گزینه نامعتبر است.');
      }
    }
  }
} catch (error) {
  console.log('خطا:', error.message);
  process.exitCode = 1;
} finally {
  if (db) db.close();
  rl.close();
}
