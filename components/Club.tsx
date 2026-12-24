'use client'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import {createClient} from '@/lib/supabase/client'
import {useI18n} from './I18nProvider'
import {Pass} from './Pass'
type Notice={id:number;kind:string;body:string;num:number|null;stamp:string;fresh:boolean}
type Data={style:number;points:number;invites:number;claimed:boolean;unlocked:boolean;events:Notice[]|null;leaders:{name:string;number:number;likes:number;activity:number;rarity:number}[]}
export function Ask({id}:{id:string}){
 const ru=useI18n().lang==='ru'
 const [text,change]=useState(''),[msg,say]=useState('')
 return <details className="card">
  <summary className="cursor-pointer font-bold">{ru?'Задать вопрос анонимно':'Ask anonymously'}</summary>
  <p className="hint">{ru?'Получатель не видит твоё имя. Сервис хранит отправителя для блокировки. Один вопрос в час этому человеку.':'Your name is hidden from the recipient. We retain your ID for blocking. One question per hour per person.'}</p>
  <textarea className="inp" maxLength={200} value={text} placeholder={ru?'Твой вопрос':'Your question'} onChange={e=>change(e.target.value)}/>
  <button className="btn-p mt-2" disabled={!text.trim()} onClick={async()=>{
   const {error}=await createClient().rpc('number_club',{op:'ask',dest:id,val:text})
   if(!error)change('')
   say(error?(ru?'Нельзя отправить сейчас':'Cannot send now'):(ru?'Отправлено':'Sent'))
  }}>{ru?'Отправить':'Send'}</button><p role="status">{msg}</p>
 </details>
}
export default function Club({id,n}:{id:string;n:number}){
 const ru=useI18n().lang==='ru',l=(a:string,b:string)=>ru?a:b
 const [sort,rank]=useState('likes')
 const [data,set]=useState<Data>(),[msg,say]=useState(''),[busy,wait]=useState(false)
 const titles:Record<string,string>={message:l('Сообщение','Message'),offer:l('Обмен','Swap'),gift:l('Подарок','Gift'),heart:l('Нравится номер','Liked your number'),follow:l('Подписка','Follow'),question:l('Анонимный вопрос','Anonymous question')}
 async function action(op='read',val=''){
  wait(true)
  try{
   const {data,error}=await createClient().rpc('number_club',{op,val})
   if(error)say(l('Не удалось обновить. Повтори попытку.','Unable to update. Try again.'))
   else set(data)
  }finally{wait(false)}
 }
 useEffect(()=>{const refresh=()=>action();refresh();window.addEventListener('number-refresh',refresh);return()=>window.removeEventListener('number-refresh',refresh)},[])
 return <div className="club10 max-w-3xl mx-auto space-y-5">
  <h1 className="text-3xl">{l('Уведомления и бонусы','Alerts & rewards')}</h1>
  {msg&&<p role="status" className="break-all">{msg}</p>}
  {data&&<>
   <section className="card">
    <div className="flex flex-wrap justify-between gap-2"><h2>{l('События','Activity')}</h2><button className="pill" disabled={busy} onClick={()=>action('seen')}>{l('Отметить просмотренными','Mark viewed')}</button></div>
    {!data.events?.length&&<p className="hint">{l('Здесь будут новые события','No activity yet')}</p>}
    {data.events?.map(e=><div key={e.id} className="row9">
     <div className="flex-1 min-w-0 break-words"><b>{e.fresh?'● ':''}{titles[e.kind]}</b> {e.num!==null&&<Link className="text-acc" href={'/'+e.num}>#{e.num}</Link>}
      <small className="block">{new Date(e.stamp).toLocaleString(ru?'ru':'en')}</small>
      {e.kind!=='message'&&<p>{e.body}</p>}
     </div>
     {e.kind==='question'?<div className="flex gap-2 flex-wrap"><button className="pill" onClick={()=>action('dismiss',String(e.id))}>{l('Скрыть','Hide')}</button><button className="pill" onClick={()=>{if(confirm(l('Заблокировать автора вопроса?','Block sender?')))action('ignore',String(e.id))}}>{l('Заблокировать','Block')}</button></div>:<Link className="pill" href={e.kind==='message'?'/messages':e.kind==='offer'?'/':'/'+e.num}>{l('Открыть','Open')} ↗</Link>}
    </div>)}
   </section>
   <section className="card space-y-3">
    <div className="flex items-center flex-wrap justify-between gap-3"><h2>{l('Баланс','Balance')} · {data.points} ✦</h2>
    <button className="btn-p" disabled={busy||data.claimed} onClick={()=>action('daily')}>{data.claimed?l('Сегодня получено','Claimed today'):l('Забрать 10 ✦','Claim 10 ✦')}</button></div>
    <p className="text-mut">{l('Ежедневный бонус обновляется в 03:00 МСК. Пригласи друга по ссылке. Когда он впервые получит бонус после регистрации, вам обоим начислят по 20 ✦.','Resets at midnight UTC. Invite a friend. You each get 20 ✦ when they first claim after signing up.')}</p>
    <button className="btn-s" onClick={async()=>{const url=location.origin+'/register?invite='+id;try{await navigator.clipboard.writeText(url);say(l('Ссылка скопирована','Link copied'))}catch{say(url)}}}>{l('Скопировать приглашение','Copy invite')}</button> <span>{l('Приглашено','Invited')} · {data.invites}</span>
   </section>
   <section className="card space-y-4">
    <h2>{l('Оформление профиля','Profile design')}</h2><Pass n={n} frame={data.style}/>
    <div className="flex gap-2 flex-wrap">{(ru?['Базовое','Лес','Закат','Золото']:['Default','Forest','Sunset','Gold']).map((name,i)=><button key={i} className="pill" aria-pressed={i===data.style} disabled={busy||i===3&&!data.unlocked&&data.points<30} onClick={()=>{if(i===3&&!data.unlocked){if(confirm(l('Потратить 30 ✦ на оформление?','Spend 30 ✦ on this style?')))action('unlock')}else action('style',String(i))}}>{name}{i===3&&!data.unlocked?' · 30 ✦':''}</button>)}</div>
   </section>
   <section className="card"><h2>{l('Рейтинг','Ranking')}</h2><select className="inp mt-3" value={sort} onChange={e=>rank(e.target.value)}><option value="likes">{l('Лайки','Likes')}</option><option value="activity">{l('Записи за неделю','Posts this week')}</option><option value="rarity">{l('Редкость номера','Number rarity')}</option></select>
   {[...data.leaders].sort((a,b)=>sort==='rarity'?b.rarity-a.rarity:sort==='activity'?b.activity-a.activity:b.likes-a.likes).slice(0,20).map((p,i)=><Link className="row9" key={p.number} href={'/'+p.number}><b>{i+1}</b><span className="flex-1 truncate">{p.name} #{p.number}</span>{sort==='rarity'?'✦ '+p.rarity:sort==='activity'?p.activity:'♥ '+p.likes}</Link>)}</section>
  </>}
 </div>
}