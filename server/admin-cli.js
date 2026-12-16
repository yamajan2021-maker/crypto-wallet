import 'dotenv/config';
import fs from 'node:fs';
import readline from 'node:readline/promises';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const ask = async (q) => (await rl.question(q)).trim();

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
    console.log('\nورود مدیر موفق بود.');

    const DB = './server/users.json';

    function loadUsers() {
      return JSON.parse(fs.readFileSync(DB, 'utf8'));
    }

    function saveUsers(users) {
      fs.writeFileSync(DB, JSON.stringify(users, null, 2));
    }

    while (true) {
      console.log('\n========== پنل مدیریت ==========');
      console.log('1. نمایش تمام کاربران');
      console.log('2. تغییر وضعیت KYC کاربر');
      console.log('3. آمار کاربران');
      console.log('0. خروج');

      const choice = await ask('\nشماره گزینه: ');

      if (choice === '1') {
        const users = loadUsers();
        console.log('\nتعداد کاربران:', users.length);

        users.forEach((u, i) => {
          console.log('\n--------------------');
          console.log('شماره:', i + 1);
          console.log('نام:', u.name);
          console.log('ایمیل:', u.email);
          console.log('وضعیت KYC:', u.kycStatus);
          console.log('تاریخ ثبت:', u.createdAt);
        });

      } else if (choice === '2') {
        const users = loadUsers();

        if (!users.length) {
          console.log('هیچ کاربری وجود ندارد.');
          continue;
        }

        users.forEach((u, i) => {
          console.log(`${i + 1}. ${u.email} | ${u.kycStatus}`);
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

        if (!statuses[statusChoice]) {
          console.log('وضعیت نامعتبر است.');
          continue;
        }

        users[number - 1].kycStatus = statuses[statusChoice];
        saveUsers(users);
        console.log('\nوضعیت KYC کاربر تغییر کرد.');

      } else if (choice === '3') {
        const users = loadUsers();
        console.log('\nمجموع کاربران:', users.length);
        console.log('تأییدشده:', users.filter(u => u.kycStatus === 'verified').length);
        console.log('در انتظار:', users.filter(u => u.kycStatus === 'pending').length);
        console.log('تأییدنشده:', users.filter(u => u.kycStatus === 'not_verified').length);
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
} finally {
  rl.close();
}
