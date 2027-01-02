import { vxText } from '../system-i18n.js';
import React,{useState,useEffect} from 'react';

const words = {
 en:['Support tickets','New ticket','Subject','Message','Send','Refresh','Close ticket','Back','You','Support','Open','Answered','Closed','Deposit','Withdrawal','Verification','Account','Trading','Other','Tracking number','Request failed'],
 fa:['تیکت‌های پشتیبانی','درخواست جدید','موضوع','پیام','ارسال','به‌روزرسانی','بستن تیکت','بازگشت','شما','پشتیبانی','باز','پاسخ داده شد','بسته','واریز','برداشت','احراز هویت','حساب کاربری','معاملات','سایر','شماره پیگیری','درخواست ناموفق بود'],
 ps:['د ملاتړ ټکټونه','نوې غوښتنه','موضوع','پیغام','لېږل','تازه کول','ټکټ تړل','بېرته','تاسو','ملاتړ','خلاص','ځواب شوی','تړلی','زیرمه','ایستل','تایید','حساب','سوداګري','نور','د تعقیب شمېره','غوښتنه ناکامه شوه'],
 ar:['تذاكر الدعم','طلب جديد','الموضوع','الرسالة','إرسال','تحديث','إغلاق التذكرة','رجوع','أنت','الدعم','مفتوحة','تم الرد','مغلقة','إيداع','سحب','التحقق','الحساب','التداول','أخرى','رقم التتبع','فشل الطلب'],
 ur:['معاونت ٹکٹ','نئی درخواست','موضوع','پیغام','بھیجیں','تازہ کریں','ٹکٹ بند کریں','واپس','آپ','معاونت','کھلا','جواب دیا گیا','بند','ڈپازٹ','رقم نکالیں','تصدیق','اکاؤنٹ','ٹریڈنگ','دیگر','ٹریکنگ نمبر','درخواست ناکام'],
 tr:['Destek talepleri','Yeni talep','Konu','Mesaj','Gönder','Yenile','Talebi kapat','Geri','Siz','Destek','Açık','Yanıtlandı','Kapalı','Yatırma','Çekim','Doğrulama','Hesap','İşlem','Diğer','Takip numarası','İstek başarısız'],
 ru:['Обращения','Новое обращение','Тема','Сообщение','Отправить','Обновить','Закрыть','Назад','Вы','Поддержка','Открыто','Отвечено','Закрыто','Пополнение','Вывод','Проверка','Аккаунт','Торговля','Другое','Номер обращения','Ошибка запроса'],
 zh:['支持工单','新工单','主题','消息','发送','刷新','关闭工单','返回','您','客服','待处理','已回复','已关闭','充值','提现','身份验证','账户','交易','其他','追踪编号','请求失败']
};

const categories=[
 'deposit','withdrawal','kyc','account','trade','other'
];

export default function SupportCenter({
 token,language='en',admin=false
}){
 const w=words[language]||words.en;
 const [tickets,setTickets]=useState([]);
 const [selected,setSelected]=useState('');
 const [detail,setDetail]=useState(null);
 const [creating,setCreating]=useState(false);
 const [category,setCategory]=useState('other');
 const [subject,setSubject]=useState('');
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);

 const base=admin
  ? '/api/admin/support/tickets'
  : '/api/support/tickets';

 const statusLabel=s=>({
  open:w[10],answered:w[11],closed:w[12]
 }[s]||s);

 const api=React.useCallback(async (path,body)=>{
  const r=await fetch(base+path,{
   method:body===undefined?'GET':'POST',
   cache:'no-store',
   headers:{
    Authorization:'Bearer '+token,
    'Content-Type':'application/json'
   },
   ...(body===undefined?{}:{
    body:JSON.stringify(body)
   })
  });
  const d=await r.json();
  if(!r.ok)throw new Error(d.message||w[20]);
  return d;
 },[base,token,w]);

 useEffect(()=>{
  let active=true;
  let loading=false;

  async function refresh(){
   if(loading)return;
   loading=true;
   try{
    const list=await api('');
    if(!active)return;
    setTickets(list.tickets||[]);

    if(selected){
     const d=await api('/'+encodeURIComponent(selected));
     if(active)setDetail(d);
    }
    if(active)setError('');
   }catch(e){
    if(active)setError(e.message);
   }finally{
    loading=false;
   }
  }

  refresh();
  const timer=setInterval(refresh,10000);

  return ()=>{
   active=false;
   clearInterval(timer);
  };
 },[api,selected]);

 async function refreshNow(){
  setError('');
  try{
   const list=await api('');
   setTickets(list.tickets||[]);
   if(selected){
    setDetail(await api('/'+encodeURIComponent(selected)));
   }
  }catch(e){setError(e.message);}
 }

 async function send(e){
  e.preventDefault();
  if(busy||!message.trim())return;
  setBusy(true);
  setError('');

  try{
   if(creating&&!admin){
    const d=await api('',{
     category,subject,message
    });
    setCreating(false);
    setSubject('');
    setDetail(null);
    setSelected(d.ticketId);
   }else if(selected){
    const path='/'+encodeURIComponent(selected);
    await api(path+'/messages',{message});
    setDetail(await api(path));
   }
   setMessage('');
   const list=await api('');
   setTickets(list.tickets||[]);
  }catch(e){setError(e.message);}
  finally{setBusy(false);}
 }

 async function closeTicket(){
  if(!admin||!selected||busy)return;
  if(!window.confirm(w[6]+'?'))return;
  setBusy(true);
  try{
   const path='/'+encodeURIComponent(selected);
   await api(path+'/close',{});
   setDetail(await api(path));
   setTickets((await api('')).tickets||[]);
  }catch(e){setError(e.message);}
  finally{setBusy(false);}
 }

 return <section className="vx-ticket-center">
  <h3>{w[0]}</h3>

  <div className="vx-ticket-actions">
   {!admin&&!creating&&!selected&&
    <button type="button" onClick={()=>{
     setCreating(true);setMessage('');
    }}>{w[1]}</button>}
   <button type="button" disabled={busy}
    onClick={refreshNow}>{w[5]}</button>
   {(selected||creating)&&
    <button type="button" disabled={busy}
     onClick={()=>{
      setSelected('');setDetail(null);
      setCreating(false);setMessage('');
     }}>{w[7]}</button>}
  </div>

  {error&&<p role="alert">{vxText(error,language)}</p>}

  {!selected&&!creating&&tickets.map(item=>
   <button type="button" key={item.id}
    className="vx-ticket-item"
    onClick={()=>{
     setDetail(null);setMessage('');
     setSelected(item.id);
    }}>
    <strong>{item.subject}</strong>
    <small>{statusLabel(item.status)}</small>
    <small dir="ltr">{item.id}</small>
   </button>
  )}

  {selected&&detail?.ticket?.id===selected&&<>
   <h4>{detail.ticket.subject}</h4>
   <small>{w[19]}:</small>
   <p className="vx-ticket-id" dir="ltr">
    {selected}
   </p>
   <p>{statusLabel(detail.ticket.status)}</p>

   <div className="vx-chat-messages">
    {(detail.messages||[]).map(m=>
     <div key={m.id}
      className={'vx-chat-message vx-chat-'+m.sender_role}>
      <strong>
       {m.sender_role==='admin'?w[9]:admin?'User':w[8]}
      </strong>
      <p>{m.message}</p>
      <small>
       {new Date(m.created_at).toLocaleString()}
      </small>
     </div>
    )}
   </div>

   {admin&&detail.ticket.status!=='closed'&&
    <button type="button" disabled={busy}
     onClick={closeTicket}>{w[6]}</button>}
  </>}

  {(creating||
   (selected&&detail?.ticket?.id===selected&&
    detail.ticket.status!=='closed'))&&
   <form onSubmit={send}>
    {creating&&<>
     <select value={category}
      onChange={e=>setCategory(e.target.value)}>
      {categories.map((c,i)=>
       <option key={c} value={c}>{w[13+i]}</option>
      )}
     </select>
     <input required maxLength={120}
      placeholder={w[2]} value={subject}
      onChange={e=>setSubject(e.target.value)}/>
    </>}
    <textarea required maxLength={4000}
     rows={4} placeholder={w[3]}
     value={message}
     onChange={e=>setMessage(e.target.value)}/>
    <button disabled={busy} type="submit">
     {w[4]}
    </button>
   </form>}
 </section>;
}
