import React,{useEffect,useState} from 'react';
import './App.css';
import MarketChart from './MarketChart.jsx';

const API='/api';

async function request(path,token='',options={}){
  const r=await fetch(API+path,{
    ...options,
    headers:{
      'Content-Type':'application/json',
      ...(token?{Authorization:'Bearer '+token}:{}),
      ...(options.headers||{})
    }
  });
  const d=await r.json();
  if(!r.ok)throw Error(d.message||'خطا در ارتباط با سرور');
  return d;
}

export default function App(){
  const [mode,setMode]=useState('register');
  const [name,setName]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [refCode,setRefCode]=useState('');
  const [token,setToken]=useState('');
  const [user,setUser]=useState(null);
  const [page,setPage]=useState('خانه');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [gatePassword,setGatePassword]=useState('');
  const [gateToken,setGateToken]=useState('');
  const [adminEmail,setAdminEmail]=useState('');
  const [adminPassword,setAdminPassword]=useState('');
  const [adminToken,setAdminToken]=useState('');
  const [adminStep,setAdminStep]=useState(0);
  const [adminUsers,setAdminUsers]=useState([]);
  const [adminResetPasswords,setAdminResetPasswords]=useState({});
  const [adminCreditAmounts,setAdminCreditAmounts]=useState({});
  const [adminCreditConfirm,setAdminCreditConfirm]=useState(null);
  const [adminMissions,setAdminMissions]=useState([]);
  const [adminWithdrawals,setAdminWithdrawals]=useState([]);
  const [adminDeposits,setAdminDeposits]=useState([]);
  const [adminKyc,setAdminKyc]=useState([]);
  const [stats,setStats]=useState(null);
  const [wallet,setWallet]=useState(null);
  const [marketCoins,setMarketCoins]=useState([]);
  const [selectedMarketCoin,setSelectedMarketCoin]=useState(null);
  const [tradeSide,setTradeSide]=useState('BUY');
  const [tradeAmount,setTradeAmount]=useState('');
  const [tradeBusy,setTradeBusy]=useState(false);
  const [tradeMessage,setTradeMessage]=useState('');
  const [tradeRecords,setTradeRecords]=useState([]);

  const [marketPage,setMarketPage]=useState(1);
  const [marketSearch,setMarketSearch]=useState('');
  const [marketLoading,setMarketLoading]=useState(false);
  const [marketError,setMarketError]=useState('');
  const [history,setHistory]=useState([]);
  const [referral,setReferral]=useState(null);
  const [missions,setMissions]=useState([]);
  const [withdrawals,setWithdrawals]=useState([]);
  const [deposits,setDeposits]=useState([]);
  const [depositAmount,setDepositAmount]=useState('');
  const [depositMethod,setDepositMethod]=useState('انتقال دستی');
  const [depositNetwork,setDepositNetwork]=useState('TRC20');
  const [depositReference,setDepositReference]=useState('');
  const [kycName,setKycName]=useState('');
  const [country,setCountry]=useState('');
  const [documentNumber,setDocumentNumber]=useState('');
  const [amount,setAmount]=useState('');
  const [address,setAddress]=useState('');
  const [network,setNetwork]=useState('TRC20');
  const [profileName,setProfileName]=useState('');
  const [profilePhoto,setProfilePhoto]=useState('');
  const [missionTitle,setMissionTitle]=useState('');
  const [missionDescription,setMissionDescription]=useState('');
  const [missionVideo,setMissionVideo]=useState('');
  const [missionReward,setMissionReward]=useState('2');
  const [missionDuration,setMissionDuration]=useState('30');
  const [siteSettings,setSiteSettings]=useState({siteName:"CRYPTO WALLET",siteTitle:"",siteDescription:"",siteLogo:"",theme:"dark",primaryColor:"#c6a84b",fontFamily:"system",fontSize:16,menuItems:[],menuIcons:{"خانه":"🏠","کیف پول":"👛","معامله":"💱","برداشت":"💸","دعوت دوستان":"👥","مأموریت‌ها":"🎯","تاریخچه":"📜","تأیید هویت":"🛡️","تنظیمات":"⚙️"},siteTexts:{}});


  useEffect(()=>{
    const params = new URLSearchParams(window.location.search);
    const code = params.get('ref');
    if (code) {
      setRefCode(code.trim().toUpperCase());
      setMode('register');
    }
  }, []);

  useEffect(()=>{
    request('/site-settings')
      .then(data=>setSiteSettings(prev=>({...prev,...(data.settings||{})})))
      .catch(()=>{});
  },[]);


  useEffect(()=>{
    if(page !== 'معامله' || !token) return;
    let active = true;
    request('/trades',token)
      .then(data=>{if(active)setTradeRecords(data.trades||[]);})
      .catch(()=>{if(active)setTradeRecords([]);});
    return ()=>{active=false;};
  },[page,token]);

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

  async function loadUser(t){
    const [me,w,h,r,m,wd]=await Promise.all([
      request('/me',t),request('/wallet',t),request('/history',t),
      request('/referral',t),request('/missions',t),request('/withdrawals',t)
    ]);
    setUser(me.user);setWallet(w);setDeposits(w.deposits||[]);setHistory(h.transactions||[]);
    setReferral(r);setMissions(m.missions||[]);setWithdrawals(wd.withdrawals||[]);
    setProfileName(me.user.name||'');setProfilePhoto(me.user.profilePhoto||'');
  }

  useEffect(()=>{
    if(token)loadUser(token).catch(e=>setMessage(e.message));
  },[token]);

  async function auth(e){
    e.preventDefault();setBusy(true);setMessage('در حال بررسی...');
    try{
      if(adminStep===1){
        const d=await request('/admin/gate','',{method:'POST',body:JSON.stringify({password:gatePassword})});
        setGateToken(d.gateToken);setAdminStep(2);setMessage('');return;
      }
      if(adminStep===2){
        const d=await request('/admin/login','',{method:'POST',headers:{Authorization:'Bearer '+gateToken},body:JSON.stringify({email:adminEmail,password:adminPassword})});
        setAdminToken(d.token);setAdminStep(0);setMessage('');return;
      }
      const d=await request(mode==='register'?'/register':'/login','',{
        method:'POST',
        body:JSON.stringify(mode==='register'?{name,email,password,referralCode:refCode}:{email,password})
      });
      setToken(d.token);setUser(d.user);setName(d.user.name||'');setMessage('ورود موفق بود.');
    }catch(e){setMessage(adminStep===1 ? e.message+' (تعداد کاراکترهای رمز واردشده: '+gatePassword.length+')' : e.message);}
    finally{setBusy(false);}
  }

  async function refreshUser(){
    if(!token)return;
    try{await loadUser(token);setMessage('اطلاعات به‌روز شد.');}
    catch(e){setMessage(e.message);}
  }

  async function submitTrade(e){
    e.preventDefault();
    if(!token || !selectedMarketCoin){
      setTradeMessage('ابتدا وارد حساب شوید و یک ارز انتخاب کنید.');
      return;
    }
    const symbol=String(selectedMarketCoin.symbol||'').toUpperCase();
    if(!['BTC','ETH','SOL'].includes(symbol)){
      setTradeMessage('فعلاً فقط BTC، ETH و SOL قابل معامله آزمایشی هستند.');
      return;
    }
    const value=Number(tradeAmount);
    if(!Number.isFinite(value)||value<=0){
      setTradeMessage('مقدار معتبر وارد کنید.');
      return;
    }
    setTradeBusy(true);
    setTradeMessage('در حال ثبت سفارش آزمایشی...');
    try{
      const clientOrderId='trade_'+Date.now()+'_'+Math.random().toString(36).slice(2,10);
      const result=await request('/trade',token,{
        method:'POST',
        body:JSON.stringify({
          side:tradeSide,
          symbol,
          amount:value,
          clientOrderId
        })
      });
      await loadUser(token);
      const latest=await request('/trades',token);
      setTradeRecords(latest.trades||[]);
      setTradeAmount('');
      setTradeMessage(result.message||'معامله ثبت شد.');
    }catch(error){
      setTradeMessage(error.message||'ثبت معامله ناموفق بود.');
    }finally{
      setTradeBusy(false);
    }
  }


  async function loadAdmin(t){
    const [u,s,m,w,d,k,settings]=await Promise.all([
      request('/admin/users',t),request('/admin/stats',t),
      request('/admin/missions',t),request('/admin/withdrawals',t),request('/admin/deposits',t),
      request('/admin/kyc',t),request('/admin/settings',t)
    ]);
    setAdminUsers(u.users||[]);setStats(s);setAdminMissions(m.missions||[]);
    setAdminWithdrawals(w.withdrawals||[]);setAdminDeposits(d.deposits||[]);setAdminKyc(k.submissions||[]);
    setSiteSettings(prev=>({...prev,...(settings.settings||{})}));
  }  async function adminAction(path,body){
    try{
      await request(path,adminToken,{method:'POST',body:JSON.stringify(body)});
      await loadAdmin(adminToken);
      setMessage('عملیات با موفقیت انجام شد.');
    }catch(e){setMessage(e.message);}
  }

  async function submitKyc(e){
    e.preventDefault();
    try{
      await request('/kyc',token,{method:'POST',body:JSON.stringify({fullName:kycName,country,documentNumber})});
      await refreshUser();
      setMessage('درخواست احراز هویت ثبت شد.');
    }catch(e){setMessage(e.message);}
  }

  async function submitWithdrawal(e){
    e.preventDefault();
    try{
      await request('/withdrawals',token,{method:'POST',body:JSON.stringify({amount:Number(amount),address,network})});
      setAmount('');setAddress('');
      await refreshUser();
      setMessage('درخواست برداشت ثبت شد.');
    }catch(e){setMessage(e.message);}
  }


  async function submitDeposit(e){
    e.preventDefault();
    try{
      await request('/deposits',token,{method:'POST',body:JSON.stringify({
        amount:depositAmount,
        method:depositMethod,
        network:depositNetwork,
        reference:depositReference
      })});
      setDepositAmount('');
      setDepositReference('');
      await refreshUser();
      setMessage('درخواست واریز ثبت شد و منتظر بررسی مدیر است.');
    }catch(e){setMessage(e.message);}
  }

  async function startMission(m){
    try{
      const d=await request('/missions/'+m.id+'/start',token,{method:'POST',body:JSON.stringify({})});
      setMessage('ویدیو را تماشا کن؛ پس از تکمیل زمان پاداش را دریافت کن.');
      setMissions(old=>old.map(x=>x.id===m.id?{...x,startId:d.startId}:x));
    }catch(e){setMessage(e.message);}
  }

  async function completeMission(m){
    try{
      await request('/missions/'+m.id+'/complete',token,{method:'POST',body:JSON.stringify({startId:m.startId})});
      await refreshUser();
      const d=await request('/missions',token);
      setMissions(d.missions||[]);
      setMessage('پاداش مأموریت ثبت شد.');
    }catch(e){setMessage(e.message);}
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
    await adminAction('/admin/missions',{
      title:missionTitle,description:missionDescription,videoUrl:missionVideo,
      reward:Number(missionReward),durationSeconds:Number(missionDuration),active:true
    });
    setMissionTitle('');setMissionDescription('');setMissionVideo('');
  }

  function openAdmin(){
    setAdminStep(1);setGatePassword('');setGateToken('');
    setAdminEmail('');setAdminPassword('');setMessage('');
  }

  async function enterAdmin(){
    try{await loadAdmin(adminToken);setMessage('');}
    catch(e){setMessage(e.message);}
  }

  function logout(){
    setToken('');setUser(null);setWallet(null);setPage('خانه');setMessage('');
  }

  if(adminToken&&!adminUsers.length&&!stats){
    return <main className="app dashboard" dir="rtl">
      <h2>در حال دریافت اطلاعات مدیریت...</h2>
      <button className="submit" onClick={enterAdmin}>بارگذاری پنل</button>

    <section className="panel">
      <h2>درخواست‌های واریز</h2>
      {adminDeposits.length===0&&<p>درخواستی برای واریز ثبت نشده است.</p>}
      {adminDeposits.map(d=><div className="coin" key={d.id}>
        <div>
          <strong>{d.amount} USDT</strong>
          <small>روش: {d.method} • شبکه: {d.network}</small>
          <small>شماره پیگیری: {d.reference}</small>
          <small>شناسه کاربر: {d.userId}</small>
          <small>وضعیت: {d.status}</small>
        </div>
        {d.status==='pending'&&<>
          <button onClick={()=>adminAction('/admin/deposits/'+d.id+'/review',{action:'approve'})}>تأیید و افزودن به موجودی</button>
          <button onClick={()=>adminAction('/admin/deposits/'+d.id+'/review',{action:'reject'})}>رد درخواست</button>
        </>}
      </div>)}
    </section>

    <p>{message}</p>
    </main>;
  }

  if(adminToken)return <main className="app dashboard" dir="rtl">
    <header className="topbar">
      <strong>پنل مدیریت CRYPTO WALLET</strong>
      <button className="logout" onClick={()=>{
        setAdminToken('');setGateToken('');setAdminUsers([]);setStats(null);
      }}>خروج مدیر</button>
    </header>
    <section className="balance-card">
      <p>مدیریت صرافی</p>
      <h1>{stats?.totalUsers??adminUsers.length}</h1>
      <p>تعداد کاربران</p>
      <button className="submit" onClick={enterAdmin}>تازه‌سازی اطلاعات</button>
    </section>
    <section className="panel">
      <h2>تنظیمات ظاهری سایت</h2>
      <label>نام سایت</label>
      <input value={siteSettings.siteName||""} onChange={e=>setSiteSettings(v=>({...v,siteName:e.target.value}))}/>
      <label>عنوان اصلی</label>
      <input value={siteSettings.siteTitle||""} onChange={e=>setSiteSettings(v=>({...v,siteTitle:e.target.value}))}/>
      <label>توضیحات سایت</label>
      <textarea value={siteSettings.siteDescription||""} onChange={e=>setSiteSettings(v=>({...v,siteDescription:e.target.value}))}/>
      <label>لینک تصویر لوگو</label>
      <input value={siteSettings.siteLogo||""} onChange={e=>setSiteSettings(v=>({...v,siteLogo:e.target.value}))}/>
      <label>رنگ اصلی</label>
      <input type="color" value={siteSettings.primaryColor||"#c6a84b"} onChange={e=>setSiteSettings(v=>({...v,primaryColor:e.target.value}))}/>
      <label>حالت نمایش</label>
      <select value={siteSettings.theme||"dark"} onChange={e=>setSiteSettings(v=>({...v,theme:e.target.value}))}>
        <option value="dark">شب</option>
        <option value="light">روز</option>
        <option value="auto">خودکار</option>
      </select>
      <label>اندازه فونت</label>
      <input type="number" min="12" max="24" value={siteSettings.fontSize||16} onChange={e=>setSiteSettings(v=>({...v,fontSize:Number(e.target.value)}))}/>
      <button className="submit" onClick={async()=>{
        try{
          const r=await request("/admin/settings",adminToken,{method:"PATCH",body:JSON.stringify(siteSettings)});
          setSiteSettings(v=>({...v,...(r.settings||{})}));
          setMessage(r.message||"تنظیمات ذخیره شد.");
        }catch(e){setMessage(e.message);}
      }}>ذخیره تنظیمات سایت</button>
    </section>

    <section className="panel">
      <h2>مدیریت منوی سایت</h2>
      <p>ترتیب نمایش گزینه‌ها را تنظیم کن یا گزینه‌های موجود را اضافه و حذف کن.</p>
      {(Array.isArray(siteSettings.menuItems)&&siteSettings.menuItems.length?siteSettings.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات']).map((item,index)=><div className="coin" key={item}>
        <strong>{item}</strong>
        <select value={siteSettings.menuIcons?.[item]||"📌"} onChange={e=>setSiteSettings(v=>({...v,menuIcons:{...(v.menuIcons||{}),[item]:e.target.value}}))}>
          {["🏠","👛","💸","👥","🎯","📜","🛡️","⚙️","💱","🔔","📊","⭐","📩","🌐","📌"].map(icon=><option key={icon} value={icon}>{icon}</option>)}
        </select>
        <div>
          <button type="button" disabled={index===0} onClick={()=>setSiteSettings(v=>{const a=[...(v.menuItems?.length?v.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات'])];[a[index-1],a[index]]=[a[index],a[index-1]];return {...v,menuItems:a};})}>↑</button>
          <button type="button" disabled={index===((siteSettings.menuItems?.length||8)-1)} onClick={()=>setSiteSettings(v=>{const a=[...(v.menuItems?.length?v.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات'])];[a[index+1],a[index]]=[a[index],a[index+1]];return {...v,menuItems:a};})}>↓</button>
          <button type="button" onClick={()=>setSiteSettings(v=>({...v,menuItems:(v.menuItems?.length?[...v.menuItems]:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات']).filter((_,i)=>i!==index)}))}>حذف</button>
        </div>
      </div>)}
      <select id="add-site-menu-item" defaultValue="">
        <option value="">افزودن گزینه موجود...</option>
        {['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات'].filter(x=>!(siteSettings.menuItems||[]).includes(x)).map(x=><option key={x} value={x}>{x}</option>)}
      </select>
      <button type="button" onClick={()=>{const el=document.getElementById('add-site-menu-item');if(el?.value){setSiteSettings(v=>({...v,menuItems:[...(v.menuItems?.length?v.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات']),el.value]}));el.value='';}}}>افزودن گزینه</button>
      <button className="submit" onClick={async()=>{try{const r=await request('/admin/settings',adminToken,{method:'PATCH',body:JSON.stringify({menuItems:siteSettings.menuItems||['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات'],menuIcons:siteSettings.menuIcons||{}})});setMessage(r.message||'منو ذخیره شد.');}catch(e){setMessage(e.message);}}}>ذخیره منو</button>
    </section>
<section className="panel">
      <h2>کاربران</h2>
      {adminUsers.map(u=><div className="coin" key={u.id}>
        <div><strong>{u.name}</strong><small>{u.email}</small><small>شناسه: {u.id}</small></div>
        <div className="coin-right"><small>{u.kycStatus}</small><small>{u.balance||0} USDT</small></div>
        <input type="text" inputMode="decimal" placeholder="مبلغ شارژ آزمایشی USDT" value={adminCreditAmounts[u.id]||''} onChange={e=>setAdminCreditAmounts(v=>({...v,[u.id]:e.target.value}))}/>
        <button onClick={()=>{
          const raw=String(adminCreditAmounts[u.id]||'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(',','.');
          const amount=Number(raw);
          if(!Number.isFinite(amount)||amount<=0||amount>1000){setMessage('مبلغ باید بیشتر از صفر و حداکثر ۱۰۰۰ USDT باشد.');return;}
          setAdminCreditConfirm({userId:u.id,amount});
          setMessage('مبلغ بررسی شد. برای ثبت، تأیید شارژ را بزن.');
        }}>بررسی مبلغ</button>
        {adminCreditConfirm?.userId===u.id&&<div className="panel">
          <p>تأیید شارژ آزمایشی {adminCreditConfirm.amount} USDT برای {u.name}؟</p>
          <button onClick={async()=>{
            try{
              const requestId='credit_'+Date.now()+'_'+Math.random().toString(36).slice(2,10);
              const r=await request('/admin/users/'+encodeURIComponent(u.id)+'/test-credit',adminToken,{method:'POST',body:JSON.stringify({amount:adminCreditConfirm.amount,requestId})});
              await loadAdmin(adminToken);
              setAdminCreditAmounts(v=>({...v,[u.id]:''}));
              setAdminCreditConfirm(null);
              setMessage(r.message||'شارژ آزمایشی ثبت شد.');
            }catch(e){setMessage(e.message);}
          }}>تأیید شارژ</button>
          <button onClick={()=>setAdminCreditConfirm(null)}>لغو</button>
        </div>}
        <input type="password" autoComplete="new-password" minLength="8" placeholder="رمز جدید، حداقل ۸ حرف" value={adminResetPasswords[u.id]||''} onChange={e=>setAdminResetPasswords(v=>({...v,[u.id]:e.target.value}))}/>
        <button onClick={async()=>{const pw=adminResetPasswords[u.id]||'';if(pw.length<8){setMessage('رمز جدید باید حداقل ۸ حرف باشد.');return;}if(!window.confirm('رمز این کاربر تغییر کند؟ نشست‌های قبلی او باطل می‌شود.'))return;try{const r=await request('/admin/users/'+encodeURIComponent(u.id)+'/password',adminToken,{method:'POST',body:JSON.stringify({newPassword:pw})});setMessage(r.message||'رمز تغییر کرد.');setAdminResetPasswords(v=>({...v,[u.id]:''}));}catch(e){setMessage(e.message);}}}>تعیین رمز جدید</button>
        <button onClick={()=>adminAction('/admin/users/'+u.id+'/status',{status:u.status==='blocked'?'active':'blocked'})}>
          {u.status==='blocked'?'فعال‌سازی':'مسدودکردن'}
        </button>
      </div>)}
    </section>
    <section className="panel">
      <h2>درخواست‌های احراز هویت</h2>
      {adminKyc.map(k=><div className="coin" key={k.id}>
        <div><strong>{k.fullName}</strong><small>{k.country} • {k.documentNumber}</small></div>
        <button onClick={()=>adminAction('/admin/kyc/'+k.id+'/review',{action:'approve'})}>تأیید</button>
        <button onClick={()=>adminAction('/admin/kyc/'+k.id+'/review',{action:'reject'})}>رد</button>
      </div>)}
    </section>
    <section className="panel">
      <h2>ساخت مأموریت جدید</h2>
      <form onSubmit={createMission}>
        <label>عنوان مأموریت</label>
        <input value={missionTitle} onChange={e=>setMissionTitle(e.target.value)} required/>
        <label>توضیحات</label>
        <input value={missionDescription} onChange={e=>setMissionDescription(e.target.value)}/>
        <label>لینک ویدیو</label>
        <input value={missionVideo} onChange={e=>setMissionVideo(e.target.value)}/>
        <label>پاداش USDT</label>
        <input type="number" value={missionReward} onChange={e=>setMissionReward(e.target.value)} required/>
        <label>مدت ویدیو به ثانیه</label>
        <input type="number" value={missionDuration} onChange={e=>setMissionDuration(e.target.value)} required/>
        <button className="submit">ساخت مأموریت</button>
      </form>
    </section>
    <section className="panel">
      <h2>درخواست‌های برداشت</h2>
      {adminWithdrawals.map(w=><div className="coin" key={w.id}>
        <div><strong>{w.amount} USDT</strong><small>{w.network} • {w.address}</small><small>{w.status}</small></div>
        {w.status==='pending'&&<>
          <button onClick={()=>adminAction('/admin/withdrawals/'+w.id+'/review',{action:'approve'})}>تأیید</button>
          <button onClick={()=>adminAction('/admin/withdrawals/'+w.id+'/review',{action:'reject'})}>رد</button>
        </>}
      </div>)}
    </section>
    <p>{message}</p>
  </main>;  if(!token)return <main className="app" dir="rtl">
    <div className="logo" onClick={openAdmin} role="button" style={{cursor:"pointer"}}>{siteSettings.siteLogo?<img src={siteSettings.siteLogo} alt="لوگو" style={{width:42,height:42,objectFit:"contain"}}/>:"◈"}</div>
    <h1>{siteSettings.siteName||"CRYPTO WALLET"}</h1>
    <p className="subtitle">کیف پول دیجیتال شما</p>
    {adminStep>0?<section className="auth">
      <h2>{adminStep===1?'مرحله اول مدیریت':'مرحله دوم مدیریت'}</h2>
      <form onSubmit={auth}>
        {adminStep===1?<>
          <label>رمز اول مدیر</label>
          <input type="password" name="admin-gate-pass-local" autoComplete="off" value={gatePassword} onChange={e=>setGatePassword(e.target.value)} required/>
          <button className="submit" disabled={busy}>ادامه</button>
        </>:<>
          <label>ایمیل مدیر</label>
          <input type="email" value={adminEmail} onChange={e=>setAdminEmail(e.target.value)} required/>
          <label>رمز اصلی مدیر</label>
          <input type="password" value={adminPassword} onChange={e=>setAdminPassword(e.target.value)} required/>
          <button className="submit" disabled={busy}>ورود مدیر</button>
        </>}
      </form>
      <button className="logout" onClick={()=>setAdminStep(0)}>بازگشت</button>
    </section>:<section className="auth">
      <div className="tabs">
        <button onClick={()=>{setMode('register');setMessage('');}}>ثبت‌نام</button>
        <button onClick={()=>{setMode('login');setMessage('');}}>ورود</button>
      </div>
      <h2>{mode==='register'?'ایجاد حساب':'خوش آمدید'}</h2>
      <form onSubmit={auth}>
        {mode==='register'&&<>
          <label>نام کامل</label>
          <input value={name} onChange={e=>setName(e.target.value)} required/>
          <label>کد دعوت (اختیاری)</label>
          <input value={refCode} onChange={e=>setRefCode(e.target.value)}/>
        </>}
        <label>ایمیل</label>
        <input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/>
        <label>رمز عبور</label>
        <input type="password" minLength="8" value={password} onChange={e=>setPassword(e.target.value)} required/>
        <button className="submit" disabled={busy}>{busy?'لطفاً صبر کنید':mode==='register'?'ایجاد حساب':'ورود به حساب'}</button>
      </form>
    </section>}
    <p>{message}</p>
  </main>;

  return <main className="app dashboard" dir="rtl" style={{'--site-primary':siteSettings.primaryColor||'#c6a84b',fontFamily:siteSettings.fontFamily==='system'?'Arial,Tahoma,sans-serif':siteSettings.fontFamily,fontSize:(Number(siteSettings.fontSize)||16)+'px',background:siteSettings.theme==='light'?'#f5f5f5':undefined,color:siteSettings.theme==='light'?'#222':undefined}}>
    <header className="topbar">
      <div className="brand">
        <span className="logo" onClick={openAdmin} role="button" style={{cursor:"pointer"}}>{siteSettings.siteLogo?<img src={siteSettings.siteLogo} alt="لوگو" style={{width:42,height:42,objectFit:"contain"}}/>:"◈"}</span>
        <strong>{siteSettings.siteName||"CRYPTO WALLET"}</strong>
      </div>
      <button className="iconbtn" onClick={refreshUser}>⟳</button>
    </header>
    <div className="welcome">
      خوش آمدید، {user?.name||email}
      {user?.kycStatus==='verified'&&<span className="gain"> ✓ تأییدشده</span>}
    </div>

    {page==='خانه'&&<>
      <section className="balance-card">
        <p>مجموع موجودی داخلی شما</p>
        <h1>{wallet?.balance??user?.balance??0} USDT</h1>
        <span className="gain">موجودی حساب داخلی</span>
        <div className="actions">
          <button onClick={()=>setPage('کیف پول')}>کیف پول</button>
          <button onClick={()=>setPage('برداشت')}>برداشت</button>
        </div>
      </section>
      <section className="panel">
        <h2>دارایی‌های من</h2>
        <div className="coin">
          <div><strong>تتر</strong><small>USDT</small></div>
          <div className="coin-right"><strong>{wallet?.balance??0}</strong><small>موجودی داخلی</small></div>
        </div>
      </section>
    </>}

    {page==='کیف پول'&&<section className="panel">
      <h2>کیف پول داخلی</h2>
      <h1>{wallet?.balance??0} USDT</h1>
      <p className="notice">این موجودی داخلی است؛ هنوز به بلاکچین وصل نیست و آدرس واریز واقعی ندارد.</p>
      <h2>دارایی‌های من</h2>
      {['USDT','BTC','ETH','SOL'].map(coin=>{
        const asset = wallet?.wallets?.[coin] || {available:0,locked:0};
        return <div className="coin" key={coin}>
          <div>
            <strong>{coin}</strong>
            <small>موجودی آزاد: {asset.available}</small>
            <small>موجودی قفل‌شده: {asset.locked}</small>
          </div>
        </div>;
      })}

      <h2>ثبت درخواست واریز</h2>
      <p className="notice">این بخش فقط درخواست واریز داخلی ثبت می‌کند. تا زمانی که مدیر پرداخت را مستقل بررسی نکرده، مبلغی به موجودی اضافه نمی‌شود. این برنامه آدرس واقعی بلاکچین ارائه نمی‌کند.</p>
      <form onSubmit={submitDeposit}>
        <label>مبلغ به USDT</label>
        <input type="number" min="0.00000001" step="0.00000001" value={depositAmount} onChange={e=>setDepositAmount(e.target.value)} required/>
        <label>روش پرداخت</label>
        <select value={depositMethod} onChange={e=>setDepositMethod(e.target.value)}>
          <option>انتقال دستی</option>
          <option>صرافی</option>
          <option>انتقال بانکی</option>
          <option>روش دیگر</option>
        </select>
        <label>شبکه یا روش انتقال</label>
        <select value={depositNetwork} onChange={e=>setDepositNetwork(e.target.value)}>
          <option>TRC20</option>
          <option>ERC20</option>
          <option>BEP20</option>
          <option>انتقال بانکی</option>
          <option>سایر</option>
        </select>
        <label>شماره پیگیری یا مرجع پرداخت</label>
        <input value={depositReference} onChange={e=>setDepositReference(e.target.value)} required minLength="3"/>
        <button className="submit">ثبت درخواست واریز</button>
      </form>
      <h2>درخواست‌های واریز من</h2>
      {deposits.length===0?<p>هنوز درخواستی ثبت نکرده‌اید.</p>:deposits.map(d=><div className="coin" key={d.id}>
        <div>
          <strong>{d.amount} USDT</strong>
          <small>{d.method} • {d.network}</small>
          <small>پیگیری: {d.reference}</small>
          <small>وضعیت: {d.status==='pending'?'در انتظار بررسی':d.status==='approved'?'تأیید شده':'رد شده'}</small>
        </div>
      </div>)}

      <button className="submit" onClick={refreshUser}>به‌روزرسانی موجودی</button>
    </section>}

    {page==='برداشت'&&<section className="panel">
      <h2>درخواست برداشت USDT</h2>
      {user?.kycStatus!=='verified'&&<p className="notice">برای برداشت، ابتدا احراز هویت شما باید توسط مدیر تأیید شود.</p>}
      <form onSubmit={submitWithdrawal}>
        <label>مقدار USDT</label>
        <input type="number" min="0.00000001" step="0.00000001" value={amount} onChange={e=>setAmount(e.target.value)} required/>
        <label>شبکه</label>
        <select value={network} onChange={e=>setNetwork(e.target.value)}>
          <option>TRC20</option><option>ERC20</option><option>BEP20</option>
        </select>
        <label>آدرس مقصد</label>
        <input value={address} onChange={e=>setAddress(e.target.value)} required/>
        <button className="submit">ثبت درخواست</button>
      </form>
      <h3>درخواست‌های من</h3>
      {withdrawals.map(w=><div className="coin" key={w.id}>
        <strong>{w.amount} USDT</strong><small>{w.network} • {w.status}</small>
      </div>)}
    </section>}

    {page==='تأیید هویت'&&<section className="panel">
      <h2>تأیید هویت (KYC)</h2>
      <p>وضعیت: {user?.kycStatus||'not_verified'}</p>
      <form onSubmit={submitKyc}>
        <label>نام کامل</label>
        <input value={kycName} onChange={e=>setKycName(e.target.value)} required/>
        <label>کشور</label>
        <input value={country} onChange={e=>setCountry(e.target.value)} required/>
        <label>شماره سند هویت</label>
        <input value={documentNumber} onChange={e=>setDocumentNumber(e.target.value)} required/>
        <button className="submit">ارسال درخواست احراز هویت</button>
      </form>
    </section>}

    {page==='دعوت دوستان'&&<section className="panel">
      <h2>دعوت دوستان</h2>
      <h1>{referral?.reward||2} USDT</h1>
      <p>پاداش هر دعوت پس از تأیید هویت دوست شما پرداخت می‌شود.</p>
      <div className="notice">کد دعوت شما: {referral?.referralCode||'...'}</div>
      <p>تعداد دعوت‌شده‌ها: {referral?.invited||0}</p>
      <button className="submit" onClick={()=>navigator.clipboard?.writeText(referral?.referralCode||'')}>کپی کد دعوت</button>
      <button className="submit" onClick={()=>navigator.clipboard?.writeText(window.location.origin+'/?ref='+encodeURIComponent(referral?.referralCode||''))}>کپی لینک دعوت</button>
    </section>}

    {page==='مأموریت‌ها'&&<section className="panel">
      <h2>مأموریت‌ها و پاداش‌ها</h2>
      {missions.length===0?<p>فعلاً مأموریتی موجود نیست.</p>:missions.map(m=><div className="coin" key={m.id}>
        <div>
          <strong>{m.title}</strong>
          <small>{m.description}</small>
          <small>پاداش: {m.reward} USDT</small>
          {m.videoUrl&&<p><a href={m.videoUrl} target="_blank" rel="noreferrer">تماشای ویدیو</a></p>}
        </div>
        {m.completed?<span className="gain">تکمیل‌شده</span>:m.startId?
          <button onClick={()=>completeMission(m)}>دریافت پاداش</button>:
          <button onClick={()=>startMission(m)}>شروع مأموریت</button>}
      </div>)}
    </section>}

    {page==='تاریخچه'&&<section className="panel">
      <h2>تاریخچه تراکنش‌ها</h2>
      {history.length===0?<p>تراکنشی ثبت نشده است.</p>:history.map(x=><div className="coin" key={x.id}>
        <div><strong>{x.note||x.type}</strong><small>{x.createdAt}</small></div>
        <strong>{x.amount} USDT</strong>
      </div>)}
    </section>}

    {page==='معامله'&&<section className="panel">
      <h2>Market</h2>
      {selectedMarketCoin&&<MarketChart coin={selectedMarketCoin}/>}
      <div style={{display:'flex',gap:12,margin:'16px 0'}}>
        <button type="button" onClick={()=>setTradeSide('BUY')} style={{flex:1,padding:14,background:tradeSide==='BUY'?'#16a34a':'#334155',color:'#fff',border:0,borderRadius:8,fontWeight:'bold'}}>BUY</button>
        <button type="button" onClick={()=>setTradeSide('SELL')} style={{flex:1,padding:14,background:tradeSide==='SELL'?'#dc2626':'#334155',color:'#fff',border:0,borderRadius:8,fontWeight:'bold'}}>SELL</button>
      </div>
      <p>حالت انتخاب‌شده: {tradeSide==='BUY'?'خرید':'فروش'}</p>
      <section className="panel" style={{margin:'14px 0',padding:14}}>
        <h3>فرم سفارش آزمایشی</h3>
        {selectedMarketCoin&&<>
          <p>ارز انتخاب‌شده: <strong>{selectedMarketCoin.name} ({String(selectedMarketCoin.symbol||'').toUpperCase()})</strong></p>
          <p>قیمت نمایشی: <strong>{Number(selectedMarketCoin.current_price||0).toLocaleString('en-US',{maximumFractionDigits:8})} USDT</strong></p>
          <p>موجودی آزاد شما: <strong>{tradeSide==='BUY'?(wallet?.wallets?.USDT?.available??0)+' USDT':(wallet?.wallets?.[String(selectedMarketCoin.symbol||'').toUpperCase()]?.available??0)+' '+String(selectedMarketCoin.symbol||'').toUpperCase()}</strong></p>
        </>}
        <form onSubmit={submitTrade}>
          <label>{tradeSide==='BUY'?'مقدار خرید به USDT':'مقدار فروش به واحد ارز'}</label>
          <input
            type="number"
            min="0"
            step="any"
            value={tradeAmount}
            onChange={e=>setTradeAmount(e.target.value)}
            placeholder={tradeSide==='BUY'?'مثلاً 10 USDT':'مثلاً 0.001 BTC'}
            required
          />
          <p>کارمزد معامله: ۰٫۱٪</p>
          <button className="submit" type="submit" disabled={tradeBusy||!token||!selectedMarketCoin||!['BTC','ETH','SOL'].includes(String(selectedMarketCoin.symbol||'').toUpperCase())}>
            {tradeBusy?'در حال ثبت...':tradeSide==='BUY'?'تأیید خرید':'تأیید فروش'}
          </button>
        </form>
        {tradeMessage&&<p role="status">{tradeMessage}</p>}
      </section>
      <section className="panel" style={{margin:'14px 0',padding:14}}>
        <h3>آخرین معاملات</h3>
        {tradeRecords.length===0?<p>هنوز معامله‌ای ثبت نشده است.</p>:tradeRecords.slice(0,10).map(t=>
          <div className="coin" key={t.id}>
            <div><strong>{t.side==='BUY'?'خرید':'فروش'} {t.symbol}</strong><small>{t.createdAt}</small></div>
            <strong>{Number(t.quantity).toFixed(8)} {t.symbol}</strong>
          </div>
        )}
      </section>

      <input value={marketSearch} onChange={e=>setMarketSearch(e.target.value)} placeholder="جستجوی نام یا نماد ارز..." />
      {marketLoading&&<p>در حال دریافت اطلاعات بازار...</p>}
      {marketError&&<p>{marketError}</p>}
      {!marketLoading&&!marketError&&marketCoins.filter(c=>(c.name||'').toLowerCase().includes(marketSearch.toLowerCase())||(c.symbol||'').toLowerCase().includes(marketSearch.toLowerCase())).map(c=><div className="coin market-coin-row" key={c.id} role="button" tabIndex={0} onClick={()=>setSelectedMarketCoin(c)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelectedMarketCoin(c);}}}>
        <div>
          {c.image&&<img src={c.image} alt="" width="30" height="30" />}
          <strong>{c.name}</strong>
          <small>{(c.symbol||'').toUpperCase()}</small>
          <small>ارزش بازار: {Number(c.market_cap||0).toLocaleString('en-US')} $</small>
          <small>حجم معاملات: {Number(c.total_volume||0).toLocaleString('en-US')} $</small>
        </div>
        <div className="coin-right">
          <strong>{'$'}{Number(c.current_price||0).toLocaleString('en-US',{maximumFractionDigits:8})}</strong>
          <small>{Number(c.price_change_percentage_24h||0).toFixed(2)}%</small>
        </div>
      </div>)}
      {!marketLoading&&!marketError&&marketCoins.length===0&&<p>ارزی دریافت نشد.</p>}
      <div style={{display:'flex',gap:10,justifyContent:'center',marginTop:16}}>
        <button disabled={marketPage===1||marketLoading} onClick={()=>setMarketPage(p=>p-1)}>صفحه قبلی</button>
        <strong>صفحه {marketPage}</strong>
        <button disabled={marketLoading||marketCoins.length<100} onClick={()=>setMarketPage(p=>p+1)}>صفحه بعدی</button>
      </div>
    </section>}

    {page==='تنظیمات'&&<section className="panel">
      <h2>تنظیمات حساب</h2>
      <form onSubmit={saveProfile}>
        <label>نام نمایشی</label>
        <input value={profileName} onChange={e=>setProfileName(e.target.value)}/>
        <label>عکس پروفایل (آدرس تصویر)</label>
        <input value={profilePhoto} onChange={e=>setProfilePhoto(e.target.value)} placeholder="https://..."/>
        <button className="submit">ذخیره پروفایل</button>
      </form>
      <p>{email}</p>
      <button className="logout" onClick={logout}>خروج از حساب</button>
    </section>}

    <nav className="bottom-nav">
      {(Array.isArray(siteSettings.menuItems)&&siteSettings.menuItems.length?siteSettings.menuItems:['خانه','کیف پول','معامله','برداشت','دعوت دوستان','مأموریت‌ها','تاریخچه','تأیید هویت','تنظیمات']).map(p=>
        <button key={p} onClick={()=>setPage(p)}><span className="nav-icon">{siteSettings.menuIcons?.[p]||"📌"}</span><small>{p}</small></button>
      )}
    </nav>
    <p className="notice">CRYPTO WALLET • نسخه آزمایشی</p>
    <p>{message}</p>
  </main>;
}
