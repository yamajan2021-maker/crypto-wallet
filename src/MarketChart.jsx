import { vxText } from './system-i18n.js';
import React,{useEffect,useRef,useState} from 'react';
import {createChart,CandlestickSeries} from 'lightweight-charts';

const frames=[
  ['1m','1 دقیقه','1m',500],
  ['5m','5 دقیقه','5m',500],
  ['10m','10 دقیقه','5m',500],
  ['15m','15 دقیقه','15m',500],
  ['30m','30 دقیقه','30m',500],
  ['1h','1 ساعت','1h',500],
  ['4h','4 ساعت','4h',500],
  ['1D','1 روز','1d',96],
  ['1W','1 هفته','1h',168],
  ['1M','1 ماه','1d',30],
  ['1Y','1 سال','1d',365]
];

export default function MarketChart({coin,language}){
  const host=useRef(null);
  const [frame,setFrame]=useState('1h');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');

  useEffect(()=>{
    if(!host.current||!coin?.symbol)return;
    let cancelled=false;
    const el=host.current;
    const chart=createChart(el,{
      width:el.clientWidth,
      height:330,
      layout:{
        background:{type:'solid',color:'#111827'},
        textColor:'#d1d5db'
      },
      grid:{
        vertLines:{color:'#263244'},
        horzLines:{color:'#263244'}
      },
      rightPriceScale:{borderColor:'#334155'},
      timeScale:{
        borderColor:'#334155',
        timeVisible:true,
        secondsVisible:false
      },
      crosshair:{mode:0}
    });

    const candles=chart.addSeries(CandlestickSeries,{
      upColor:'#16c784',
      downColor:'#ea3943',
      borderVisible:false,
      wickUpColor:'#16c784',
      wickDownColor:'#ea3943'
    });

    const resize=new ResizeObserver(entries=>{
      if(entries[0]&&chart){
        chart.applyOptions({width:entries[0].contentRect.width});
      }
    });
    resize.observe(el);

    let hasInitialData=false;
    let lastCandleTime=0;

    async function load(){
      if(!hasInitialData)setLoading(true);
      setError('');
      try{
        const selected=frames.find(x=>x[0]===frame)||frames[5];
        const symbol=(coin.symbol||'').toUpperCase()+'USDT';
        const url='https://data-api.binance.vision/api/v3/klines?symbol='+symbol+'&interval='+selected[2]+'&limit='+selected[3];
        const response=await fetch(url);
        const rows=await response.json();
        if(!response.ok||!Array.isArray(rows)){
          throw Error('برای این ارز در Binance جفت USDT پیدا نشد.');
        }

        let data=rows.map(r=>({
          time:Math.floor(Number(r[0])/1000),
          open:Number(r[1]),
          high:Number(r[2]),
          low:Number(r[3]),
          close:Number(r[4])
        }));

        if(frame==='10m'){
          const grouped=[];
          for(let i=0;i<data.length;i+=2){
            const a=data[i],b=data[i+1];
            if(!b)continue;
            grouped.push({
              time:a.time,
              open:a.open,
              high:Math.max(a.high,b.high),
              low:Math.min(a.low,b.low),
              close:b.close
            });
          }
          data=grouped;
        }

        if(cancelled)return;

        if(!hasInitialData){
          candles.setData(data);
          chart.timeScale().fitContent();
          hasInitialData=true;
        }else{
          const updates=data.filter(c=>c.time>=lastCandleTime);
          updates.forEach(c=>candles.update(c));
        }

        if(data.length){
          lastCandleTime=data[data.length-1].time;
        }
      }catch(e){
        if(!cancelled)setError(e.message||'دریافت نمودار ناموفق بود.');
      }finally{
        if(!cancelled)setLoading(false);
      }
    }

    load();
    const timer=setInterval(load,10000);
    return ()=>{
      cancelled=true;
      clearInterval(timer);
      resize.disconnect();
      chart.remove();
    };
  },[coin?.symbol,frame]);

  return <section className="market-chart">
    <div className="market-chart-heading">
      <strong>{(coin?.symbol||'').toUpperCase()} / USDT</strong>
      <span>{coin?.name||''}</span>
    </div>
    <div className="market-timeframes">
      {frames.map(f=><button
        key={f[0]}
        className={frame===f[0]?'active':''}
        onClick={()=>setFrame(f[0])}
      >{f[0]}</button>)}
    </div>
    {loading&&<p>{vxText("در حال دریافت کندل‌های بازار...",language)}</p>}
    {error&&<p className="market-chart-error">{vxText(error,language)}</p>}
    <div ref={host} className="market-chart-area"/>
  </section>;
}
