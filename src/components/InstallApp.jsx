
import React,{useEffect,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import './InstallApp.css';

const KEY='veltrix_install_offer_seen_v2';
const URL='https://github.com/yamajan2021-maker/crypto-wallet/releases/latest/download/VELTRIX-WALLET-v1.0.apk';

const labels={
en:['Install our official app','Download Android App','Not now'],
fa:['اپلیکیشن رسمی را نصب کنید','دانلود اپلیکیشن اندروید','فعلاً نه'],
ps:['رسمي اپلیکیشن نصب کړئ','اپلیکیشن ډاونلوډ کړئ','اوس نه'],
ar:['ثبّت التطبيق الرسمي','تحميل تطبيق أندرويد','ليس الآن'],
ur:['آفیشل ایپ انسٹال کریں','اینڈرائیڈ ایپ ڈاؤن لوڈ کریں','ابھی نہیں'],
tr:['Resmi uygulamayı yükleyin','Android uygulamasını indir','Şimdi değil'],
ru:['Установите официальное приложение','Скачать приложение Android','Не сейчас'],
zh:['安装官方应用','下载安卓应用','暂不安装']
};

export default function InstallApp({language='en'}){
const [show,setShow]=useState(false);
const t=labels[language]||labels.en;

useEffect(()=>{
if(Capacitor.isNativePlatform())return;
if(!/Android/i.test(navigator.userAgent) && navigator.userAgentData?.platform !== 'Android')return;
try{if(localStorage.getItem(KEY))return;}catch{}
const timer=setTimeout(()=>setShow(true),2000);
return ()=>clearTimeout(timer);
},[]);

function close(){
try{localStorage.setItem(KEY,'1');}catch{}
setShow(false);
}

useEffect(()=>{
if(!show)return;
const handler=e=>{if(e.key==='Escape')close();};
window.addEventListener('keydown',handler);
return ()=>window.removeEventListener('keydown',handler);
},[show]);

if(!show)return null;

return <div className="vx-install-overlay">
<section className="vx-install-card"
role="dialog" aria-modal="true"
aria-labelledby="vx-install-title"
dir={["fa","ps","ar","ur"].includes(language)?"rtl":"ltr"}>
<button className="vx-install-x" onClick={close}
aria-label={t[2]}>×</button>
<img src="/veltrix-email-logo.png" alt="VELTRIX WALLET"/>
<h2>VELTRIX WALLET</h2>
<small>ASSET SECURITY, FINANCIAL FREEDOM</small>
<h3 id="vx-install-title">{t[0]}</h3>
<a href={URL} onClick={close}
className="vx-install-download">↓ {t[1]}</a>
<button className="vx-install-later"
onClick={close}>{t[2]}</button>
<small>ANDROID · OFFICIAL APP</small>
</section>
</div>;
}
