'use client'
import PrivateMessage,{type Channel} from './PrivateMessage'
import Link from 'next/link'
import {useCallback,useEffect,useRef,useState} from 'react'
import {useRouter} from 'next/navigation'
import {createClient} from '@/lib/supabase/client'
import {useI18n} from './I18nProvider'
import Avatar from './Avatar'
import type {Person} from '@/lib/types'
type Dialog=Person&{body:string;stamp:string;unread:number}
type Line={id:number;body:string;mine:boolean;stamp:string}
export default function Messenger({peer,me}:{peer:Person|null;me:string}){
 const ru=useI18n().lang==='ru'
 const l=(a:string,b:string)=>ru?a:b
 const router=useRouter()
 const [chats,setChats]=useState<Dialog[]>([])
 const [lines,setLines]=useState<Line[]>([])
 const [seen,mark]=useState(0),[more,older]=useState(false),[busy,wait]=useState(false)
 const [draft,edit]=useState(''),[search,find]=useState(''),[err,say]=useState(''),[loading,load]=useState(true)
 const refresh=useRef(()=>{}), box=useRef<HTMLDivElement>(null),read=useRef(0), bottom=useRef(true)

 const [needle,query]=useState('')
 const [match,index]=useState(0)
 const matches=useRef<HTMLElement[]>([])
 function locate(text:string){
  query(text);index(0)
  matches.current=Array.from(box.current?.querySelectorAll<HTMLElement>('.bubble')||[]).filter(el=>{
    el.classList.remove('match13')
    return text.trim()&&el.innerText.toLowerCase().includes(text.toLowerCase())
  })
  for(const el of matches.current)el.classList.add('match13')
  matches.current[0]?.scrollIntoView({block:'center'})
 }
 const [chat,setChat]=useState<Channel>()
 const unlocked=useCallback((id:number)=>{if(id>read.current){read.current=id;requestAnimationFrame(()=>refresh.current())}const el=box.current;if(el&&bottom.current)el.scrollTop=el.scrollHeight},[])
 const first=useRef(true)
 const [ready,allow]=useState(false)
 const sb=createClient()
 const field=useRef<HTMLTextAreaElement>(null)
 const time=(stamp:string)=>new Date(stamp).toLocaleTimeString(ru?'ru':'en',{hour:'2-digit',minute:'2-digit'})
 useEffect(()=>{
  let live=true,active=false,again=false
  async function poll(){
   if(!live||document.hidden)return
   if(active){again=true;return}
   active=true
   try{
    const chats=sb.rpc('number_chats').then(r=>r)
    if(peer){
     const {data,error}=await sb.rpc('number_thread',{other_id:peer.id,seen:bottom.current&&document.hasFocus()&&read.current?read.current:null})
     if(!live)return
     if(error){allow(false);if(!error.code){say(l('Нет связи. Пробуем снова…','Reconnecting…'));return}setLines([]);say(l('Диалог недоступен','Chat unavailable'));return}
     allow(true);say(old=>old===l('Нет связи. Пробуем снова…','Reconnecting…')||old===l('Диалог недоступен','Chat unavailable')?'':old)
     const rows:Line[]=data.items
     const incoming=rows.filter(x=>!x.mine).pop()
     if(incoming&&!incoming.body.startsWith('N11:'))unlocked(incoming.id)
     if(!rows.length)setLines([])
     mark(data.seen)
     if(first.current){older(rows.length===40);first.current=false}
     setLines(prev=>{if(prev.at(-1)?.id===rows.at(-1)?.id)return prev
       return [...prev.filter(x=>x.id<rows[0]?.id),...rows]})
    }
    const {data,error}=await chats
    if(live){if(error)say(l('Не удалось загрузить диалоги','Chats unavailable'));else setChats(data)}
   }finally{active=false;if(live)load(false);if(again){again=false;void poll()}}
  }
  refresh.current=poll
  void poll()
  window.addEventListener('number-refresh',poll)
  const timer=setInterval(poll,12000)
  document.addEventListener('visibilitychange',poll)
  return ()=>{live=false;window.removeEventListener('number-refresh',poll);clearInterval(timer);document.removeEventListener('visibilitychange',poll)}
 },[peer?.id])
 useEffect(()=>{const el=box.current;if(el&&bottom.current)el.scrollTop=el.scrollHeight},[lines])
 async function send(){
  if(!chat||!peer||!draft.trim()||busy||!ready)return
  wait(true);say('')
  try{
   const {data,error}=await sb.rpc('number_hub',{target:peer.id,action:'message',payload:await chat.seal(draft.trim())})
   if(error||data?.blocked||data?.private||!data)say(l('Не отправлено. Проверь доступ к профилю или попробуй позже.','Not sent. Check access or try later.'))
   else{edit('');bottom.current=true;refresh.current()}
  }catch{say('Не удалось зашифровать или отправить')}finally{wait(false);requestAnimationFrame(()=>field.current?.focus())}
 }
 async function history(){
  if(!peer||!lines.length||busy)return
  wait(true)
  const {data,error}=await sb.rpc('number_thread',{other_id:peer.id,older_than:lines[0].id})
  wait(false)
  if(error){say(l('Не удалось загрузить историю','History unavailable'));return}
  older(data.items.length===40)
  const el=box.current, h=el?.scrollHeight||0
  bottom.current=false
  setLines(prev=>[...data.items,...prev])
  requestAnimationFrame(()=>{if(el)el.scrollTop+=el.scrollHeight-h})
 }
 async function open(){
  const raw=search.trim().replace(/^#/,'')
  if(!/^\d{1,10}$/.test(raw))return
  const {data}=await sb.from('profiles').select('id').eq('number',Number(raw)).eq('kind','person').maybeSingle()
  if(data&&data.id!==me)router.push('/messages?to='+data.id)
  else say(l('Укажи номер другого человека','Enter another person’s number'))
 }
 const visible=chats.filter(x=>(x.name+' #'+x.number).toLowerCase().includes(search.trim().toLowerCase()))
 return <div className={'mail '+(peer?'reading':'')}>
  <aside>
   <h1>{l('Сообщения','Messages')}</h1>
   <form onSubmit={e=>{e.preventDefault();open()}} className="flex items-center gap-2">
    <input aria-label={l("Поиск по диалогам","Search chats")} className="inp min-w-0" value={search} onChange={e=>{find(e.target.value);say('')}} placeholder={l('Имя или #номер','Name or #number')}/>
    <button className="btn-p !px-4" aria-label={l('Начать диалог','Start chat')} disabled={!/^#?\d{1,10}$/.test(search.trim())}>↗</button>
   </form>
   {!loading&&!visible.length&&<p className="hint">{l('Введи номер и нажми ↗, чтобы начать диалог.','Enter a number and press ↗ to start a chat.')}</p>}
   {!peer&&err&&<p role="alert">{err}</p>}
   {visible.map(x=><Link className={'row9 '+(x.id===peer?.id?'current':'')} key={x.id} href={'/messages?to='+x.id}>
    <Avatar url={x.avatar_url} size={44}/><div className="min-w-0 flex-1"><b className="block truncate">{x.name||'#'+x.number}</b><p className="truncate text-mut text-sm">{x.body.startsWith('N11:')?'🔒 Зашифровано':x.body}</p></div>
    <div className="text-right">{chat&&<button className="quote13" title="Ответить цитатой" onClick={e=>{const el=e.currentTarget.parentElement;if(!el)return;const excerpt=Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim().slice(0,100);if(excerpt){edit(prev=>('› '+excerpt+'\n'+prev).slice(0,500));field.current?.focus()}}}>↩</button>}<small>{time(x.stamp)}</small>{x.unread>0&&<strong>{x.unread}</strong>}</div>
   </Link>)}
  </aside>
  {peer?<section>
   <div className="row9"><Link className="text-2xl md:hidden" href="/messages" aria-label={l('Назад','Back')}>←</Link>
    <Link className="flex gap-3 items-center min-w-0" href={'/'+peer.number}><Avatar url={peer.avatar_url}/><b className="truncate">{peer.name} #{peer.number}</b></Link>
   </div>
   {chat&&<details className="key12" onToggle={e=>{if(!e.currentTarget.open)locate("")}}><summary>{l('Поиск и шифрование','Search and encryption')}</summary>
    <div className="my-2 flex items-center gap-2"><input className="inp min-w-0" value={needle} placeholder="Поиск в загруженных" onChange={e=>locate(e.target.value)}/><button className="pill" disabled={!matches.current.length} onClick={()=>{const next=(match+1)%matches.current.length;index(next);matches.current[next]?.scrollIntoView({block:'center'})}}>{matches.current.length?match+1:0}/{matches.current.length} ↓</button></div>{l('Сверьте отпечаток ключа собеседника по другому каналу','Verify this fingerprint independently')}<code>{chat.fingerprint}</code></details>}
   <div className="history" ref={box} onScroll={e=>{const el=e.currentTarget;bottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<60}}>
    {more&&<button className="pill self-center" onClick={history} disabled={busy}>{l('Показать ещё','Load earlier')}</button>}
    {!loading&&!lines.length&&ready&&<p className="hint">{l('Здесь пока нет сообщений.','Say hello!')}</p>}
    {lines.map((x,i)=><div key={x.id}>
     {(!i||new Date(x.stamp).toDateString()!==new Date(lines[i-1].stamp).toDateString())&&<p className="text-center text-xs text-mut my-3">{new Date(x.stamp).toLocaleDateString(ru?'ru':'en')}</p>}
     <div className={'bubble '+(x.mine?'mine':'')}><PrivateMessage id={x.id} unlocked={unlocked} body={x.body} mine={x.mine} chat={chat}/><small>{time(x.stamp)} {x.mine&&<svg className="checks10" viewBox="0 0 16 11" role="img" aria-label={x.id<=seen?l('Прочитано','Read'):l('Отправлено','Sent')}><path d="M1 6l3 3 6-7"/>{x.id<=seen&&<path d="M6.5 7.5L9 9l6-7"/>}</svg>}</small></div>
    </div>)}
   </div>
   {err&&<p className="text-err px-4 py-2 text-sm" role="alert">{err}</p>}
   {!chat&&ready&&<Unlock busy={busy} me={me} peer={peer.id} ru={ru} wait={wait} say={say} done={setChat}/>}
   {chat&&<form className="row9 compose12" onSubmit={e=>{e.preventDefault();send()}}>
    <textarea ref={field} rows={2} className="inp min-w-0 resize-none" placeholder={l('Сообщение…','Message…')} value={draft} maxLength={500} readOnly={busy} disabled={!chat||!ready} onChange={e=>edit(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send()}}}/>
    <button className="btn-p !px-4" disabled={!chat||busy||!ready||!draft.trim()} aria-label={l('Отправить','Send')}>↑</button>
   </form>}
  </section>:<div className="empty9"><span>✉</span><h2>{l('Выбери диалог','Choose a chat')}</h2><p>{l('Или начни новый по номеру профиля','Or start one using a profile number')}</p></div>}
 </div>
}

function Unlock({busy,me,peer,ru,wait,say,done}:{busy:boolean;me:string;peer:string;ru:boolean;wait:(v:boolean)=>void;say:(s:string)=>void;done:(v:Channel)=>void}){
 const [phrase,set]=useState('')
 const l=(a:string,b:string)=>ru?a:b
 return <form className="unlock12" onSubmit={async e=>{
  e.preventDefault()
  if(busy||phrase.length<16)return
  wait(true);say('')
  try{
   const {session}=await import('@/lib/secure-chat')
   done(await session(me,peer,phrase))
  }catch(e){say(e instanceof Error&&/[а-я]/i.test(e.message)?e.message:l('Проверьте фразу переписки и подключение.','Check your passphrase and connection.'))}
  finally{set('');wait(false)}
 }}>
 <div><label htmlFor="unlock-chat">{l('Защищённый чат','Encrypted chat')}</label><Link href="/security">{l('Настроить ключ','Set up key')}</Link></div>
 <p>{l('Введите отдельную фразу переписки от 16 символов.','Enter your chat passphrase of at least 16 characters.')}</p>
 <div><input id="unlock-chat" type="password" autoComplete="off" className="inp" minLength={16} required placeholder={l('Фраза чата','Passphrase')} value={phrase} disabled={busy} onChange={e=>set(e.target.value)}/>
 <button className="btn-p" disabled={busy||phrase.length<16}>{busy?'…':l('Открыть','Unlock')}</button></div>
 </form>
}
