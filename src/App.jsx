import {verificationCode} from './verification-code.js';
import {clearSettledRequest} from './withdrawal-retry.js';
import {emptyPaper,readPaper,paperOrder} from './paper-trade.js';
import {finalText} from './final-i18n.js';
const VX_DEPOSIT_I18N = {
  "fa": {
    "title": "دریافت USDT",
    "network": "شبکه دریافت: TRC20 (TRON). فقط USDT روی همین شبکه.",
    "loading": "در حال دریافت آدرس...",
    "getAddress": "دریافت آدرس USDT",
    "ready": "آدرس دریافت آماده شد.",
    "address": "آدرس دریافت USDT (TRC20):",
    "copy": "کپی آدرس",
    "copied": "آدرس کپی شد.",
    "copyFailed": "لطفاً آدرس را دستی کپی کنید.",
    "unavailable": "دریافت آدرس فعلاً امکان‌پذیر نیست.",
    "paused": "ارسال وجه مجاز نیست."
  },
  "en": {
    "title": "Receive USDT",
    "network": "Network: TRC20 (TRON). USDT on this network only.",
    "loading": "Getting address...",
    "getAddress": "Get USDT Address",
    "ready": "Your deposit address is ready.",
    "address": "USDT Deposit Address (TRC20):",
    "copy": "Copy Address",
    "copied": "Address copied.",
    "copyFailed": "Please copy the address manually.",
    "unavailable": "Deposit address is currently unavailable.",
    "paused": "Do not send funds at this time."
  },
  "ps": {
    "title": "USDT ترلاسه کول",
    "network": "شبکه: TRC20 (TRON). یوازې په همدې شبکه USDT.",
    "loading": "پته ترلاسه کېږي...",
    "getAddress": "د USDT پته ترلاسه کړئ",
    "ready": "د ترلاسه کولو پته چمتو ده.",
    "address": "د USDT ترلاسه کولو پته (TRC20):",
    "copy": "پته کاپي کړئ",
    "copied": "پته کاپي شوه.",
    "copyFailed": "مهرباني وکړئ پته په لاسي ډول کاپي کړئ.",
    "unavailable": "اوس مهال د پتې ترلاسه کول امکان نه لري.",
    "paused": "اوس مهال پیسې مه لېږئ."
  },
  "ar": {
    "title": "استلام USDT",
    "network": "الشبكة: TRC20 (TRON). عملة USDT على هذه الشبكة فقط.",
    "loading": "جارٍ الحصول على العنوان...",
    "getAddress": "الحصول على عنوان USDT",
    "ready": "عنوان الإيداع جاهز.",
    "address": "عنوان إيداع USDT (TRC20):",
    "copy": "نسخ العنوان",
    "copied": "تم نسخ العنوان.",
    "copyFailed": "يرجى نسخ العنوان يدويًا.",
    "unavailable": "عنوان الإيداع غير متاح حاليًا.",
    "paused": "لا ترسل الأموال في الوقت الحالي."
  },
  "ur": {
    "title": "USDT وصول کریں",
    "network": "نیٹ ورک: TRC20 (TRON)۔ صرف اسی نیٹ ورک پر USDT۔",
    "loading": "ایڈریس حاصل کیا جا رہا ہے...",
    "getAddress": "USDT ایڈریس حاصل کریں",
    "ready": "وصولی کا ایڈریس تیار ہے۔",
    "address": "USDT وصولی کا ایڈریس (TRC20):",
    "copy": "ایڈریس کاپی کریں",
    "copied": "ایڈریس کاپی ہوگیا۔",
    "copyFailed": "براہ کرم ایڈریس دستی طور پر کاپی کریں۔",
    "unavailable": "ایڈریس فی الحال دستیاب نہیں ہے۔",
    "paused": "فی الحال رقم نہ بھیجیں۔"
  },
  "tr": {
    "title": "USDT Al",
    "network": "Ağ: TRC20 (TRON). Yalnızca bu ağdaki USDT.",
    "loading": "Adres alınıyor...",
    "getAddress": "USDT Adresi Al",
    "ready": "Yatırma adresiniz hazır.",
    "address": "USDT Yatırma Adresi (TRC20):",
    "copy": "Adresi Kopyala",
    "copied": "Adres kopyalandı.",
    "copyFailed": "Lütfen adresi manuel olarak kopyalayın.",
    "unavailable": "Yatırma adresi şu anda kullanılamıyor.",
    "paused": "Şu anda para göndermeyin."
  },
  "ru": {
    "title": "Получить USDT",
    "network": "Сеть: TRC20 (TRON). Только USDT в этой сети.",
    "loading": "Получение адреса...",
    "getAddress": "Получить адрес USDT",
    "ready": "Адрес пополнения готов.",
    "address": "Адрес пополнения USDT (TRC20):",
    "copy": "Копировать адрес",
    "copied": "Адрес скопирован.",
    "copyFailed": "Скопируйте адрес вручную.",
    "unavailable": "Адрес пополнения пока недоступен.",
    "paused": "Пока не отправляйте средства."
  },
  "zh": {
    "title": "接收 USDT",
    "network": "网络：TRC20 (TRON)。仅限此网络的 USDT。",
    "loading": "正在获取地址...",
    "getAddress": "获取 USDT 地址",
    "ready": "充值地址已准备就绪。",
    "address": "USDT 充值地址 (TRC20)：",
    "copy": "复制地址",
    "copied": "地址已复制。",
    "copyFailed": "请手动复制地址。",
    "unavailable": "充值地址暂时不可用。",
    "paused": "目前请勿转入资金。"
  }
};
import { QRCodeSVG } from "qrcode.react";
import InstallApp from './components/InstallApp';

import { Capacitor, registerPlugin } from '@capacitor/core';

const nativePasskey = registerPlugin('VeltrixPasskey');
const isNativeAndroid = Capacitor.getPlatform() === 'android';

async function registerVeltrixPasskey(options) {
  if (isNativeAndroid) {
    const result = await nativePasskey.register({
      options: JSON.stringify(options)
    });
    return result.response;
  }
  return startRegistration({optionsJSON: options});
}

async function authenticateVeltrixPasskey(options) {
  if (isNativeAndroid) {
    const result = await nativePasskey.authenticate({
      options: JSON.stringify(options)
    });
    return result.response;
  }
  return startAuthentication({optionsJSON: options});
}

import SupportCenter from './components/SupportCenter.jsx';
import { getCountryCallingCode, parsePhoneNumberFromString } from 'libphonenumber-js';
import {
  startRegistration,startAuthentication
} from '@simplewebauthn/browser';
import React,{useEffect,useState,useRef} from 'react';
import { VELTRIX_TRANSLATIONS } from './translations.js';
import { vxText, vxUi, vxWithdrawalStatus } from './system-i18n.js';
import './App.css';
import './VeltrixBlue.css';
import MarketChart from './MarketChart.jsx';

const VELTRIX_LANGUAGES = [
  {code:'en',name:'English'},
  {code:'ru',name:'Русский'},
  {code:'tr',name:'Türkçe'},
  {code:'zh',name:'中文'},
  {code:'ur',name:'اردو'},
  {code:'ar',name:'العربية'},
  {code:'fa',name:'فارسی'},
  {code:'ps',name:'پښتو'}
];
const VELTRIX_RTL=['fa','ps','ar','ur'];
const VELTRIX_MENU_LABELS={en:{'خانه':'Home','کیف پول':'Wallet','معامله':'Trade','برداشت':'Withdraw','دعوت دوستان':'Refer Friends','مأموریت‌ها':'Missions','تاریخچه':'History','تأیید هویت':'Verification','تنظیمات':'Settings'},fa:{'خانه':'خانه','کیف پول':'کیف پول','معامله':'معامله','برداشت':'برداشت','دعوت دوستان':'دعوت دوستان','مأموریت‌ها':'مأموریت‌ها','تاریخچه':'تاریخچه','تأیید هویت':'تأیید هویت','تنظیمات':'تنظیمات'},ps:{'خانه':'کور','کیف پول':'بټوه','معامله':'سوداګري','برداشت':'ایستل','دعوت دوستان':'ملګري راوبلئ','مأموریت‌ها':'دندې','تاریخچه':'تاریخچه','تأیید هویت':'هویت تایید','تنظیمات':'ترتیبات'},ar:{'خانه':'الرئيسية','کیف پول':'المحفظة','معامله':'التداول','برداشت':'السحب','دعوت دوستان':'دعوة الأصدقاء','مأموریت‌ها':'المهام','تاریخچه':'السجل','تأیید هویت':'التحقق','تنظیمات':'الإعدادات'},ur:{'خانه':'ہوم','کیف پول':'والٹ','معامله':'ٹریڈنگ','برداشت':'رقم نکالیں','دعوت دوستان':'دوستوں کو بلائیں','مأموریت‌ها':'مشنز','تاریخچه':'تاریخ','تأیید هویت':'شناخت کی تصدیق','تنظیمات':'ترتیبات'},tr:{'خانه':'Ana Sayfa','کیف پول':'Cüzdan','معامله':'Al-Sat','برداشت':'Çekim','دعوت دوستان':'Arkadaş Davet Et','مأموریت‌ها':'Görevler','تاریخچه':'Geçmiş','تأیید هویت':'Kimlik Doğrulama','تنظیمات':'Ayarlar'},ru:{'خانه':'Главная','کیف پول':'Кошелёк','معامله':'Торговля','برداشت':'Вывод','دعوت دوستان':'Пригласить друзей','مأموریت‌ها':'Задания','تاریخچه':'История','تأیید هویت':'Верификация','تنظیمات':'Настройки'},zh:{'خانه':'首页','کیف پول':'钱包','معامله':'交易','برداشت':'提现','دعوت دوستان':'邀请好友','مأموریت‌ها':'任务','تاریخچه':'历史记录','تأیید هویت':'身份验证','تنظیمات':'设置'}};
const API=window.Capacitor?.isNativePlatform?.()
  ? 'https://veltrixwallet.net/api'
  : '/api';

async function request(path,token='',options={}){
  const r=await fetch(API+path,{
    ...options,
    headers:{
      ...(options.body instanceof FormData?{}:{'Content-Type':'application/json'}),
      ...(token?{Authorization:'Bearer '+token}:{}),
      ...(options.headers||{})
    }
  });
  const raw=await r.text();
  let d={};
  try{d=raw?JSON.parse(raw):{};}catch{throw new Error('پاسخ سرور JSON معتبر نیست (HTTP '+r.status+'): '+raw.slice(0,200));}
  if(!raw)throw new Error('سرور پاسخ خالی فرستاد (HTTP '+r.status+').');
  if(!r.ok){const e=new Error(d.message||'خطا در ارتباط با سرور');e.status=r.status;e.code=d.code;e.path=path;throw e;}
  return d;
}


function makeVeltrixAvatar(i){
  const canvas=document.createElement('canvas');
  canvas.width=160;canvas.height=160;
  const ctx=canvas.getContext('2d');
  const colors=['#344c64','#486452','#51456a','#69495b','#355b63','#755b43'];
  const skin=['#e8bd94','#c98e65','#f0c7a7','#e7b48c','#c99171','#f0c9a8'][i];
  ctx.fillStyle=colors[i];
  ctx.fillRect(0,0,160,160);
  const circle=(x,y,r,color)=>{
    ctx.fillStyle=color;
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  };
  if(i>=3){
    ctx.fillStyle='#302521';
    ctx.beginPath();ctx.roundRect(43,25,74,105,35);ctx.fill();
  }
  circle(80,150,53,'#e4e7eb');
  ctx.fillStyle=skin;ctx.fillRect(68,94,24,30);
  circle(80,70,34,skin);
  ctx.fillStyle='#302521';
  ctx.beginPath();
  ctx.ellipse(80,48,35,22,0,Math.PI,Math.PI*2);
  ctx.fill();
  circle(68,72,2.5,'#302521');
  circle(92,72,2.5,'#302521');
  ctx.strokeStyle='#995b50';
  ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(80,84,9,0.2,Math.PI-0.2);ctx.stroke();
  return canvas.toDataURL('image/jpeg',0.9);
}



function VxNotificationSwitch({token,kind,label,language}){
  const [enabled,setEnabled]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');

  useEffect(()=>{
    let active=true;
    request('/notification-settings',token)
      .then(d=>{
        if(active)setEnabled(d.settings[kind]===true);
      })
      .catch(()=>{
        if(active)setError('Unable to load settings');
      })
      .finally(()=>{
        if(active)setLoading(false);
      });
    return ()=>{active=false;};
  },[token,kind]);

  async function toggle(){
    setLoading(true);
    setError('');
    try{
      const next=!enabled;
      await request('/notification-settings',token,{
        method:'POST',
        body:JSON.stringify({kind,enabled:next})
      });
      setEnabled(next);
    }catch(e){
      setError(e.message);
    }finally{
      setLoading(false);
    }
  }

  return <div className="vx-notice-row">
    <div>
      <span>{label}</span>
      {error&&<small role="alert">{vxText(error,language)}</small>}
    </div>
    <button type="button"
      role="switch"
      aria-label={label}
      aria-checked={enabled}
      disabled={loading}
      className={'vx-notice-switch '+(enabled?'on':'')}
      onClick={toggle}>
      <span/>
    </button>
  </div>;
}

function ResendCode({label,onResend,busy}){
  const [remaining,setRemaining]=useState(60);
  useEffect(()=>{
    const until=Date.now()+60000;
    const timer=setInterval(()=>{
      const seconds=Math.max(0,Math.ceil((until-Date.now())/1000));
      setRemaining(seconds);
      if(!seconds)clearInterval(timer);
    },1000);
    return ()=>clearInterval(timer);
  },[]);
  return <button type="button" className="logout" disabled={busy||remaining>0} onClick={onResend}>
    {label}{remaining>0?' ('+remaining+')':''}
  </button>;
}

function WalletApp({language,setLanguage,resetSession,initialMessage}){
  const pageDirection=VELTRIX_RTL.includes(language)?"rtl":"ltr";
  const AUTH_TEXT={en:["Register","Login","Create Account","Welcome","Full Name","Referral Code (Optional)","Email","Password","Please wait","Send Email Verification Code","Log In","Forgot your password?","Six-digit code sent to your email","Verifying...","Verify Email and Create Account","Change Registration Details"],fa:["ثبت‌نام","ورود","ایجاد حساب","خوش آمدید","نام کامل","کد دعوت (اختیاری)","ایمیل","رمز عبور","لطفاً صبر کنید","ارسال کد تأیید ایمیل","ورود به حساب","گذرواژه را فراموش کرده‌اید؟","کد شش‌رقمی ارسال‌شده به ایمیل","در حال تأیید...","تأیید ایمیل و ساخت حساب","تغییر اطلاعات ثبت‌نام"],ps:["ثبت‌نام","ننوتل","حساب جوړول","ښه راغلاست","بشپړ نوم","د بلنې کوډ (اختیاري)","برېښنالیک","پټنوم","مهرباني وکړئ انتظار وکړئ","د برېښنالیک تایید کوډ ولېږئ","ننوتل","پټنوم مو هېر شوی؟","شپږ عددي کوډ ستاسو برېښنالیک ته لېږل شوی","تایید روان دی...","برېښنالیک تایید او حساب جوړ کړئ","د ثبت معلومات بدل کړئ"],ar:["إنشاء حساب","تسجيل الدخول","إنشاء حساب جديد","مرحباً بك","الاسم الكامل","رمز الدعوة (اختياري)","البريد الإلكتروني","كلمة المرور","يرجى الانتظار","إرسال رمز التحقق","دخول","هل نسيت كلمة المرور؟","تم إرسال رمز من ستة أرقام إلى بريدك","جارٍ التحقق...","تأكيد البريد وإنشاء الحساب","تغيير بيانات التسجيل"],ur:["رجسٹر کریں","لاگ ان","اکاؤنٹ بنائیں","خوش آمدید","پورا نام","دعوتی کوڈ (اختیاری)","ای میل","پاس ورڈ","انتظار کریں","تصدیقی کوڈ بھیجیں","اکاؤنٹ میں داخل ہوں","پاس ورڈ بھول گئے؟","چھ ہندسوں کا کوڈ ای میل پر بھیجا گیا","تصدیق ہو رہی ہے...","ای میل کی تصدیق اور اکاؤنٹ بنائیں","رجسٹریشن کی معلومات تبدیل کریں"],tr:["Kayıt Ol","Giriş","Hesap Oluştur","Hoş Geldiniz","Ad Soyad","Davet Kodu (İsteğe Bağlı)","E-posta","Şifre","Lütfen bekleyin","E-posta Doğrulama Kodu Gönder","Hesaba Giriş","Şifrenizi mi unuttunuz?","E-postanıza gönderilen altı haneli kod","Doğrulanıyor...","E-postayı Doğrula ve Hesap Oluştur","Kayıt Bilgilerini Değiştir"],ru:["Регистрация","Вход","Создать аккаунт","Добро пожаловать","Полное имя","Код приглашения (необязательно)","Электронная почта","Пароль","Подождите","Отправить код подтверждения","Войти в аккаунт","Забыли пароль?","Шестизначный код отправлен на вашу почту","Проверка...","Подтвердить почту и создать аккаунт","Изменить данные регистрации"],zh:["注册","登录","创建账户","欢迎","姓名","邀请码（可选）","电子邮箱","密码","请稍候","发送邮箱验证码","登录账户","忘记密码？","已向您的邮箱发送六位验证码","正在验证...","验证邮箱并创建账户","修改注册信息"]};
  const at=i=>AUTH_TEXT[language]?.[i]||AUTH_TEXT.en[i];
  const t=key=>VELTRIX_TRANSLATIONS[language]?.[key]||VELTRIX_TRANSLATIONS.en[key]||key;
  useEffect(()=>{localStorage.setItem("veltrix_language",language);document.documentElement.lang=language;document.documentElement.dir=pageDirection;},[language,pageDirection]);
  const [hideBalance,setHideBalance]=useState(()=>localStorage.getItem('veltrix_hide_balance')==='1');
  useEffect(()=>{localStorage.setItem('veltrix_hide_balance',hideBalance?'1':'0');},[hideBalance]);
  const shownBalance=value=>hideBalance?'••••••':value;
  const touchStartY=useRef(null);
  const [token,setToken]=useState(()=>localStorage.getItem('cw_user_token')||'');
  const [adminToken,setAdminToken]=useState(()=>sessionStorage.getItem('cw_admin_token')||'');
  const [mode,setMode]=useState('register');
  const [name,setName]=useState('');
  const [surname,setSurname]=useState('');
  const [registerCountry,setRegisterCountry]=useState('');
  const [province,setProvince]=useState('');
  const [mobile,setMobile]=useState('');
  const [adminSelectedUser,setAdminSelectedUser]=useState(null);

  const [geoData,setGeoData]=useState(null);
  const [geoError,setGeoError]=useState(false);

  useEffect(()=>{
    if(token||adminToken||mode!=='register'||geoData)return;
    let active=true;
    import('./registration-geo.js')
      .then(data=>{
        if(active){
          setGeoData(data);
          setGeoError(false);
        }
      })
      .catch(()=>{
        if(active)setGeoError(true);
      });
    return ()=>{active=false;};
  },[mode,geoData,token,adminToken]);

  const registrationCountries=geoData?
    geoData.Country.getAllCountries():[];
  const registrationStates=geoData&&registerCountry?
    geoData.State.getStatesOfCountry(registerCountry):[];
  const countryLabel=code=>{
    if(!code)return 'ثبت نشده';
    try{
      return new Intl.DisplayNames([language==='fa'?'fa':language],{type:'region'}).of(code);
    }catch{
      return geoData?.Country.getCountryByCode(code)?.name||code;
    }
  };
  const dialCode=code=>{
    try{return '+'+getCountryCallingCode(code);}
    catch{return '';}
  };
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');

  const [changeCurrentPassword,setChangeCurrentPassword]=useState('');
  const [changeNewPassword,setChangeNewPassword]=useState('');
  const [changeConfirmPassword,setChangeConfirmPassword]=useState('');
  const [changingPassword,setChangingPassword]=useState(false);

  const [registerStep,setRegisterStep]=useState(0);
  const [codeGeneration,setCodeGeneration]=useState(0);
  const [registerCode,setRegisterCode]=useState('');
  const [forgotStep,setForgotStep]=useState(0);
  const [resetCode,setResetCode]=useState('');
  const [newPassword,setNewPassword]=useState('');

  const [refCode,setRefCode]=useState(()=>(new URLSearchParams(window.location.search).get("ref")||"").trim().toUpperCase());
  const [user,setUser]=useState(null);
  const [page,setPage]=useState('خانه');
  const [message,setMessage]=useState(initialMessage);
  const [busy,setBusy]=useState(false);
  const [gatePassword,setGatePassword]=useState('');
  const [gateToken,setGateToken]=useState('');
  const [adminEmail,setAdminEmail]=useState('');
  const [adminPassword,setAdminPassword]=useState('');
  const [adminStep,setAdminStep]=useState(0);
  const [adminUsers,setAdminUsers]=useState([]);
  const [adminResetPasswords,setAdminResetPasswords]=useState({});
  const [adminMissions,setAdminMissions]=useState([]);
  const [adminWithdrawals,setAdminWithdrawals]=useState([]);
  const [adminDeposits,setAdminDeposits]=useState([]);
  const [adminKyc,setAdminKyc]=useState([]);
  const [adminKycPhotos,setAdminKycPhotos]=useState({});
  const [stats,setStats]=useState(null);
  const [wallet,setWallet]=useState(null);
  const [marketCoins,setMarketCoins]=useState([]);
  const [selectedMarketCoin,setSelectedMarketCoin]=useState(null);
  const [tradeSide,setTradeSide]=useState('BUY');
  const [tradeAmount,setTradeAmount]=useState('');
  const [tradeMessage,setTradeMessage]=useState('');
  const [paper,setPaper]=useState(null);
  const paperOwner=user?.id||null;
  const paperState=React.useMemo(()=>{
    if(!paperOwner)return emptyPaper();
    if(paper?.owner===paperOwner)return paper.account;
    try{return readPaper(localStorage.getItem('vx_paper:'+paperOwner));}
    catch{return emptyPaper();}
  },[paperOwner,paper]);
  const tradeRecords=paperOwner?paperState.records:[];
  const f=k=>finalText(language,k);

  const [marketPage,setMarketPage]=useState(1);
  const [marketSearch,setMarketSearch]=useState('');
  const [marketLoading,setMarketLoading]=useState(false);
  const [marketError,setMarketError]=useState('');
  const [history,setHistory]=useState([]);
  const [referral,setReferral]=useState(null);
  const [missions,setMissions]=useState([]);
  const [missionError,setMissionError]=useState(false);
  const [missionBusy,setMissionBusy]=useState(null);
  const missionLock=useRef(false);
  const [missionClock,setMissionClock]=useState(()=>Date.now());
  const [editMission,setEditMission]=useState(null);
  const [withdrawals,setWithdrawals]=useState([]);
  const [deposits,setDeposits]=useState([]);
  const [kycName,setKycName]=useState('');
  const [kycFirstName,setKycFirstName]=useState('');
  const [kycSurname,setKycSurname]=useState('');
  const [kycType,setKycType]=useState('id');
  const [kycSearch,setKycSearch]=useState('');
  const [kycCountries,setKycCountries]=useState([]);
  const [kycPreviews,setKycPreviews]=useState({});

  const [country,setCountry]=useState('');
  const [documentNumber,setDocumentNumber]=useState('');
  const [kycSelfie,setKycSelfie]=useState(null);
  const [kycFront,setKycFront]=useState(null);
  const [kycBack,setKycBack]=useState(null);
  const [amount,setAmount]=useState('');
  const [address,setAddress]=useState('');
  const network='TRC20';
  const [profileName,setProfileName]=useState('');
  const [profilePhoto,setProfilePhoto]=useState('');
  const [userTheme,setUserTheme]=useState('dark');
  const [missionTitle,setMissionTitle]=useState('');
  const [missionDescription,setMissionDescription]=useState('');
  const [missionVideo,setMissionVideo]=useState('');
  const [missionReward,setMissionReward]=useState('2');
  const [missionDuration,setMissionDuration]=useState('30');
  const [siteSettings,setSiteSettings]=useState({siteName:"VELTRIX WALLET",siteTitle:"",siteDescription:"",siteLogo:"",theme:"dark",primaryColor:"#c6a84b",fontFamily:"system",fontSize:16,menuItems:[],menuIcons:{"خانه":"🏠","کیف پول":"👛","معامله":"💱","برداشت":"💸","دعوت دوستان":"👥","مأموریت‌ها":"🎯","تاریخچه":"📜","تأیید هویت":"🛡️","تنظیمات":"⚙️"},siteTexts:{}});



  useEffect(()=>{
    request('/site-settings')
      .then(data=>setSiteSettings(prev=>({...prev,...(data.settings||{})})))
      .catch(()=>{});
  },[]);


  useEffect(()=>{
    if(page!=='مأموریت‌ها')return;
    const timer=setInterval(()=>setMissionClock(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[page]);

  useEffect(()=>{
    if(page !== 'معامله') return;
    let active = true;
    let firstLoad = true;

    const refreshMarket = ()=>{
      if(firstLoad) setMarketLoading(true);
      request('/market/coins?page='+marketPage+'&per_page=100')
        .then(data=>{
          if(!active)return;
          const coins=data.coins||[];
          setMarketCoins(coins);
          setSelectedMarketCoin(prev=>{
            if(!prev)return coins.find(c=>(c.symbol||'').toLowerCase()==='btc')||coins[0]||null;
            return coins.find(c=>(c.symbol||'').toLowerCase()===(prev.symbol||'').toLowerCase())||prev;
          });
          setMarketError('');
        })
        .catch(e=>{if(active)setMarketError(e.message||'دریافت قیمت‌ها ناموفق بود.');})
        .finally(()=>{if(active){setMarketLoading(false);firstLoad=false;}});
    };

    refreshMarket();
    const timer=setInterval(refreshMarket,31000);
    return ()=>{
      active=false;
      clearInterval(timer);
    };
  },[page,marketPage]);

  const loadUser=React.useCallback((t,active=()=>true)=>{
    return request("/me",t).then(async me=>{
      if(!active())return;
      setUser(me.user);
      setUserTheme(me.user.theme==='light'?'light':'dark');
      setProfileName(me.user.name===me.user.email?'':(me.user.name||''));
      setProfilePhoto(me.user.profilePhoto||'');

      const results=await Promise.allSettled([
        request('/wallet',t),
        request('/history',t),
        request('/referral',t),
        request('/missions',t),
        request('/withdrawals',t)
      ]);

      if(!active())return;
      const value=i=>results[i].status==='fulfilled'?results[i].value:{};
      const w=value(0),h=value(1),r=value(2),m=value(3),wd=value(4);

      setWallet(w);
      if (Array.isArray(w.deposits) && !w.wallets) setDeposits(w.deposits);
      else request('/deposits',t).then(d=>active()&&setDeposits(d.deposits||[])).catch(()=>active()&&setDeposits([]));
      setHistory(h.transactions||[]);
      setReferral({
        ...r,
        referralCode:r.referralCode||me.user.referralCode||'',
        loadError:results[2].status==='rejected'
      });
      setMissions((m.missions||[]).map(x=>({...x,readyAt:Date.now()+Number(x.remainingSeconds||0)*1000})));
      setMissionError(results[3].status==='rejected');
      setWithdrawals(wd.withdrawals||[]);
    });
  },[setProfileName,setProfilePhoto]);

  useEffect(()=>{
    if(!token){localStorage.removeItem('cw_user_token');return;}
    localStorage.setItem('cw_user_token',token);
    let current=true;
    loadUser(token,()=>current).catch(e=>{
      if(!current)return;
      if(e.status===401||e.status===403){
        localStorage.removeItem('cw_user_token');
        resetSession(e.message);
        return;
      }
      setMessage((e.message||'خطا در دریافت اطلاعات حساب')+' | مسیر: '+(e.path||'نامشخص')+' | کد: '+(e.status||'نامشخص'));
    });
    return ()=>{current=false;};
  },[token,resetSession,loadUser]);


  const [passkeyPassword,setPasskeyPassword]=useState('');
  async function managePasskey(remove=false){
    if(!isNativeAndroid && !window.PublicKeyCredential){
      setMessage('مرورگر از Passkey پشتیبانی نمی‌کند.');
      return;
    }
    const current=passkeyPassword;
    if(!current){
      setMessage('رمز فعلی را وارد کنید.');
      return;
    }
    setPasskeyPassword('');
    setBusy(true);
    try{
      const post=(path,data)=>request(path,token,{
        method:'POST',body:JSON.stringify(data)
      });
      if(remove){
        const d=await post('/passkey/remove',{password:current});
        setMessage(d.message);
        return;
      }
      const d=await post('/passkey/register-options',{password:current});
      const response=await registerVeltrixPasskey(d.options);
      const result=await post('/passkey/register-verify',{
        id:d.id,response
      });
      setMessage(result.message);
    }catch(e){setMessage(e.message);}
    finally{setBusy(false);}
  }

  async function biometricLogin(){
    if(!email.trim()){
      setMessage('ابتدا ایمیل حساب را وارد کنید.');
      return;
    }
    if(!isNativeAndroid && !window.PublicKeyCredential){
      setMessage('مرورگر از Passkey پشتیبانی نمی‌کند.');
      return;
    }
    setBusy(true);
    try{
      const post=(path,data)=>request(path,'',{
        method:'POST',body:JSON.stringify(data)
      });
      const d=await post('/passkey/login-options',{email});
      const response=await authenticateVeltrixPasskey(d.options);
      const result=await post('/passkey/login-verify',{
        email,id:d.id,response
      });
      setToken(result.token);
      setUser(result.user);
      setName(result.user.name||'');
      setMessage(result.message);
    }catch(e){setMessage(e.message);}
    finally{setBusy(false);}
  }


  useEffect(()=>{
    if(!token || !user?.id)return;

    let active=true;
    let running=false;
    const key='vx_notice_status_'+user.id;

    async function checkNotices(){
      if(running || !active)return;
      running=true;

      try{
        const pref=await request('/notification-settings',token);
        const [d,w]=await Promise.all([
          request('/deposits',token),
          request('/withdrawals',token)
        ]);

        if(!active)return;

        const items=[
          ...(d.deposits||[]).map(x=>({...x,kind:'deposit'})),
          ...(w.withdrawals||[]).map(x=>({...x,kind:'withdrawal'}))
        ];

        const saved=localStorage.getItem(key);
        const previous=JSON.parse(saved||'{}');
        const next={...previous};
        const notices=[];

        for(const item of items){
          const k=item.kind+':'+item.id;
          next[k]=item.status;

          if(!saved || previous[k]===item.status)continue;
          if(!pref.settings[item.kind])continue;

          const label=item.kind==='deposit'?'واریز':'برداشت';

          const statuses={
            pending:'ثبت شد؛ در انتظار بررسی',
            approved:'توسط مدیر تأیید شد',
            rejected:'رد شد'
          };

          if(statuses[item.status]){
            notices.push(
              label+' '+item.amount+' USDT — '+statuses[item.status]
            );
          }
        }

        localStorage.setItem(key,JSON.stringify(next));

        if(notices.length && active){
          setMessage(notices.join(' | '));
        }
      }catch{
        // Retry on next interval.
      }finally{
        running=false;
      }
    }

    checkNotices();
    const timer=setInterval(()=>{if(!document.hidden)checkNotices();},30000);

    return ()=>{
      active=false;
      clearInterval(timer);
    };
  },[token,user?.id]);

  async function auth(e){
    e.preventDefault();setBusy(true);setMessage(t("checking"));
    try{
      if(adminStep===1){
        const d=await request('/admin/gate','',{method:'POST',body:JSON.stringify({password:gatePassword})});
        setGateToken(d.gateToken);setAdminStep(2);setMessage('');return;
      }
      if(adminStep===2){
        const d=await request('/admin/login','',{method:'POST',headers:{Authorization:'Bearer '+gateToken},body:JSON.stringify({email:adminEmail,password:adminPassword})});
        setAdminToken(d.token);setAdminStep(0);setMessage('');return;
      }
      if(mode==='register'){
        if(!geoData||!registerCountry||!province){
          throw new Error('کشور و ولایت را انتخاب کنید.');
        }
        const phone=parsePhoneNumberFromString(mobile,registerCountry);
        if(!phone?.isValid()||phone.country!==registerCountry){
          throw new Error('شماره موبایل معتبر وارد کنید.');
        }
        const d=await request('/register','',{
          method:'POST',
          body:JSON.stringify({
            name,surname,country:registerCountry,province,
            mobile:phone.number,
            email,password,referralCode:refCode
          })
        });
        setRegisterCode('');setCodeGeneration(n=>n+1);
        setRegisterStep(1);setMessage(d.message||'کد تأیید به ایمیل شما ارسال شد.');return;
      }
      const d=await request('/login','',{method:'POST',body:JSON.stringify({email,password})});
      setToken(d.token);setUser(d.user);setName(d.user.name||'');setMessage(t("loginSuccess"));
    }catch(e){setMessage(e.message);}
    finally{setBusy(false);}
  }

  async function verifyRegistration(e){
    e.preventDefault();setBusy(true);setMessage('در حال تأیید ایمیل...');
    try{
      const d=await request('/register/verify','',{method:'POST',body:JSON.stringify({email,code:registerCode})});
      setToken(d.token);setUser(d.user);setName(d.user.name||'');
      setRegisterStep(0);setRegisterCode('');setMessage(d.message||'ثبت‌نام موفق بود.');
    }catch(e){setMessage(e.message);}
    finally{setBusy(false);}
  }

  async function sendResetCode(e){
    e.preventDefault();
    setBusy(true);
    setMessage('در حال ارسال کد...');
    try{
      const d=await request('/password/forgot','',{method:'POST',body:JSON.stringify({email})});
      setForgotStep(2);
      setMessage(d.message||'کد بازیابی ارسال شد.');
    }catch(e){setMessage(e.message);}
    finally{setBusy(false);}
  }

  async function submitPasswordReset(e){
    e.preventDefault();
    setBusy(true);
    setMessage('در حال تغییر رمز...');
    try{
      const d=await request('/password/reset','',{method:'POST',body:JSON.stringify({email,code:resetCode,newPassword})});
      setForgotStep(0);
      setMode('login');
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setMessage(d.message||'رمز تغییر کرد. اکنون وارد شوید.');
    }catch(e){setMessage(e.message);}
    finally{setBusy(false);}
  }

  async function refreshUser(){
    if(!token)return;
    try{await loadUser(token);setMessage(t('informationUpdated'));}
    catch(e){setMessage(e.message);}
  }

  async function submitTrade(e){
    e.preventDefault();
    if(!paperOwner||!selectedMarketCoin)return;
    try{
      const account=paperOrder(paperState,{
        symbol:String(selectedMarketCoin.symbol||'').toUpperCase(),
        side:tradeSide,amount:Number(tradeAmount),
        price:Number(selectedMarketCoin.current_price),
        id:crypto.randomUUID(),createdAt:new Date().toISOString()
      });
      localStorage.setItem('vx_paper:'+paperOwner,JSON.stringify(account));
      setPaper({owner:paperOwner,account});
      setTradeAmount('');setTradeMessage(f('demoRecorded'));
    }catch(error){setTradeMessage(f(error.message==='insufficientDemo'?'insufficientDemo':'invalidOrder'));}
  }


  const loadAdmin=React.useCallback((t,active=()=>true)=>{
    return Promise.all([
      request('/admin/users',t),request('/admin/stats',t),
      request('/admin/missions',t),request('/admin/withdrawals',t),request('/admin/deposits',t),
      request('/admin/kyc',t),request('/admin/settings',t)
    ]).then(([u,s,m,w,d,k,settings])=>{
      if(!active())return;
      setAdminUsers(u.users||[]);setStats(s);setAdminMissions(m.missions||[]);
      setAdminWithdrawals(w.withdrawals||[]);setAdminDeposits(d.deposits||[]);setAdminKyc(k.submissions||[]);
      setSiteSettings(prev=>({...prev,...(settings.settings||{})}));
    });
  },[]);
  useEffect(()=>{
    if(!adminToken){sessionStorage.removeItem('cw_admin_token');return;}
    sessionStorage.setItem('cw_admin_token',adminToken);
    let current=true;
    loadAdmin(adminToken,()=>current).catch(e=>{
      if(!current)return;
      sessionStorage.removeItem('cw_admin_token');
      setAdminToken('');
      setAdminUsers([]);
      setStats(null);
      setMessage(e.message);
    });
    return ()=>{current=false;};
  },[adminToken,loadAdmin]);
  async function adminAction(path,body){
    try{
      await request(path,adminToken,{method:'POST',body:JSON.stringify(body)});
      await loadAdmin(adminToken);
      setMessage('عملیات با موفقیت انجام شد.');
    }catch(e){setMessage(e.message);}
  }

  async function showKycPhoto(id,kind){
    const key=id+':'+kind;
    try{
      const r=await fetch(API+'/admin/kyc/'+encodeURIComponent(id)+'/photo/'+kind,{headers:{Authorization:'Bearer '+adminToken}});
      if(!r.ok) throw new Error('دریافت عکس ناموفق بود.');
      const url=URL.createObjectURL(await r.blob());
      setAdminKycPhotos(prev=>({...prev,[key]:url}));
    }catch(e){setMessage(e.message);}
  }


  function navigate(next){
    if(next===page)return;
    setPage(next);
    if(next==='مأموریت‌ها')setMissionClock(Date.now());
    if(next!=='تأیید هویت'||!user)return;
    const cleanName=value=>{
      const v=String(value||'').trim();
      return v.includes('@')?'':v;
    };
    const first=cleanName(user.firstName)||cleanName(user.name);
    const last=cleanName(user.surname);
    setKycFirstName(first);
    setKycSurname(last);
    setKycName([first,last].filter(Boolean).join(' '));
    setCountry(user.country||'');
    import('./kyc-countries.json').then(m=>setKycCountries(m.default))
      .catch(()=>setMessage('بارگذاری کشورها ناموفق بود.'));
  }

  async function submitKyc(e){
    e.preventDefault();
    if(!kycSelfie||!kycFront||(kycType!=='passport'&&!kycBack)){
      setMessage('لطفاً تمام تصاویر الزامی را انتخاب کنید.');
      return;
    }
    try{
      const form=new FormData();
      if(!kycFirstName.trim()||!kycSurname.trim()||
         kycName.includes('@')){
        throw new Error('نام و تخلص واقعی خود را وارد کنید.');
      }
      form.append('fullName',kycName.trim());
      form.append('country',country);
      form.append('documentNumber',documentNumber);
      form.append('selfie',kycSelfie);
      form.append('documentFront',kycFront);
      form.append('documentType',kycType);
      if(kycType!=='passport'&&kycBack)
        form.append('documentBack',kycBack);
      await request('/kyc',token,{method:'POST',body:form});
      await refreshUser();
      setKycSelfie(null);setKycFront(null);setKycBack(null);setKycPreviews({});
      setMessage('درخواست احراز هویت همراه با مدارک ثبت شد.');
    }catch(e){setMessage(e.message);}
  }

  // VELTRIX_WITHDRAWAL_RETRY_PROTECTION
  async function submitWithdrawal(e){
    e.preventDefault();

    if(!user?.id || !token)return;

    const form=e.currentTarget;
    if(form.dataset.withdrawalBusy==='true')return;

    form.dataset.withdrawalBusy='true';

    const buttons=Array.from(
      form.querySelectorAll('button[type="submit"],button:not([type])')
    ).filter(b=>!b.disabled);

    buttons.forEach(b=>b.disabled=true);

    const key='vx_pending_withdrawal_'+user.id;
    let submittedId;

    try{
      const payload={
        amount:Number(amount),
        address:String(address).trim(),
        network:String(network).trim().toUpperCase()
      };

      // VELTRIX_WITHDRAWAL_INPUT_VALIDATION
      if(
        !Number.isFinite(payload.amount) ||
        payload.amount<=0 ||
        !Number.isSafeInteger(
          Math.round(payload.amount*1e6)
        ) ||
        Number(payload.amount.toFixed(6))!==payload.amount
      ){
        setMessage('مبلغ برداشت نامعتبر است.');
        return;
      }

      if(payload.network!=='TRC20'){
        setMessage('شبکه برداشت باید TRC20 باشد.');
        return;
      }

      if(!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(payload.address)){
        setMessage('آدرس کیف پول TRON نامعتبر است.');
        return;
      }

      const alphabet=
        '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

      let n=0n;

      for(const c of payload.address){
        n=n*58n+BigInt(alphabet.indexOf(c));
      }

      let hex=n.toString(16);

      if(hex.length%2)hex='0'+hex;

      const bytes=Uint8Array.from(
        hex.match(/../g).map(x=>parseInt(x,16))
      );

      if(bytes.length!==25 || bytes[0]!==65){
        setMessage('آدرس TRON نامعتبر است.');
        return;
      }

      const first=await crypto.subtle.digest(
        'SHA-256',bytes.slice(0,21)
      );

      const second=new Uint8Array(
        await crypto.subtle.digest('SHA-256',first)
      );

      if(!bytes.slice(21).every((b,i)=>b===second[i])){
        setMessage('آدرس TRON معتبر نیست.');
        return;
      }

      const signature=JSON.stringify(payload);
      let pending=JSON.parse(
        localStorage.getItem(key)||'null'
      );

      if(pending && pending.signature!==signature){
        setMessage('یک درخواست قبلی هنوز تعیین تکلیف نشده است. ابتدا همان مبلغ، آدرس و شبکه را دوباره ارسال کنید.');
        return;
      }

      if(!pending){
        pending={
          signature,
          requestId:crypto.randomUUID()
        };

        localStorage.setItem(
          key,JSON.stringify(pending)
        );
      }

      submittedId=pending.requestId;
      const result=await request(
        '/withdrawals',
        token,
        {
          method:'POST',
          body:JSON.stringify({
            ...payload,
            requestId:pending.requestId
          })
        }
      );

      clearSettledRequest(localStorage,key,submittedId);

      setAmount('');
      setAddress('');

      setMessage(
        result.message||'درخواست برداشت ثبت شد.'
      );

      try{
        await refreshUser();
      }catch{
        setMessage('برداشت ثبت شد؛ برای مشاهده موجودی جدید صفحه را تازه کنید.');
      }

    }catch(error){
      if(clearSettledRequest(localStorage,key,submittedId,error)){
        setMessage(error.message);
      }else if(error.status===400 || error.status===403){
        setMessage(error.message+' — وضعیت درخواست قبلی را بررسی کنید.');
      }else{
        setMessage(error.message+' — برای بررسی مجدد، همان اطلاعات برداشت را ارسال کنید.');
      }
    }finally{
      delete form.dataset.withdrawalBusy;
      buttons.forEach(b=>b.disabled=false);
    }
  }


  const missionRemaining=m=>m.startId?Math.max(0,Math.ceil(((m.readyAt||0)-missionClock)/1000)):null;
  async function reloadMissions(){
    const d=await request('/missions',token);
    setMissions((d.missions||[]).map(m=>({...m,readyAt:Date.now()+Number(m.remainingSeconds||0)*1000})));
    setMissionError(false);
  }
  async function startMission(m){
    if(missionLock.current)return;
    missionLock.current=true;setMissionBusy(m.id);
    try{
      const d=await request('/missions/'+encodeURIComponent(m.id)+'/start',token,{method:'POST',body:'{}'});
      setMissionClock(Date.now());
      setMissions(old=>old.map(x=>x.id===m.id?{...x,...d,readyAt:Date.now()+Number(d.remainingSeconds||0)*1000}:x));
    }catch(e){setMessage(e.message);}
    finally{missionLock.current=false;setMissionBusy(null);}
  }
  async function completeMission(m){
    if(missionLock.current)return;
    missionLock.current=true;setMissionBusy(m.id);
    try{
      await request('/missions/'+encodeURIComponent(m.id)+'/complete',token,{method:'POST',body:JSON.stringify({startId:m.startId})});
      await refreshUser();
      setMessage('پاداش مأموریت ثبت شد.');
    }catch(e){setMessage(e.message);await reloadMissions().catch(()=>{});}
    finally{missionLock.current=false;setMissionBusy(null);}
  }

  async function handleTopAvatarChange(e){
    const file=e.target.files?.[0];
    if(!file)return;
    if(file.size>5*1024*1024){
      setMessage(t('photoTooLarge'));
      e.target.value='';
      return;
    }
    const reader=new FileReader();
    reader.onload=()=>{
      const img=new Image();
      img.onload=async()=>{
        try{
          const canvas=document.createElement('canvas');
          const scale=Math.min(1,256/Math.max(img.width,img.height));
          canvas.width=Math.round(img.width*scale);
          canvas.height=Math.round(img.height*scale);
          canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
          const photo=canvas.toDataURL('image/jpeg',0.75);
          const d=await request('/profile',token,{method:'PUT',body:JSON.stringify({name:profileName,profilePhoto:photo})});
          setProfilePhoto(photo);
          setUser(d.user);
          setMessage('عکس پروفایل ذخیره شد.');
        }catch(err){setMessage(err.message);}
      };
      img.onerror=()=>setMessage(t('photoReadError'));
      img.src=reader.result;
    };
    reader.onerror=()=>setMessage(t('fileReadError'));
    reader.readAsDataURL(file);
    e.target.value='';
  }

  async function toggleUserTheme(target){
    const previous=userTheme;
    const next=target==='dark'||target==='light'?target:previous==='dark'?'light':'dark';
    setUserTheme(next);
    try{
      const d=await request('/profile',token,{method:'PUT',body:JSON.stringify({theme:next})});
      setUser(d.user);
    }catch(e){
      setUserTheme(previous);
      setMessage(e.message||'ذخیره حالت نمایش ناموفق بود.');
    }
  }

  async function saveProfile(e){
    e.preventDefault();
    try{
      const d=await request('/profile',token,{method:'PUT',body:JSON.stringify({name:profileName,profilePhoto})});
      setUser(d.user);setMessage('پروفایل به‌روز شد.');
    }catch(e){setMessage(e.message);}
  }

  async function createMission(e){
    e.preventDefault();
    const body={title:missionTitle,description:missionDescription,videoUrl:missionVideo,reward:Number(missionReward),durationSeconds:Number(missionDuration),...(editMission?{}:{active:true})};
    try{
      await request('/admin/missions'+(editMission?'/'+encodeURIComponent(editMission):''),adminToken,{method:editMission?'PATCH':'POST',body:JSON.stringify(body)});
      await loadAdmin(adminToken);setEditMission(null);
      setMissionTitle('');setMissionDescription('');setMissionVideo('');
      setMessage('عملیات با موفقیت انجام شد.');
    }catch(e){setMessage(e.message);}
  }
  function selectMission(m){
    setEditMission(m.id);setMissionTitle(m.title||'');setMissionDescription(m.description||'');
    setMissionVideo(m.videoUrl||'');setMissionReward(String(m.reward));setMissionDuration(String(m.durationSeconds));
  }
  async function toggleMission(m){
    try{await request('/admin/missions/'+encodeURIComponent(m.id),adminToken,{method:'PATCH',body:JSON.stringify({active:!m.active})});await loadAdmin(adminToken);}
    catch(e){setMessage(e.message);}
  }

  function openAdmin(){
    setAdminStep(1);setGatePassword('');setGateToken('');
    setAdminEmail('');setAdminPassword('');setMessage('');
  }

  async function enterAdmin(){
    try{await loadAdmin(adminToken);setMessage('');}
    catch(e){setMessage(e.message);}
  }


  async function changeUserPassword(e){
    e.preventDefault();
    if(changingPassword)return;
    if(changeNewPassword.length<8 || changeNewPassword.length>128){
      setMessage('رمز جدید باید حداقل ۸ و حداکثر ۱۲۸ حرف باشد.');
      return;
    }
    if(changeNewPassword!==changeConfirmPassword){
      setMessage('تکرار رمز جدید مطابقت ندارد.');
      return;
    }
    if(changeCurrentPassword===changeNewPassword){
      setMessage('رمز جدید باید با رمز فعلی متفاوت باشد.');
      return;
    }
    setChangingPassword(true);
    try{
      const r=await request('/password/change',token,{
        method:'POST',
        body:JSON.stringify({currentPassword:changeCurrentPassword,newPassword:changeNewPassword})
      });
      setChangeCurrentPassword('');
      setChangeNewPassword('');
      setChangeConfirmPassword('');
      localStorage.removeItem('cw_user_token');
      resetSession(r.message||'رمز تغییر کرد. دوباره وارد شوید.');
    }catch(err){
      setMessage(err.message||'تغییر رمز انجام نشد.');
    }finally{
      setChangingPassword(false);
    }
  }

function logout(){
    localStorage.removeItem('cw_user_token');
    resetSession('');
  }

  if(adminToken&&!adminUsers.length&&!stats){
    return <main className={"app dashboard theme-"+userTheme} dir={pageDirection}>


      <h2>{vxUi("در حال دریافت اطلاعات مدیریت...",language)}</h2>
      <button className="submit" onClick={enterAdmin}>{vxUi("بارگذاری پنل",language)}</button>

    <section className="panel">
      <h2>{vxUi("درخواست‌های واریز",language)}</h2>
      {adminDeposits.length===0&&<p>{vxUi("درخواستی برای واریز ثبت نشده است.",language)}</p>}
      {adminDeposits.map(d=><div className="coin" key={d.id}>
        <div>
          <strong>{d.amount} USDT</strong>
          <small>{t('paymentMethod')}: {d.method} • {t('network')}: {d.network}</small>
          <small>{t('reference')}: {d.reference}</small>
          <small>{vxUi("شناسه کاربر",language)}: {d.userId}</small>
          <small>{t('status')}: {['pending','approved','rejected'].includes(d.status)?t(d.status):d.status}</small>
        </div>
        {d.status==='pending'&&<>
          <button onClick={()=>adminAction('/admin/deposits/'+d.id+'/review',{action:'approve'})}>{vxUi("تأیید و افزودن به موجودی",language)}</button>
          <button onClick={()=>adminAction('/admin/deposits/'+d.id+'/review',{action:'reject'})}>{vxUi("رد درخواست",language)}</button>
        </>}
      </div>)}
    </section>

    <p>{vxText(message,language)}</p>
    </main>;
  }

  if(adminToken)return <main className="app dashboard admin-dashboard" dir={pageDirection}>


    <header className="topbar">
      <strong>{vxUi("پنل مدیریت VELTRIX WALLET",language)}</strong>
      <button className="logout" onClick={async()=>{
        try {
          await request('/admin/logout',adminToken,{method:'POST'});
          sessionStorage.removeItem('cw_admin_token');
          resetSession('خروج مدیر موفق بود.');
        } catch(e) {
          setMessage('خروج انجام نشد: '+e.message);
        }
      }}>{vxUi("خروج مدیر",language)}</button>
    </header>
    <section className="balance-card">
      <p>{vxUi("مدیریت صرافی",language)}</p>
      <h1>{stats?.totalUsers??adminUsers.length}</h1>
      <p>{vxUi("تعداد کاربران",language)}</p>
      <button className="submit" onClick={enterAdmin}>{vxUi("تازه‌سازی اطلاعات",language)}</button>
    </section>
    <section className="panel">
      <h2>{vxUi("تنظیمات ظاهری سایت",language)}</h2>
      <label>{vxUi("نام سایت",language)}</label>
      <input value={siteSettings.siteName||""} onChange={e=>setSiteSettings(v=>({...v,siteName:e.target.value}))}/>
      <label>{vxUi("عنوان اصلی",language)}</label>
      <input value={siteSettings.siteTitle||""} onChange={e=>setSiteSettings(v=>({...v,siteTitle:e.target.value}))}/>
      <label>{vxUi("توضیحات سایت",language)}</label>
      <textarea value={siteSettings.siteDescription||""} onChange={e=>setSiteSettings(v=>({...v,siteDescription:e.target.value}))}/>
      <label>{vxUi("لینک تصویر لوگو",language)}</label>
      <input value={siteSettings.siteLogo||""} onChange={e=>setSiteSettings(v=>({...v,siteLogo:e.target.value}))}/>
      <label>{vxUi("رنگ اصلی",language)}</label>
      <input type="color" value={siteSettings.primaryColor||"#c6a84b"} onChange={e=>setSiteSettings(v=>({...v,primaryColor:e.target.value}))}/>
      <label>{vxUi("حالت نمایش",language)}</label>
      <select value={siteSettings.theme||"dark"} onChange={e=>setSiteSettings(v=>({...v,theme:e.target.value}))}>
        <option value="dark">{vxUi("شب",language)}</option>
        <option value="light">{vxUi("روز",language)}</option>
        <option value="auto">{vxUi("خودکار",language)}</option>
      </select>
      <label>{vxUi("اندازه فونت",language)}</label>
      <input type="number" min="12" max="24" value={siteSettings.fontSize||16} onChange={e=>setSiteSettings(v=>({...v,fontSize:Number(e.target.value)}))}/>
      <button className="submit" onClick={async()=>{
        try{
          const r=await request("/admin/settings",adminToken,{method:"PATCH",body:JSON.stringify(siteSettings)});
          setSiteSettings(v=>({...v,...(r.settings||{})}));
          setMessage(r.message||"تنظیمات ذخیره شد.");
        }catch(e){setMessage(e.message);}
      }}>{vxUi("ذخیره تنظیمات سایت",language)}</button>
    </section>

    <section className="panel">
      <h2>{vxUi("مدیریت منوی سایت",language)}</h2>
      <p>{vxUi("ترتیب نمایش گزینه‌ها را تنظیم کن یا گزینه‌های موجود را اضافه و حذف کن.",language)}</p>
      {(Array.isArray(siteSettings.menuItems)&&siteSettings.menuItems.length?siteSettings.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات']).map((item,index)=><div className="coin" key={item}>
        <strong>{vxText(item,language)}</strong>
        <select value={siteSettings.menuIcons?.[item]||"📌"} onChange={e=>setSiteSettings(v=>({...v,menuIcons:{...(v.menuIcons||{}),[item]:e.target.value}}))}>
          {["🏠","👛","💸","👥","🎯","📜","🛡️","⚙️","💱","🔔","📊","⭐","📩","🌐","📌"].map(icon=><option key={icon} value={icon}>{icon}</option>)}
        </select>
        <div>
          <button type="button" disabled={index===0} onClick={()=>setSiteSettings(v=>{const a=[...(v.menuItems?.length?v.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات'])];[a[index-1],a[index]]=[a[index],a[index-1]];return {...v,menuItems:a};})}>↑</button>
          <button type="button" disabled={index===((siteSettings.menuItems?.length||8)-1)} onClick={()=>setSiteSettings(v=>{const a=[...(v.menuItems?.length?v.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات'])];[a[index+1],a[index]]=[a[index],a[index+1]];return {...v,menuItems:a};})}>↓</button>
          <button type="button" onClick={()=>setSiteSettings(v=>({...v,menuItems:(v.menuItems?.length?[...v.menuItems]:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات']).filter((_,i)=>i!==index)}))}>{vxUi("حذف",language)}</button>
        </div>
      </div>)}
      <select id="add-site-menu-item" defaultValue="">
        <option value="">{vxUi("افزودن گزینه موجود...",language)}</option>
        {['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات'].filter(x=>!(siteSettings.menuItems||[]).includes(x)).map(x=><option key={x} value={x}>{vxText(x,language)}</option>)}
      </select>
      <button type="button" onClick={()=>{const el=document.getElementById('add-site-menu-item');if(el?.value){setSiteSettings(v=>({...v,menuItems:[...(v.menuItems?.length?v.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات']),el.value]}));el.value='';}}}>{vxUi("افزودن گزینه",language)}</button>
      <button className="submit" onClick={async()=>{try{const r=await request('/admin/settings',adminToken,{method:'PATCH',body:JSON.stringify({menuItems:siteSettings.menuItems||['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات'],menuIcons:siteSettings.menuIcons||{}})});setMessage(r.message||'منو ذخیره شد.');}catch(e){setMessage(e.message);}}}>{vxUi("ذخیره منو",language)}</button>
    </section>
<section className="panel">
      <h2>{vxUi("کاربران",language)}</h2>
      {adminUsers.map(u=><div className="coin" key={u.id}>
        <div>
          <button type="button"
            onClick={()=>setAdminSelectedUser(v=>v===u.id?null:u.id)}>
            {u.name} {u.surname||''} — {vxUi("جزئیات",language)}
          </button>
          <small>{u.email}</small>
          <small>{vxUi("شناسه",language)}: {u.id}</small>
        </div>
        {adminSelectedUser===u.id&&
          <div className="vx-user-details">
            {[
              [t('firstName'),u.firstName||u.name],
              [t('lastName'),u.surname],
              [t('country'),countryLabel(u.country)],
              [t('province'),u.province],
              [t('mobileNumber'),u.mobile],
              [vxUi("تأیید موبایل",language),vxUi("تأیید نشده",language)],
              [t('email'),u.email],
              [t('referralCode'),u.referralCode],
              ['شناسه معرف',u.referredBy],
              [t('invitedCount'),adminUsers.filter(x=>x.referredBy===u.id).length],
              ['تاریخ ثبت‌نام',u.createdAt],
              [t('kyc'),u.kycStatus],
              ['وضعیت حساب',u.status],
              [vxUi("موجودی",language),(u.balance||0)+' USDT']
            ].map(([label,value])=>
              <div className="vx-user-detail" key={label}>
                <small>{vxUi(label,language)}</small>
                <strong>{value??t('notRecorded')}</strong>
              </div>
            )}
          </div>
        }
        <div className="coin-right"><small>{u.kycStatus}</small><small>{u.balance||0} USDT</small></div>
        <input type="password" autoComplete="new-password" minLength="8" placeholder={vxUi("رمز جدید، حداقل ۸ حرف",language)} value={adminResetPasswords[u.id]||''} onChange={e=>setAdminResetPasswords(v=>({...v,[u.id]:e.target.value}))}/>
        <button onClick={async()=>{const pw=adminResetPasswords[u.id]||'';if(pw.length<8){setMessage('رمز جدید باید حداقل ۸ حرف باشد.');return;}if(!window.confirm(vxUi("رمز این کاربر تغییر کند؟ نشست‌های قبلی او باطل می‌شود.",language)))return;try{const r=await request('/admin/users/'+encodeURIComponent(u.id)+'/password',adminToken,{method:'POST',body:JSON.stringify({newPassword:pw})});setMessage(r.message||'رمز تغییر کرد.');setAdminResetPasswords(v=>({...v,[u.id]:''}));}catch(e){setMessage(e.message);}}}>{vxUi("تعیین رمز جدید",language)}</button>
        <button onClick={()=>adminAction('/admin/users/'+u.id+'/status',{status:u.status==='blocked'?'active':'blocked'})}>
          {u.status==='blocked'?vxUi("فعال‌سازی",language):vxUi("مسدودکردن",language)}
        </button>
      </div>)}
    </section>
    <section className="panel">
      <h2>{vxUi("درخواست‌های احراز هویت",language)}</h2>
      {adminKyc.map(k=><div className="coin" key={k.id}>
        <div>
          <strong>{k.fullName}</strong>
          <small>{k.country} • {k.documentNumber}</small>
          {[['selfie','عکس سلفی'],['documentFront','روی مدرک'],['documentBack','پشت مدرک']].map(([kind,label])=><div key={kind}>
            <button type="button" disabled={!k.photos?.[kind]} onClick={()=>showKycPhoto(k.id,kind)}>{vxUi(label,language)} — {k.photos?.[kind]?vxUi("نمایش عکس",language):vxUi("عکس موجود نیست",language)}</button>
            {adminKycPhotos[k.id+':'+kind]&&<img src={adminKycPhotos[k.id+':'+kind]} alt={vxUi(label,language)} style={{display:'block',width:'100%',maxWidth:'280px',height:'auto',marginTop:'8px',borderRadius:'10px'}}/>}
          </div>)}
        </div>
        {k.status==='pending'&&<>
          <button onClick={()=>adminAction('/admin/kyc/'+k.id+'/review',{action:'approve'})}>{vxUi("تأیید",language)}</button>
          <button onClick={()=>{
            const reason=window.prompt(t('reviewReason'));
            if(reason!==null)adminAction('/admin/kyc/'+k.id+'/review',{action:'reject',reason:reason.trim()});
          }}>{vxUi("رد",language)}</button>
        </>}
        {k.status!=='pending'&&<small>{t('status')}: {['pending','approved','rejected'].includes(k.status)?t(k.status):k.status}</small>}
      </div>)}
    </section>
    <section className="panel">
      <h2>{editMission?f("edit"):vxUi("ساخت مأموریت جدید",language)}</h2>
      <form onSubmit={createMission}>
        <label>{vxUi("عنوان مأموریت",language)}</label>
        <input value={missionTitle} onChange={e=>setMissionTitle(e.target.value)} required/>
        <label>{vxUi("توضیحات",language)}</label>
        <input value={missionDescription} onChange={e=>setMissionDescription(e.target.value)}/>
        <label>{vxUi("لینک ویدیو",language)}</label>
        <input value={missionVideo} onChange={e=>setMissionVideo(e.target.value)}/>
        <label>{vxUi("پاداش USDT",language)}</label>
        <input type="number" min="0.000001" step="0.000001" value={missionReward} onChange={e=>setMissionReward(e.target.value)} required/>
        <label>{vxUi("مدت ویدیو به ثانیه",language)}</label>
        <input type="number" min="5" max="86400" step="1" value={missionDuration} onChange={e=>setMissionDuration(e.target.value)} required/>
        <button className="submit">{editMission?f('save'):vxUi("ساخت مأموریت",language)}</button>
        {editMission&&<button type="button" onClick={()=>{setEditMission(null);setMissionTitle('');setMissionDescription('');setMissionVideo('');setMissionReward('2');setMissionDuration('30');}}>{f('cancel')}</button>}
      </form>
      <h3>{f('existingMissions')}</h3>
      {adminMissions.map(m=><div className="coin" key={m.id}><div><strong>{m.title}</strong><small>{m.active?f('active'):f('inactive')} · {m.reward} USDT</small></div>
        <button type="button" onClick={()=>selectMission(m)}>{f('edit')}</button>
        <button type="button" onClick={()=>toggleMission(m)}>{m.active?f('inactive'):f('active')}</button>
      </div>)}
    </section>
    <section className="panel">
      <h2>{vxUi("درخواست‌های واریز",language)}</h2>
      <p>{vxUi("تعداد درخواست‌ها",language)}: {adminDeposits.length} | {vxUi("در انتظار بررسی",language)}: {adminDeposits.filter(d=>d.status==='pending').length}</p>
      {adminDeposits.length===0 && <p>{vxUi("درخواستی برای واریز ثبت نشده است.",language)}</p>}
      {adminDeposits.map(d=><div className="coin" key={d.id}>
        <div>
          <strong>{d.amount} USDT</strong>
          <small>{t('paymentMethod')}: {d.method} • {t('network')}: {d.network}</small>
          <small>{t('reference')}: {d.reference}</small>
          <small>{vxUi("شناسه کاربر",language)}: {d.userId}</small>
          <small>{t('status')}: {['pending','approved','rejected'].includes(d.status)?t(d.status):d.status}</small>
        </div>
        {d.status==='pending' && <>
          <button onClick={()=>adminAction('/admin/deposits/'+d.id+'/review',{action:'approve'})}>{vxUi("تأیید و افزودن به موجودی",language)}</button>
          <button onClick={()=>adminAction('/admin/deposits/'+d.id+'/review',{action:'reject'})}>{vxUi("رد درخواست",language)}</button>
        </>}
      </div>)}
    </section>

    <section className="panel">
      <SupportCenter token={adminToken} language={language} admin/>
    </section>
    <section className="panel">
      <h2>{vxUi("درخواست‌های برداشت",language)}</h2>
      {adminWithdrawals.map(w=><div className="coin" key={w.id}>
        <div>
          <strong>{w.amount} USDT</strong>
          <small>{w.network} • {w.address}</small>
          <small>{t('status')}: {vxWithdrawalStatus(w.status,language)}</small>
          {w.txid && <>
            <small style={{wordBreak:'break-all'}}>TXID: {w.txid}</small>
            <small><a href={'https://tronscan.org/#/transaction/'+encodeURIComponent(w.txid)} target="_blank" rel="noopener noreferrer">{vxUi("مشاهده تراکنش در TronScan",language)}</a></small>
          </>}
        </div>
        {w.status==='pending'&&<>
          <button onClick={()=>adminAction('/admin/withdrawals/'+w.id+'/review',{action:'approve'})}>{vxUi("تأیید",language)}</button>
          <button onClick={()=>adminAction('/admin/withdrawals/'+w.id+'/review',{action:'reject'})}>{vxUi("رد",language)}</button>
        </>}
      </div>)}
    </section>
    <p>{vxText(message,language)}</p>
  </main>;  if(!token)return <main className={"app theme-"+userTheme} dir={pageDirection}>


    <div className="logo" onClick={openAdmin} role="button" style={{cursor:"pointer"}}>{siteSettings.siteLogo?<img src={siteSettings.siteLogo} alt="لوگو" style={{width:42,height:42,objectFit:"contain"}}/> :<> <img className="vx-official-logo" src="/veltrix-transparent-logo.svg" alt="VELTRIX WALLET"/></>}</div>
    <h1>{siteSettings.siteName||"VELTRIX WALLET"}</h1>
    <p className="veltrix-slogan">{t('brandSlogan')}</p>
    <div className="auth-preferences">

<button type="button" className="theme-toggle" onClick={()=>setUserTheme(userTheme==='dark'?'light':'dark')} title={userTheme==='dark'?'Light mode':'Dark mode'}>{userTheme==='dark'?'🌙':'☀️'}</button></div>
    <p className="subtitle">{({en:"Your Digital Wallet",fa:"کیف پول دیجیتال شما",ps:"ستاسو ډیجیټل بټوه",ar:"محفظتك الرقمية",ur:"آپ کا ڈیجیٹل والٹ",tr:"Dijital Cüzdanınız",ru:"Ваш цифровой кошелёк",zh:"您的数字钱包"})[language]}</p>
    {adminStep>0?<section className="auth">
      <h2>{adminStep===1?vxUi("مرحله اول مدیریت",language):vxUi("مرحله دوم مدیریت",language)}</h2>
      <form onSubmit={auth}>
        {adminStep===1?<>
          <label>{vxUi("رمز اول مدیر",language)}</label>
          <input type="password" name="admin-gate-pass-local" autoComplete="off" value={gatePassword} onChange={e=>setGatePassword(e.target.value)} required/>
          <button className="submit" disabled={busy}>{vxUi("ادامه",language)}</button>
        </>:<>
          <label>{vxUi("ایمیل مدیر",language)}</label>
          <input type="email" value={adminEmail} onChange={e=>setAdminEmail(e.target.value)} required/>
          <label>{vxUi("رمز اصلی مدیر",language)}</label>
          <input type="password" value={adminPassword} onChange={e=>setAdminPassword(e.target.value)} required/>
          <button className="submit" disabled={busy}>{vxUi("ورود مدیر",language)}</button>
        </>}
      </form>
      <button className="logout" onClick={()=>setAdminStep(0)}>{vxUi("بازگشت",language)}</button>
    </section>:<section className="auth">
      {forgotStep===0 ? <>
        <h2>{mode==='register'?at(2):at(3)}</h2>
<div className="tabs">
          <button className={mode==='register'?"vx-tab-active":""} onClick={()=>{setMode('register');setRegisterStep(0);setRegisterCode('');setMessage('');}}>{at(0)}</button>
          <button className={mode==='login'?"vx-tab-active":""} onClick={()=>{setMode('login');setRegisterStep(0);setRegisterCode('');setMessage('');}}>{at(1)}</button>
        </div>

        {mode==='register'&&registerStep===1 ? <>
          <form onSubmit={verifyRegistration}>
            <label>{t("emailResetCode")}</label>
            <input inputMode="numeric" autoComplete="one-time-code" maxLength="6" value={registerCode} onChange={e=>setRegisterCode(verificationCode(e.target.value))} required/>
            <button className="submit" disabled={busy||registerCode.length!==6}>{busy?at(13):at(14)}</button>
          </form>
          <ResendCode key={codeGeneration} label={t('resendCode')} onResend={auth} busy={busy}/>
          <button type="button" className="logout" disabled={busy} onClick={()=>{setRegisterStep(0);setRegisterCode('');setMessage('');}}>{t("editRegistration")}</button>
        </> : <form onSubmit={auth}>
          {mode==='register'&&<>
            <label>{at(4)}</label>
            <input value={name} onChange={e=>setName(e.target.value)} required/>
            <label>{t("lastName")}</label>
            <input value={surname}
              onChange={e=>setSurname(e.target.value)}
              maxLength={80} required/>

            <label>{t("country")}</label>
            {!geoData&&<small>{
                geoError?
                vxText("خطا در بارگذاری کشورها؛ صفحه را تازه‌سازی کنید.",language):
                vxText("در حال بارگذاری کشورها...",language)
              }</small>}
              <select value={registerCountry} disabled={!geoData} required
              onChange={e=>{
                setRegisterCountry(e.target.value);
                setProvince('');
                setMobile('');
              }}>
              <option value="">{t("selectCountry")}</option>
              {registrationCountries.map(c=>
                <option key={c.isoCode} value={c.isoCode}>
                  {c.flag} {countryLabel(c.isoCode)}
                </option>
              )}
            </select>

            <label>{t("province")}</label>
            {registrationStates.length>0?
              <select value={province} required
                onChange={e=>setProvince(e.target.value)}>
                <option value="">{t("selectProvince")}</option>
                {registrationStates.map(st=>
                  <option key={st.isoCode} value={st.name}>
                    {st.name}
                  </option>
                )}
              </select>:
              <input value={province}
                disabled={!registerCountry}
                onChange={e=>setProvince(e.target.value)}
                placeholder={t("province")}
                maxLength={120} required/>
            }

            <label>{t("mobileNumber")}</label>
            <div className="vx-phone" dir="ltr">
              <span>{dialCode(registerCountry)}</span>
              <input type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                value={mobile}
                disabled={!registerCountry}
                onChange={e=>setMobile(e.target.value)}
                placeholder="Mobile number"
                maxLength={20} required/>
            </div>

            <label>{at(5)}</label>
            <input value={refCode} onChange={e=>setRefCode(e.target.value)}/>
          </>}
          <label>{at(6)}</label>
          <input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/>
          <label>{at(7)}</label>
          <input type="password" minLength="8" value={password} onChange={e=>setPassword(e.target.value)} required/>
          <button className="submit" disabled={busy}>{
busy?at(8):mode==='register'?(({
en:"Continue Registration",
fa:"ادامه ثبت‌نام",
ps:"ثبت نام ته دوام ورکړئ",
ar:"متابعة التسجيل",
ur:"رجسٹریشن جاری رکھیں",
tr:"Kayda Devam Et",
ru:"Продолжить регистрацию",
zh:"继续注册"
})[language]||"Continue Registration"):at(10)
}</button>
        </form>}

{registerStep===0 && (
<div className="vx-auth-switch">
<span>{(mode==='register'?({
en:"Already have an account?",
fa:"قبلاً حساب دارید؟",
ps:"مخکې حساب لرئ؟",
ar:"هل لديك حساب بالفعل؟",
ur:"پہلے سے اکاؤنٹ ہے؟",
tr:"Zaten hesabınız var mı?",
ru:"Уже есть аккаунт?",
zh:"已有账户？"
}):({
en:"Don't have an account?",
fa:"حساب ندارید؟",
ps:"حساب نه لرئ؟",
ar:"ليس لديك حساب؟",
ur:"اکاؤنٹ نہیں ہے؟",
tr:"Hesabınız yok mu?",
ru:"Нет аккаунта?",
zh:"还没有账户？"
}))[language] || (mode==='register'?
"Already have an account?":"Don't have an account?")}</span>
<button type="button" onClick={()=>{
setMode(mode==='register'?'login':'register');
setRegisterStep(0);
setRegisterCode('');
setMessage('');
}}>
{mode==='register'?at(1):at(0)}
</button>
</div>
)}
{mode==='login'&&<button type="button" className="vs-action" disabled={busy} onClick={biometricLogin}>{vxText("ورود بیومتریک",language)}</button>}
{mode==='login'&&<button type="button" className="logout forgot-password" onClick={()=>{setForgotStep(1);setMessage('');}}>{t("forgotPasswordButton")}</button>}
      </> : forgotStep===1 ? <>
        <h2>{t("forgotPasswordTitle")}</h2>
        <form onSubmit={sendResetCode}>
          <label>{t("registeredEmail")}</label>
          <input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/>
          <button className="submit" disabled={busy}>{busy?t('sendingCode'):t('sendResetCode')}</button>
        </form>
        <button type="button" className="logout" onClick={()=>setForgotStep(0)}>{t("backToLogin")}</button>
      </> : <>
        <h2>{t("resetPasswordTitle")}</h2>
        <form onSubmit={submitPasswordReset}>
          <label>{t("emailResetCode")}</label>
          <input inputMode="numeric" maxLength="6" value={resetCode} onChange={e=>setResetCode(verificationCode(e.target.value))} required/>
          <label>{t("newPassword")}</label>
          <input type="password" minLength="8" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required/>
          <button className="submit" disabled={busy}>{busy?t('pleaseWait'):t('changePassword')}</button>
        </form>
        <button type="button" className="logout" onClick={()=>{setForgotStep(1);setResetCode('');setMessage('');}}>{t("requestNewCode")}</button>
      </>}

    </section>}
    <p>{vxText(message,language)}</p>
  </main>;

  return <main className={"app dashboard theme-"+userTheme} dir={pageDirection}
    onTouchStart={e=>

{
      if(window.scrollY<=2 && !e.target.closest('.bottom-nav')){
        touchStartY.current=e.touches[0].clientY;
      }else{
        touchStartY.current=null;
      }
    }}
    onTouchEnd={e=>{
      if(touchStartY.current!==null){
        const distance=e.changedTouches[0].clientY-touchStartY.current;
        if(distance>90 && window.scrollY<=2) refreshUser();
      }
      touchStartY.current=null;
    }}
    style={{'--site-primary':siteSettings.primaryColor||'#c6a84b',fontFamily:siteSettings.fontFamily==='system'?'Arial,Tahoma,sans-serif':siteSettings.fontFamily,fontSize:(Number(siteSettings.fontSize)||16)+'px',background:siteSettings.theme==='light'?'#f5f5f5':undefined,color:siteSettings.theme==='light'?'#222':undefined}}>
    <nav className="bottom-nav" dir={["fa","ps","ar","ur"].includes(language)?"rtl":"ltr"}>
      {(Array.isArray(siteSettings.menuItems)&&siteSettings.menuItems.length?siteSettings.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات']).filter(p=>p!=='برداشت').map(p=>
        <button key={p} className={page===p?"active":""} onClick={()=>navigate(p)}><span className="nav-icon">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{__html: ({"خانه": "<path d=\"m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z\"/><path d=\"M9 21v-8h6v8\"/>", "کیف پول": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"15\" rx=\"3\"/><path d=\"M21 10h-6a2.5 2.5 0 0 0 0 5h6M16 12.5h.01\"/>", "معامله": "<path d=\"M3 3v18h18M6 15l5-6 4 4 6-8M16 5h5v5\"/>", "برداشت": "<path d=\"M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6\"/>", "دعوت دوستان": "<circle cx=\"9\" cy=\"7\" r=\"3\"/><path d=\"M2 21v-3a7 7 0 0 1 14 0v3M17 4a3 3 0 0 1 0 6M19 14a5 5 0 0 1 3 5v2\"/>", "مأموریت‌ها": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><circle cx=\"12\" cy=\"12\" r=\"5\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>", "تاریخچه": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l4 2\"/>", "تأیید هویت": "<path d=\"M12 3 3 7v5c0 5 4 8 9 10 5-2 9-5 9-10V7zM8 12l3 3 5-6\"/>", "تنظیمات": "<path d=\"m10 2 4 0 1 3 3 1 3 3-2 3 2 3-3 3-3 1-1 3h-4l-1-3-3-1-3-3 2-3-2-3 3-3 3-1z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>"})[p] || '<circle cx="12" cy="12" r="8"/>'}} />
</span><small>{VELTRIX_MENU_LABELS[language]?.[p]||p}</small></button>
      )}
    </nav>
    <header className="vp-header">
      <div className="vp-brand">
        <div className="vp-logo">
          {siteSettings.siteLogo?
            <img src={siteSettings.siteLogo} alt="VELTRIX"/>:
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <path d="M16 12L33 22L50 5L67 22L84 12L76 35H24Z" fill="currentColor"/>
              <path d="M12 42H34L50 75L66 42H88L50 98Z" fill="currentColor"/>
            </svg>}
        </div>
        <strong>{siteSettings.siteName||"VELTRIX WALLET"}</strong>
        <small>{vxText("ASSET SECURITY, FINANCIAL FREEDOM",language)}</small>
      </div>

      <div className="vp-profile">
        <div className="vp-avatar-stack"><label className="vp-avatar" title="Profile">
          {profilePhoto&&!profilePhoto.startsWith('avatar:')?
            <img src={profilePhoto} alt="Profile"/>:
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <circle cx="12" cy="8" r="4"/>
              <path d="M4 22v-3a8 8 0 0 1 16 0v3"/>
            </svg>}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleTopAvatarChange}/>
        </label>
<span className={user?.kycStatus==='verified'?'vp-verified':user?.kycStatus==='pending'?'vp-pending':'vp-unverified'}>
            {user?.kycStatus==='verified'?("✓ "+t("verifiedLabel")):
              user?.kycStatus==='pending'?("◷ "+t("pending")):
              user?.kycStatus==='rejected'?t("rejected"):t("unverifiedLabel")}
          </span>
</div>

        <div className="vp-person">
          <strong>{(user?.kycStatus==='verified'&&user?.verifiedName)||[user?.firstName,user?.surname].filter(v=>v&&!String(v).includes('@')).join(' ')||
            (user?.name&&!user.name.includes('@')?user.name:'')}</strong>


        </div>
      </div>
    </header>

    {page==='خانه'&&<>
      <section className="balance-card">
        <p>{t("totalBalance")}</p>
        <h1>{shownBalance(wallet?.balance??user?.balance??0)} USDT</h1>
        <span className="gain">{t("internalBalance")}</span>
        <div className="actions">
          <button onClick={()=>setPage('واریز')}>{({fa:"واریز",en:"Deposit",ps:"زیرمه",ar:"إيداع",ur:"جمع",tr:"Yatır",ru:"Пополнить",zh:"充值"})[language]||"Deposit"}</button>
          <button onClick={()=>setPage('برداشت')}>{t("withdraw")}</button>
        </div>
      </section>
      <section className="panel">
        <h2>{t("myAssets")}</h2>
        <div className="coin">
          <div className="asset-identity"><span className="asset-symbol asset-USDT">₮</span><div><strong>USDT</strong><small>Tether</small></div></div>
          <div className="coin-right"><strong>{shownBalance(wallet?.balance??0)}</strong><small>{t("internalBalance")}</small></div>
        </div>
      </section>
    </>}

    {page==='کیف پول'&&<section className="panel">
      <div className="vx-wallet-card">
        <div className="vx-wallet-brand">
          <span>VELTRIX WALLET</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="3" y="5" width="18" height="15" rx="3"/>
            <path d="M3 9h18M16 14h2"/>
          </svg>
        </div>
        <div className="vx-wallet-total">
          <small>{({fa:"موجودی داخلی",en:"Internal Balance",ps:"داخلي موجودي",ar:"الرصيد الداخلي",ur:"اندرونی بیلنس",tr:"Dahili Bakiye",ru:"Внутренний баланс",zh:"内部余额"})[language]}</small>
          <h1>{shownBalance(wallet?.balance??0)} <span>USDT</span></h1>
        </div>
        <div className="vx-wallet-actions">
          <button type="button" className="vx-wallet-deposit"
            onClick={()=>setPage('واریز')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v12M7 10l5 5 5-5M4 17v4h16v-4"/>
            </svg>
            <span>{({fa:"واریز",en:"Deposit",ps:"زیرمه",ar:"إيداع",ur:"جمع",tr:"Yatır",ru:"Пополнить",zh:"充值"})[language]}</span>
          </button>
          <button type="button" className="vx-wallet-withdraw"
            onClick={()=>setPage('برداشت')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V3M7 8l5-5 5 5M4 17v4h16v-4"/>
            </svg>
            <span>{VELTRIX_MENU_LABELS[language]?.['برداشت']||'Withdraw'}</span>
          </button>
        </div>
      </div>

      <h2>{t("myAssets")}</h2>
      {['USDT'].map(coin=>{
        return <div className="coin" key={coin}>
          <div className="asset-identity"><span className={'asset-symbol asset-'+coin}>{{USDT:'₮',BTC:'₿',ETH:'Ξ',SOL:'≋'}[coin]}</span><strong>{coin}</strong></div>
          <div className="coin-right"><small>{t("available")}</small><strong>{wallet?.balance==null?"—":shownBalance(wallet.balance)}</strong></div>
        </div>;
      })}

      <button className="submit" onClick={refreshUser}>{t("refreshBalance")}</button>
    </section>}


    {page==='واریز'&&<section className="panel vx-transfer-page">
      <div className="vx-transfer-header">
        <button type="button" onClick={()=>setPage('کیف پول')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M19 12H5M12 5l-7 7 7 7"/>
          </svg>
          <span>{VELTRIX_MENU_LABELS[language]?.['کیف پول']||'Wallet'}</span>
        </button>
      </div>
      <h1 className="vx-transfer-title">{({fa:"واریز",en:"Deposit",ps:"زیرمه",ar:"إيداع",ur:"جمع",tr:"Yatır",ru:"Пополнить",zh:"充值"})[language]||"Deposit"}</h1>
      <DepositAddress key={user?.id} token={token} language={language} />
      <h2>{t("myDeposits")}</h2>
      {deposits.length===0?<p>{t("noDeposits")}</p>:deposits.map(d=><div className="coin" key={d.id}>
        <div>
          <strong>{d.amount} USDT</strong>
          <small>{d.method} • {d.network}</small>
          <small>{t("tracking")}: {d.reference}</small>
          <small>{t('status')}: {d.status==='completed'?t('completed'):d.status==='pending'?t('pending'):d.status==='approved'?t('approved'):t('rejected')}</small>
        </div>
      </div>)}


      </section>}

    {page==='برداشت'&&<section className="panel vx-transfer-page">
      <div className="vx-transfer-header">
        <button type="button" onClick={()=>setPage('کیف پول')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M19 12H5M12 5l-7 7 7 7"/>
          </svg>
          <span>{VELTRIX_MENU_LABELS[language]?.['کیف پول']||'Wallet'}</span>
        </button>
      </div>
      <h2>{t("withdrawRequest")}</h2>
      {user?.kycStatus!=='verified'&&<p className="notice">{t("kycRequired")}</p>}
      <form onSubmit={submitWithdrawal}>
        <label>{t("amountUSDT")}</label>
        <input type="number" min="0.000001" step="0.000001" value={amount} onChange={e=>setAmount(e.target.value)} required/>
        <label>{t("networkLabel")}</label>
        <input readOnly value={network}/>
        <label>{t("destinationAddress")}</label>
        <input value={address} onChange={e=>setAddress(e.target.value)} required/>
        <button className="submit">{t("submitRequest")}</button>
      </form>
      <h3>{t("myRequests")}</h3>
      {withdrawals.map(w=><div className="coin" key={w.id}>
        <strong>{w.amount} USDT</strong><small>{w.network} • {vxWithdrawalStatus(w.status,language)}</small>
      </div>)}
    </section>}


    {page==='تأیید هویت'&&
<section className={'panel vk-panel vx-identity '+(user?.kycStatus==='verified'?'vx-approved':'')} dir={["fa","ps","ar","ur"].includes(language)?"rtl":"ltr"}>

{user?.kycStatus==='verified'?<>
  <div className="vx-success-symbol">
    <svg viewBox="0 0 100 100">
      <path d="M50 3L64 11L80 12L88 27L97 41L93 57L95 73L80 83L67 96L50 92L33 96L20 83L5 73L7 57L3 41L12 27L20 12L36 11Z"
        fill="#138b3b" stroke="#55ff83" strokeWidth="3"/>
      <path d="M29 49L44 64L72 35"
        fill="none" stroke="#fff" strokeWidth="8"
        strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </div>
  <h2 className="vx-success-title">{t("identitySuccess")}</h2>
  <p className="vx-identity-description">{t("identitySuccessText")}</p>
  <div className="vx-identity-info">
    <div>
      <span>♙ {t("firstName")}:</span>
      <strong>{user?.verifiedName||t("verifiedNameMissing")}</strong>
    </div>
    <div>
      <span>♧ {t("status")}:</span>
      <strong className="vx-green">{t("verifiedLabel")}</strong>
    </div>
    <div>
      <span>▣ {t("verificationDate")}:</span>
      <strong>{user?.verifiedAt&&!Number.isNaN(Date.parse(user.verifiedAt))?
        new Date(user.verifiedAt).toLocaleDateString(language==='fa'?'fa-AF':language,{year:'numeric',month:'long',day:'numeric',calendar:'gregory'}):
        t("notRecorded")}</strong>
    </div>
  </div>
</>:user?.kycStatus==='pending'?<>
  <div className="vx-wait-symbol">◷</div>
  <h2 className="vx-wait-title">{t("pending")}</h2>
  <p className="vx-identity-description">{t("identityPendingText")}</p>
  <div className="vx-wait-box">{t("identityPendingNote")}</div>
  <button type="button" className="vk-submit" onClick={refreshUser}>{t("checkStatus")}</button>
</>:<>
  <div className="vk-heading">
    <svg viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8">
      <path d="M12 2L3 6v6c0 5 9 10 9 10s9-5 9-10V6z"/>
      <path d="m8 12 3 3 5-6"/>
    </svg>
    <h2>{t("kycTitle")}</h2>
  </div>

  <p className="vx-identity-description">{t("verifyForSecurity")}</p>

  <div className="vx-kyc-benefits">
    <div><b>♧</b><span>{t("kyc")}</span></div>
    <div><b>✓</b><span>{t("withdrawEligibility")}</span></div>
    <div><b>☆</b><span>{t("securityGroup")}</span></div>
  </div>

  <div className="vx-rejected-box">
    ⚠ {t("status")}: {user?.kycStatus==='rejected'?t("rejected"):t("unverifiedLabel")}
  </div>

  {user?.kycStatus==='rejected'&&
    <p className="vx-identity-description">
      {user?.kycRejectReason||t("reviewDocuments")}
    </p>}

  <details className="vx-kyc-start">
    <summary>{user?.kycStatus==='rejected'?t("resubmitDocuments"):t("startVerification")}</summary>
    <form onSubmit={submitKyc}>

        <div className="vk-card">
          <h3>{t("personalInformation")}</h3>
          <div className="vk-grid">
            <div>
              <label>{t("firstName")}</label>
              <input value={kycFirstName}
                placeholder={t("firstName")}
                onChange={e=>{
                  setKycFirstName(e.target.value);
                  setKycName([e.target.value,kycSurname].filter(Boolean).join(' '));
                }}
                required maxLength={60}/>
            </div>
            <div>
              <label>{t("lastName")}</label>
              <input value={kycSurname}
                placeholder={t("lastName")}
                onChange={e=>{
                  setKycSurname(e.target.value);
                  setKycName([kycFirstName,e.target.value].filter(Boolean).join(' '));
                }}
                required maxLength={60}/>
            </div>
            <div className="vk-wide">
              <label>{t("documentFullName")}</label>
              <input value={kycName} readOnly
                placeholder={t("documentFullName")}/>
            </div>
            <div className="vk-wide">
              <label>{t("country")}</label>
              <input placeholder={t("searchCountry")}
                value={kycSearch}
                onChange={e=>setKycSearch(e.target.value)}/>
              <select value={country}
                onChange={e=>setCountry(e.target.value)} required>
                <option value="">{t("selectCountry")}</option>
                {kycCountries.filter(c=>
                  !kycSearch||
                  (countryLabel(c.isoCode)+' '+c.name).toLowerCase()
                  .includes(kycSearch.toLowerCase())||
                  c.isoCode===country
                ).map(c=>
                  <option key={c.isoCode} value={c.isoCode}>
                    {c.flag} {countryLabel(c.isoCode)}
                  </option>
                )}
              </select>
            </div>
            <div>
              <label>{t("documentType")}</label>
              <select value={kycType}
                onChange={e=>setKycType(e.target.value)}>
                <option value="id">{t("idCard")}</option>
                <option value="passport">{t("passport")}</option>
              </select>
            </div>
            <div>
              <label>{t("documentNumber")}</label>
              <input value={documentNumber}
                onChange={e=>setDocumentNumber(e.target.value)}
                required maxLength={80}/>
            </div>
          </div>
        </div>

        <div className="vk-card">
          <h3>{t("uploadDocuments")}</h3>
          <div className="vk-uploads">
            {[
              ['selfie',t("selfie"),kycSelfie,setKycSelfie],
              ['front',t("frontID"),kycFront,setKycFront],
              ['back',t("backID"),kycBack,setKycBack]
            ].filter(([key])=>key!=='back'||kycType!=='passport')
            .map(([key,label,file,setFile])=>
              <label className="vk-upload" key={key}>
                {kycPreviews[key]?
                  <img src={kycPreviews[key]} alt={label}/>:
                  <svg viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="1.5">
                    <path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>
                  </svg>}
                <strong>{label}</strong>
                <small>{file?("✓ "+t("selectedFile")):'JPG, PNG, WEBP'}</small>
                <small>{vxUi("حداکثر 5 MB",language)}</small>
                <input type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={e=>{
                    const f=e.target.files?.[0];
                    if(!f)return;
                    if(f.size>5*1024*1024||
                      !['image/jpeg','image/png','image/webp'].includes(f.type)){
                      setMessage('تصویر نامعتبر یا بزرگ‌تر از ۵ مگابایت است.');
                      e.target.value='';
                      return;
                    }
                    setFile(f);
                    const reader=new FileReader();
                    reader.onload=()=>setKycPreviews(prev=>({...prev,[key]:reader.result}));
                    reader.readAsDataURL(f);
                  }}/>
              </label>
            )}
          </div>
          <p className="vk-tip">
            ⓘ {t("clearDocuments")}
          </p>
        </div>

        <button type="submit" className="vk-submit">{t("submitRequest")}</button>
      </form>
  </details>
</>}
</section>}

    {page==='دعوت دوستان'&&<section className="panel">
      <h2>{t("inviteFriends")}</h2>
      <h1>{referral?.loadError||referral?.reward==null?"—":referral.reward} USDT</h1>
      <p>{t("inviteReward")}</p>
      {referral?.loadError&&<div className="notice">
        {vxText("اطلاعات دعوت کامل دریافت نشد.",language)}
        <button type="button" onClick={refreshUser}>
          {vxText("تلاش مجدد",language)}
        </button>
      </div>}
      <div className="notice">{t("yourInviteCode")}: {referral?.referralCode||(vxText("کد دعوت در دسترس نیست",language))}</div>
      <p>{t("invitedCount")}: {referral?.loadError||referral?.invited==null?"—":referral.invited}</p>
      <button className="submit" disabled={!referral?.referralCode} onClick={async()=>{
        try{
          await navigator.clipboard.writeText(referral.referralCode);
          setMessage(t('referralCodeCopied'));
        }catch{
          setMessage(t('clipboardFailed'));
        }
      }}>{t("copyInviteCode")}</button>
      <button className="submit" disabled={!referral?.referralCode} onClick={async()=>{
        try{
          const link='https://veltrixwallet.net/?ref='+encodeURIComponent(referral.referralCode);
          await navigator.clipboard.writeText(link);
          setMessage(t('referralLinkCopied'));
        }catch{
          setMessage(t('clipboardFailed'));
        }
      }}>{t("copyInviteLink")}</button>
      {referral?.referralCode&&<div className="notice" dir="ltr" style={{overflowWrap:'anywhere',fontSize:13}}>
        {'https://veltrixwallet.net/?ref='+encodeURIComponent(referral.referralCode)}
      </div>}
    </section>}

    {page==='مأموریت‌ها'&&<section className="panel">
      <h2>{t("missionsTitle")}</h2>
      {missionError&&<div className="notice">{f('missionError')} <button type="button" onClick={()=>reloadMissions().catch(()=>setMissionError(true))}>{vxText("تلاش مجدد",language)}</button></div>}
      <small>{f('timerNotice')}</small>
      {!missionError&&missions.length===0?<p>{t("noMissions")}</p>:missions.map(m=><div className="coin" key={m.id}>
        <div>
          <strong>{m.title}</strong>
          <small>{m.description}</small>
          <small>{t("rewardLabel")}: {m.reward} USDT</small>
          {m.videoUrl&&<p><a href={m.videoUrl} target="_blank" rel="noreferrer">{t("watchVideo")}</a></p>}
        </div>
        {m.completed?<span className="gain">{t("completed")}</span>:m.startId?
          <button disabled={missionBusy!==null||missionRemaining(m)>0} onClick={()=>completeMission(m)}>{missionRemaining(m)>0?missionRemaining(m)+" "+f("seconds"):t("claimReward")}</button>:
          <button disabled={missionBusy!==null} onClick={()=>startMission(m)}>{t("startMission")}</button>}
      </div>)}
    </section>}

    {page==='تاریخچه'&&<section className="panel">
      <h2>{t("historyTitle")}</h2>
      {history.length===0?<p>{t("noTransactions")}</p>:history.map(x=><div className="coin" key={x.id}>
        <div><strong>{x.note||x.type}</strong><small>{x.createdAt}</small></div>
        <strong>{x.amount} USDT</strong>
      </div>)}
    </section>}

    {page==='معامله'&&<section className="panel">
      <h2>{t("marketTitle")}</h2>
      {selectedMarketCoin&&<MarketChart coin={selectedMarketCoin} language={language}/>}
      <div style={{display:'flex',gap:12,margin:'16px 0'}}>
        <button type="button" onClick={()=>setTradeSide('BUY')} style={{flex:1,padding:14,background:tradeSide==='BUY'?'#16a34a':'#334155',color:'#fff',border:0,borderRadius:8,fontWeight:'bold'}}>{t("buy")}</button>
        <button type="button" onClick={()=>setTradeSide('SELL')} style={{flex:1,padding:14,background:tradeSide==='SELL'?'#dc2626':'#334155',color:'#fff',border:0,borderRadius:8,fontWeight:'bold'}}>{t("sell")}</button>
      </div>
      <p>{t("selectedMode")}: {tradeSide==='BUY'?t('buyMode'):t('sellMode')}</p>
      <section className="panel" style={{margin:'14px 0',padding:14}}>
        <h3>{f("paperTitle")}</h3><p className="notice">{f("paperHelp")}</p>
        {selectedMarketCoin&&<>
          <p>{t("selectedCoin")}: <strong>{selectedMarketCoin.name} ({String(selectedMarketCoin.symbol||'').toUpperCase()})</strong></p>
          <p>{t("displayPrice")}: <strong>{Number(selectedMarketCoin.current_price||0).toLocaleString('en-US',{maximumFractionDigits:8})} USD</strong></p>
          <p>{t("availableBalance")}: <strong>{tradeSide==='BUY'?paperState.cash.toFixed(2)+' '+f('virtualUSD'):(paperState.coins[String(selectedMarketCoin.symbol||'').toUpperCase()]||0).toFixed(8)+' '+String(selectedMarketCoin.symbol||'').toUpperCase()}</strong></p>
        </>}
        <form onSubmit={submitTrade}>
          <label>{tradeSide==='BUY'?t('buyAmount'):t('sellAmount')}</label>
          <input
            type="number"
            min="0"
            step="any"
            value={tradeAmount}
            onChange={e=>setTradeAmount(e.target.value)}
            placeholder={tradeSide==='BUY'?t('exampleBuy'):t('exampleSell')}
            required
          />
          <p>{t("tradeFee")}: ۰٫۱٪</p>
          <button className="submit" type="submit" disabled={!token||!selectedMarketCoin||!['BTC','ETH','SOL'].includes(String(selectedMarketCoin.symbol||'').toUpperCase())}>
            {tradeSide==='BUY'?t('confirmBuy'):t('confirmSell')}
          </button>
        </form>
        {tradeMessage&&<p role="status">{tradeMessage}</p>}
      </section>
      <section className="panel" style={{margin:'14px 0',padding:14}}>
        <h3>{t("latestTrades")}</h3>
        {tradeRecords.length===0?<p>{t("noTrades")}</p>:tradeRecords.slice(0,10).map(record=>
          <div className="coin" key={record.id}>
            <div><strong>{record.side==='BUY'?t("buy"):t("sell")} {record.symbol}</strong><small>{record.createdAt}</small></div>
            <strong>{Number(record.quantity).toFixed(8)} {record.symbol}</strong>
          </div>
        )}
      </section>

      <input value={marketSearch} onChange={e=>setMarketSearch(e.target.value)} placeholder={t("searchCoin")} />
      {marketLoading&&<p>{t("loadingMarket")}</p>}
      {marketError&&<p>{vxText(marketError,language)}</p>}
      {!marketLoading&&!marketError&&marketCoins.filter(c=>(c.name||'').toLowerCase().includes(marketSearch.toLowerCase())||(c.symbol||'').toLowerCase().includes(marketSearch.toLowerCase())).map(c=><div className="coin market-coin-row" key={c.id} role="button" tabIndex={0} onClick={()=>setSelectedMarketCoin(c)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelectedMarketCoin(c);}}}>
        <div>
          {c.image&&<img src={c.image} alt="" width="30" height="30" />}
          <strong>{c.name}</strong>
          <small>{(c.symbol||'').toUpperCase()}</small>
          <small>{t("marketCap")}: {Number(c.market_cap||0).toLocaleString('en-US')} $</small>
          <small>{t("tradingVolume")}: {Number(c.total_volume||0).toLocaleString('en-US')} $</small>
        </div>
        <div className="coin-right">
          <strong>{'$'}{Number(c.current_price||0).toLocaleString('en-US',{maximumFractionDigits:8})}</strong>
          <small>{Number(c.price_change_percentage_24h||0).toFixed(2)}%</small>
        </div>
      </div>)}
      {!marketLoading&&!marketError&&marketCoins.length===0&&<p>{t("noCoins")}</p>}
      <div style={{display:'flex',gap:10,justifyContent:'center',marginTop:16}}>
        <button disabled={marketPage===1||marketLoading} onClick={()=>setMarketPage(p=>p-1)}>{t("previousPage")}</button>
        <strong>{t("page")} {marketPage}</strong>
        <button disabled={marketLoading||marketCoins.length<100} onClick={()=>setMarketPage(p=>p+1)}>{t("nextPage")}</button>
      </div>
    </section>}

    {page==='تنظیمات'&&<section className="panel vs-settings"><h2>{t("settingsTitle")}</h2>

<details className="vs-group"><summary><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/></svg><span>{t("accountGroup")}</span><span className="vs-arrow">›</span></summary><div className="vs-content"><div className="vx-profile-info">
        {[
          [t("firstName"),user?.firstName||user?.name],
          [t("lastName"),user?.surname],
          [t("country"),user?.country?countryLabel(user.country):''],
          [t("province"),user?.province],
          [t("mobileNumber"),user?.mobile],
          [t("email"),user?.email],
          [t("referralCode"),user?.referralCode]
        ].map(([label,value])=>
          <div className="vx-profile-row" key={label}>
            <small>{label}</small>
            <strong dir="auto">{value||'—'}</strong>
          </div>
        )}
        <small>{t("mobileVerificationNotice")}</small>
      </div>
      <form onSubmit={saveProfile}>
        <label>{t("displayName")}</label>
        <input value={profileName} onChange={e=>setProfileName(e.target.value)} minLength={2} maxLength={80} required autoComplete="name"/>
        <label>{t("profilePhoto")}</label>

        <div className="vx-avatar-grid">
          {[0,1,2,3,4,5].map(i=>{
            const photo=makeVeltrixAvatar(i);
            return <button type="button" key={i}
              className={profilePhoto===photo?'vx-avatar selected':'vx-avatar'}
              aria-label={t("defaultAvatar")+" "+(i+1)}
              onClick={()=>setProfilePhoto(photo)}>
              <img src={photo} alt={t("defaultAvatar")+" "+(i+1)}/>
            </button>;
          })}
        </div>

        <label>{t("chooseGallery")}</label>
        <button type="button" className="vs-action" onClick={()=>document.getElementById("vx-profile-file")?.click()}>{t("chooseFile")}</button>
<input hidden id="vx-profile-file" style={{display:"none"}} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
          const file=e.target.files?.[0];
          if(!file)return;
          if(file.size>5*1024*1024){setMessage(t('photoTooLarge'));e.target.value='';return;}
          const reader=new FileReader();
          reader.onload=()=>{
            const img=new Image();
            img.onload=()=>{
              const canvas=document.createElement('canvas');
              const scale=Math.min(1,256/Math.max(img.width,img.height));
              canvas.width=Math.round(img.width*scale);
              canvas.height=Math.round(img.height*scale);
              canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
              setProfilePhoto(canvas.toDataURL('image/jpeg',0.75));
              setMessage(t('photoSelected'));
            };
            img.onerror=()=>setMessage(t('photoReadError'));
            img.src=reader.result;
          };
          reader.onerror=()=>setMessage(t('fileReadError'));
          reader.readAsDataURL(file);
        }}/>
        {profilePhoto&&<div style={{margin:'12px 0'}}>
          <small>{t("profilePreview")}</small>
          {profilePhoto.startsWith('avatar:')?
            <div style={{fontSize:'55px'}}>{(user?.name||email||"V").slice(0,1).toUpperCase()}</div>:
            <img src={profilePhoto} alt={t("profilePreview")} style={{width:'90px',height:'90px',objectFit:'cover',borderRadius:'50%'}}/>
          }
        </div>}
        <button className="submit">{t("saveProfile")}</button>
      </form><p className="vs-item">{email}</p></div></details>
<details className="vs-group"><summary><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 3 7v5c0 5 4 8 9 10 5-2 9-5 9-10V7zM8 12l3 3 5-6"/></svg><span>{t("securityGroup")}</span><span className="vs-arrow">›</span></summary><div className="vs-content"><form onSubmit={changeUserPassword} className="password-change-form">
          <h3>{t("changePassword")}</h3>
          <label>{t("currentPassword")}</label>
          <input type="password" autoComplete="current-password" value={changeCurrentPassword} onChange={e=>setChangeCurrentPassword(e.target.value)} required />
          <label>{t("newPassword")}</label>
          <input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={changeNewPassword} onChange={e=>setChangeNewPassword(e.target.value)} required />
          <label>{t("confirmNewPassword")}</label>
          <input type="password" autoComplete="new-password" minLength={8} maxLength={128} value={changeConfirmPassword} onChange={e=>setChangeConfirmPassword(e.target.value)} required />
          <button className="submit" type="submit" disabled={changingPassword}>
            {changingPassword?t("changingPassword"):t("changePassword")}
          </button>
        </form><p className="vs-pending">{t("twoFactorUnavailable")}</p><input type="password"
  value={passkeyPassword}
  autoComplete="current-password"
  placeholder={t("currentPassword")}
  onChange={e=>setPasskeyPassword(e.target.value)}/>
<button type="button" className="vs-action" disabled={busy} onClick={()=>managePasskey(false)}>{t("enablePasskey")}</button>
<button type="button" className="vs-action" disabled={busy} onClick={()=>managePasskey(true)}>{t("removePasskeys")}</button></div></details>
<details className="vs-group"><summary><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></svg><span>{t("appearanceGroup")}</span><span className="vs-arrow">›</span></summary><div className="vs-content"><button type="button" className="vs-action" onClick={()=>toggleUserTheme("dark")}>{t("darkMode")}</button><button type="button" className="vs-action" onClick={()=>toggleUserTheme("light")}>{t("lightMode")}</button></div></details>
<details className="vs-group"><summary><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span>{t("notificationsGroup")}</span><span className="vs-arrow">›</span></summary><div className="vs-content">
<VxNotificationSwitch language={language}
  token={token}
  kind="trade"
  label={t("tradeNotifications")}
/>

<VxNotificationSwitch language={language}
  token={token}
  kind="deposit"
  label={t("depositNotifications")}
/>

<VxNotificationSwitch language={language}
  token={token}
  kind="withdrawal"
  label={t("withdrawalNotifications")}
/>
</div></details>
<details className="vs-group"><summary><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 15v3"/></svg><span>{t("privacyGroup")}</span><span className="vs-arrow">›</span></summary><div className="vs-content"><label className="vs-switch"><span>{t("hideHomeBalance")}</span><input type="checkbox" checked={hideBalance} onChange={e=>setHideBalance(e.target.checked)}/></label><p className="vs-pending">{t("privacyUnavailable")}</p></div></details>
<details className="vs-group"><summary><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 14v-3a9 9 0 0 1 18 0v3M3 12h4v7H3zM17 12h4v7h-4zM17 19l-3 3h-3"/></svg><span>{t("supportGroup")}</span><span className="vs-arrow">›</span></summary><div className="vs-content"><div className="vx-support">
  <div className="vx-support-brand">
    <strong>VELTRIX WALLET</strong>
    <small>{t("supportHours24")}</small>
  </div>
  <a className="vx-support-link"
     href="https://wa.me/12767399089"
     target="_blank" rel="noopener noreferrer">
    <span className="vx-support-icon vx-wa">WA</span>
    <span><strong>WhatsApp</strong>
    <small dir="ltr">+1 276 739 9089</small></span>
  </a>
  <a className="vx-support-link"
     href="https://t.me/VeltrixWalletSupport"
     target="_blank" rel="noopener noreferrer">
    <span className="vx-support-icon vx-tg">TG</span>
    <span><strong>Telegram</strong>
    <small dir="ltr">@VeltrixWalletSupport</small></span>
  </a>
  <a className="vx-support-link"
     href="mailto:support@veltrixwallet.net">
    <span className="vx-support-icon">✉</span>
    <span><strong>{t("supportEmail")}</strong>
    <small dir="ltr">support@veltrixwallet.net</small></span>
  </a>
  <SupportCenter token={token} language={language}/>
  <p className="vx-support-note">
    {t("supportSecurity")}
  </p>
</div></div></details>
<details className="vs-group"><summary><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7h.01"/></svg><span>{t("aboutGroup")}</span><span className="vs-arrow">›</span></summary><div className="vs-content"><p className="vs-item">{language==="fa"?'VELTRIX WALLET':'VELTRIX WALLET'}</p><p className="vs-item">{t("brandSlogan")}</p><p className="vs-pending">{t("termsUnavailable")}</p></div></details>
<details className="vs-group"><summary><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12h20"/></svg><span>{t("languageGroup")}</span><span className="vs-arrow">›</span></summary><div className="vs-content"><div className="account-language"><label>{t("selectLanguage")}</label><select className="language-select" aria-label={t("selectLanguage")} value={language} onChange={e=>setLanguage(e.target.value)}>{VELTRIX_LANGUAGES.map(item=><option key={item.code} value={item.code}>{item.name}</option>)}</select></div></div></details>
{!Capacitor.isNativePlatform() && (
<details className="vs-group">
  <summary>
    <svg viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12"/>
      <path d="m7 10 5 5 5-5"/>
      <path d="M3 16v4a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-4"/>
    </svg>
    <span>{({
      en:"Download App",
      fa:"دانلود اپلیکیشن",
      ps:"اپلیکیشن ډاونلوډ",
      ar:"تحميل التطبيق",
      ur:"ایپ ڈاؤن لوڈ کریں",
      tr:"Uygulamayı İndir",
      ru:"Скачать приложение",
      zh:"下载应用"
    })[language] || "Download App"}</span>
    <span className="vs-arrow">›</span>
  </summary>
  <div className="vs-content">
    <p className="vs-item" dir="ltr">
      VELTRIX WALLET · Android
    </p>
    <a className="vx-download-link"
      href="https://github.com/yamajan2021-maker/crypto-wallet/releases/latest/download/VELTRIX-WALLET-v1.0.apk">
      ↓ {({
        en:"Download APK",
        fa:"دانلود فایل نصب",
        ps:"د نصب فایل ډاونلوډ",
        ar:"تحميل ملف التثبيت",
        ur:"انسٹالیشن فائل ڈاؤن لوڈ کریں",
        tr:"APK İndir",
        ru:"Скачать APK",
        zh:"下载 APK"
      })[language] || "Download APK"}
    </a>
  </div>
</details>
)}
<button className="vs-logout" onClick={logout}>{t("logout")}</button></section>}


    {message && page!=='واریز' && <p role="status">{vxText(message,language)}</p>}
    <footer className="vx-brand-footer" dir="ltr" style={{textAlign:"center",margin:"32px 0 0",padding:"24px 12px 8px"}}>
      <svg viewBox="0 0 80 75" width="48" height="45" aria-hidden="true">
        <path d="M13 12L26 23L40 6L54 23L67 12L61 31H19Z" fill="#D4AF37"/>
        <path d="M18 38H30L40 59L50 38H62L40 73Z" fill="#D4AF37"/>
      </svg>
      <div style={{color:"#D4AF37",fontSize:20,fontWeight:800,letterSpacing:"2px",marginTop:8}}>
        VELTRIX WALLET
      </div>
      <div style={{color:"#D4AF37",fontSize:9,letterSpacing:"1px",marginTop:8}}>
        ASSET SECURITY, FINANCIAL FREEDOM
      </div>
      <div style={{height:1,background:"linear-gradient(90deg,transparent,#8a7438,transparent)",margin:"18px auto",maxWidth:260}}/>
      <div style={{color:"#999",fontSize:11}}>
        © 2020 VELTRIX WALLET
      </div>
      <div style={{color:"#999",fontSize:10,marginTop:5}}>
        All Rights Reserved.
      </div>
    </footer>
  </main>;
}


function DepositAddress({token,language}){
  const [received,setReceived]=useState(null);
  const active=token && received?.session===token ? received : null;
  const receiveAddress=active?.address||'';
  const receiveStatus=active?.status||'';
  const receiveBusy=!!active?.busy;
  const depositText=VX_DEPOSIT_I18N[language]||VX_DEPOSIT_I18N.en;
  const current=useRef(null);

  useEffect(()=>()=>{ current.current?.abort(); },[token]);

  useEffect(()=>{
    if(!active?.expiresAt)return;
    const expires=active.expiresAt;
    const expire=()=>{
      if(Date.now()>=expires)setReceived(prev=>prev?.expiresAt===expires?null:prev);
    };
    const timeout=setTimeout(expire,Math.max(0,expires-Date.now()));
    document.addEventListener('visibilitychange',expire);
    return ()=>{
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange',expire);
    };
  },[active?.expiresAt]);

  async function loadReceiveAddress(){
    if(!token||receiveBusy)return;
    current.current?.abort();
    const controller=new AbortController();
    current.current=controller;
    setReceived({session:token,busy:true});
    try{
      const d=await request('/wallet/receive-address',token,{cache:'no-store',signal:controller.signal});
      if(controller.signal.aborted)return;
      if(d.available===true && d.asset==='USDT' && d.network==='TRC20' &&
          typeof d.address==='string' && /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(d.address)){
        setReceived({session:token,address:d.address,status:'ready',expiresAt:Date.now()+60000});
        return;
      }
    }catch{/* Never reuse the last address after a failed refresh. */}
    if(!controller.signal.aborted)setReceived({session:token,status:'unavailable'});
  }

  async function copyReceiveAddress(){
    if(!receiveAddress||Date.now()>=active.expiresAt){setReceived(null);return;}
    let status='copied';
    try{await navigator.clipboard.writeText(receiveAddress);}
    catch{status='copyFailed';}
    setReceived(prev=>prev===active?{...prev,status}:prev);
  }

  return <>
      <h2>{depositText.title}</h2>
      <p className="notice">{depositText.network}</p>
      <button className="submit" type="button" onClick={loadReceiveAddress} disabled={receiveBusy}>
        {receiveBusy ? depositText.loading : depositText.getAddress}
      </button>
      {receiveStatus && <p className="notice" role="status">{depositText[receiveStatus]}</p>}
      {receiveAddress && <div className="notice">
        <div className="vx-qr-card">
          <QRCodeSVG
            value={receiveAddress}
            size={240}
            level="H"
            marginSize={4}
            bgColor="#ffffff"
            fgColor="#071c30"
            imageSettings={{
              src:"/usdt-qr-logo.svg",
              height:40,
              width:40,
              excavate:true
            }}
          />
        </div>
        <p>{depositText.address}</p>
        <p dir="ltr" style={{wordBreak:'break-all'}}>{receiveAddress}</p>
        <button type="button" onClick={copyReceiveAddress}>{depositText.copy}</button>
      </div>}
      <p className="notice">{depositText.paused}</p>
  </>;
}

export default function App(){
  // Unmount the entire session so pending file reads and requests cannot
  // re-populate another user's KYC, transaction or profile state.
  const [session,setSession]=useState({id:0,message:''});
  const resetSession=React.useCallback(message=>{
    setSession(prev=>({id:prev.id+1,message}));
  },[]);
  const [language,setLanguage]=useState(()=>localStorage.getItem("veltrix_language")||"en");
  return <>
    <WalletApp key={session.id} initialMessage={session.message} resetSession={resetSession} language={language} setLanguage={setLanguage}/>
    <InstallApp language={language}/>
  </>;
}
