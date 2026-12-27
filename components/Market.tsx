'use client'
import Link from 'next/link'
import {useEffect,useRef,useState} from 'react'
import {createClient} from '@/lib/supabase/client'
import {useRouter} from 'next/navigation'
type Lot={n:number;price?:number;ticket?:string;own?:boolean}
type MarketData={main:number;volume?:number;sold?:number;points:number;mine:Lot[];items:Lot[];saved:Lot[];history:{n:number;price:number;bought:boolean;stamp:string}[]}
const tabs=['Витрина','Коллекция','Избранное','Сделки']
const actions={buy:'Купить',sell:'Выставить',activate:'Сделать основным',cancel:'Снять с продажи'}
type Action=keyof typeof actions
const coins=(x:number)=>x.toLocaleString('ru')+' ✦'
function rarity(n:number){
 if(n===0)return 'Уникальный'
 const s=String(n)
 return /^(\d)\1{2,}$/.test(s)||/^\d0{3,}$/.test(s)||(s.length>=4&&'123456789'.includes(s))?'Особенный':n<100?'Легендарный':n<1000?'Эпический':n<10000?'Редкий':'Обычный'
}
export default function Market({initial}:{initial:MarketData|null}){
 const [data,set]=useState(initial),[tab,show]=useState(0),[q,search]=useState(''),[sort,order]=useState('recent'),[page,move]=useState(0)
 const [confirm,choose]=useState<{op:Action;lot:Lot}|null>(null),[price,ask]=useState(''),[otp,code]=useState(''),[busy,wait]=useState(false),[msg,say]=useState(''),[error,fail]=useState('')
 const modal=useRef<HTMLDialogElement>(null),seq=useRef(0),lock=useRef(false)
 const router=useRouter()
 const sb=createClient()
 async function run(op='browse',item?:Lot){
  if(lock.current)return
  const write=op!=='browse',id=++seq.current
  if(write){lock.current=true;wait(true);say('');fail('')}
  try{
   if(['sell','buy','activate'].includes(op)){
    const {data:f}=await sb.auth.mfa.listFactors()
    const factorId=f?.totp[0]?.id
    if(!factorId)return fail('Сначала подключите двухфакторную защиту.')
    const {error}=await sb.auth.mfa.challengeAndVerify({factorId,code:otp})
    code('')
    if(error)return fail('Проверьте код или дождитесь следующего.')
   }
   const result=await sb.rpc('number_market',{op,num:item?.n,cost:op==='sell'?Number(price):item?.price,lot:item?.ticket,term:q,ordering:sort,page_no:page})
   if(id!==seq.current)return
   if(result.error||!result.data?.mine){
    const reason:Record<string,string>={funds:'Недостаточно баллов',changed:'Лот изменился. Обновите витрину.',listed:'Сначала снимите номер с продажи.',full:'Нет свободных мест',mfa:'Подтвердите действие новым кодом.'}
    const text=reason[result.error?.message||'']||'Не удалось обновить магазин. Повторите попытку.'
    if(modal.current?.open)fail(text);else say(text)
    return
   }
   set(result.data)
   if(write){
    modal.current?.close()
    if(op==='buy'){show(1);say('Номер в коллекции. Основной номер не изменился.')}
    if(op==='sell'){show(1);say('Номер выставлен на продажу')}
    if(op==='cancel')say('Объявление снято')
    if(op==='activate'){say('Основной номер изменён');router.refresh()}
   }
  }catch{(modal.current?.open?fail:say)('Нет связи. Проверьте историю сделок перед повтором.')}
  finally{if(write){lock.current=false;wait(false)}}
 }
 useEffect(()=>{
  const t=initial&&q===''&&sort==='recent'&&page===0&&seq.current===0?undefined:setTimeout(()=>void run(),300)
  if(t!==undefined)seq.current++
  const refresh=()=>{if(!document.hidden&&!modal.current?.open)void run()}
  const timer=setInterval(refresh,45000)
  window.addEventListener('focus',refresh)
  return ()=>{clearTimeout(t);clearInterval(timer);window.removeEventListener('focus',refresh)}
 },[q,sort,page])
 function open(op:Action,lot:Lot){choose({op,lot});ask('');code('');fail('');modal.current?.showModal()}
 if(!data)return <div className="card">Магазин временно недоступен. <button className="pill" onClick={()=>run()}>Повторить</button></div>
 const rows=tab===0?data.items.slice(0,24):tab===1?data.mine:data.saved
 const watched=(n:number)=>data.saved.some(x=>x.n===n)
 const amount=confirm?.op==='sell'?Number(price):confirm?.lot.price
 return <div className="market13">
  <header><div><h1>Магазин номеров</h1><p>Покупайте номера за баллы и собирайте коллекцию.</p></div><Link href="/club" className="pill">{coins(data.points)} ＋</Link></header>
  <div className="vault13"><div><small>МОЙ ОСНОВНОЙ НОМЕР</small><strong className="num">#{data.main}</strong><span>{rarity(data.main)} · В коллекции {data.mine.length}</span></div>
   <button disabled={busy} onClick={()=>show(1)}>Продать номер ↗</button></div>
  <nav>{tabs.map((x,i)=><button key={x} aria-pressed={tab===i} onClick={()=>{show(i);say('')}}>{x}{i===2&&data.saved.some(y=>y.ticket&&!y.own)?' •':''}</button>)}</nav>
  {tab===0&&<><div className="filters13"><input className="inp" inputMode="numeric" placeholder="Поиск по цифрам" aria-label="Номер" value={q} maxLength={10} disabled={busy} onChange={e=>{search(e.target.value.replace(/\D/g,''));move(0)}}/><select className="inp" disabled={busy} value={sort} aria-label="Сортировка" onChange={e=>{order(e.target.value);move(0)}}><option value="recent">Новые</option><option value="cheap">Дешевле</option><option value="small">Меньше цифр</option></select></div>
   {q.length>0&&Number(q)<=2147483647&&<button className="pill" disabled={busy} onClick={()=>run(watched(+q)?'forget':'watch',{n:+q})}>{watched(+q)?'Убрать из избранного':'☆ Сохранить #'+Number(q)}</button>}</>}
  {msg&&<p role="status">{msg}</p>}
  {tab===3?<div className="card"><p>Всего сделок на площадке · {data.volume??0}　 Ваши продажи · {data.sold??0}</p>{!data.history.length&&'Здесь появятся ваши покупки и продажи.'}{data.history.map((x,i)=><div className="row9 flex-wrap justify-between" key={i}><b>#{x.n}</b><span>{x.bought?'Покупка −':'Продажа +'}{coins(x.price)}</span><small>{new Date(x.stamp).toLocaleString('ru')}</small></div>)}</div>:
  <div className="lots13">{rows.map(x=>{
   const own=tab===1||x.own
   return <article className="card" key={x.n}><div className={'ticket13 t'+(x.n%4)}><small>{rarity(x.n)}</small><b className="num">#{x.n}</b><span>{x.n===data.main?'Основной':own?'Мой номер':'NUMBER'}</span></div>
    <div className="flex items-center justify-between"><b>{x.ticket?coins(x.price!):own?'В коллекции':'Не продаётся'}</b>
    {!own&&<button className="pill" disabled={busy} aria-label="Избранное" aria-pressed={watched(x.n)} onClick={()=>run(watched(x.n)?'forget':'watch',x)}>{watched(x.n)?'★':'☆'}</button>}</div>
    {own&&x.n!==data.main&&!x.ticket&&<button className="btn-s" disabled={busy} onClick={()=>open('activate',x)}>Сделать основным</button>}
    {(own||x.ticket)&&<button className="btn-p" disabled={busy} onClick={()=>open(own?(x.ticket?'cancel':'sell'):'buy',x)}>{own?(x.ticket?'Снять с продажи':'Выставить на продажу'):'Купить'}</button>}
   </article>})}
   {!rows.length&&<div className="card col-span-full text-center"><h2>{tab===2?'Избранное пока пусто':q?'Совпадений нет':'Пока нет объявлений'}</h2><p>{tab===2?'Отметьте номер звёздочкой на витрине.':'Здесь появятся номера, которые выставят пользователи.'}</p><button className="btn-s mt-4" onClick={()=>{show(tab===2?0:1);search('');move(0)}}>{tab===2?'На витрину':'Моя коллекция'}</button></div>}
  </div>}
  {tab===0&&<div className="flex justify-between">{page>0&&<button className="pill" onClick={()=>move(page-1)}>← Назад</button>}{data.items.length>24&&<button className="pill" onClick={()=>move(page+1)}>Дальше →</button>}</div>}
  <dialog ref={modal} className="editor9" onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>{choose(null);code('')}}>
   {confirm&&<form className="space-y-4" onSubmit={e=>{e.preventDefault();run(confirm.op,confirm.lot)}}>
    <h2>{actions[confirm.op]} #{confirm.lot.n}</h2>
    {confirm.op==='sell'&&<><label className="block">Цена в баллах ✦<input className="inp mt-2" required type="number" min={1} max={1000000} step={1} value={price} onChange={e=>ask(e.target.value)}/></label>
    <p>{confirm.lot.n===data.main?'После продажи вы получите случайный номер. Вернуть прежний номер автоматически нельзя. Старые ссылки и QR-коды перестанут вести на ваш профиль.':'После продажи номер исчезнет из коллекции.'} Сделка необратима.</p></>}
    {confirm.op==='buy'&&<p>Номер добавится в коллекцию. После покупки останется {coins(data.points-amount!)}. Вернуть баллы нельзя.</p>}
    {confirm.op==='activate'&&<p>Старый номер останется в коллекции. Ссылки и QR-коды профиля изменятся.</p>}
    {confirm.op!=='cancel'&&<><Link className="block text-acc" href="/security">Настроить двухфакторную защиту ↗</Link><input className="inp" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" placeholder="Код из приложения" value={otp} onChange={e=>code(e.target.value)}/></>}
    {error&&<div role="alert" className="text-err">{error}</div>}
    <button className="btn-p w-full" disabled={busy||(confirm.op==='buy'&&data.points<amount!)}>{busy?'Подождите…':confirm.op==='buy'&&data.points<amount!?'Недостаточно баллов':actions[confirm.op]+(amount&&confirm.op!=='cancel'?' за '+coins(amount):'')}</button>
    <button className="btn-s w-full" type="button" disabled={busy} onClick={()=>modal.current?.close()}>Назад</button>
   </form>}
  </dialog>
 </div>
}
