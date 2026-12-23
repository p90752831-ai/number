'use client'
import {useEffect,useRef,useState} from 'react'
import {createClient} from '@/lib/supabase/client'
import Avatar from './Avatar'
import PhotoPicker from './PhotoPicker'
import {useI18n} from './I18nProvider'
import Link from 'next/link'
type Story={author:string;id:string;name:string|null;number:number;avatar_url:string|null;stamp:string;caption:string;photo:string|null}
export default function Stories({me,owner}:{me:string;owner?:string}){
 const ru=useI18n().lang==='ru',l=(a:string,b:string)=>ru?a:b
 const sb=createClient()
 const [items,set]=useState<Story[]>([]),[seq,list]=useState<Story[]>([]),[index,move]=useState(0),[current,show]=useState<Story>()
 const [photo,pick]=useState(''),[text,edit]=useState(''),[busy,wait]=useState(false),[error,say]=useState(''),[paused,pause]=useState(false)
 const create=useRef<HTMLDialogElement>(null),viewer=useRef<HTMLDialogElement>(null)
 async function reload(){
  const {data,error}=await sb.rpc('number_stories',{owner_id:owner||null})
  if(!error)set(data)
 }
 useEffect(()=>{reload();let t=setInterval(reload,60000);return()=>clearInterval(t)},[owner])
 function close(){viewer.current?.close();list([]);move(0);show(undefined);say('')}
 function next(){if(index+1<seq.length)move(index+1);else close()}
 useEffect(()=>{
  const s=seq[index];if(!s)return
  let live=true;show(undefined);say('');pause(false)
  sb.rpc('number_stories',{owner_id:s.author,story_id:s.id}).then(({data})=>{
    if(live){if(data?.[0])show(data[0]);else say(l('История недоступна','Story unavailable'))}
  })
  return()=>{live=false}
 },[index,seq])
 useEffect(()=>{if(!current||paused)return;const t=setTimeout(next,7000);return()=>clearTimeout(t)},[current,paused])
 async function write(remove?:string){
  if(busy)return
  wait(true);say('')
  try{
   const {error}=await sb.rpc('number_story_write',remove?{remove_id:remove}:{caption_text:text,image_data:photo.split(',')[1]||null})
   if(error){say(l('Не удалось сохранить. Лимит — 15 историй за сутки.','Could not save. Limit is 15 stories per day.'));return}
   if(remove)close();else{create.current?.close();edit('');pick('')}
   await reload()
  }finally{wait(false)}
 }
 const unique=items.filter((s,i)=>items.findIndex(v=>v.author===s.author)===i)
 if(owner&&owner!==me&&!items.length)return null
 return <section className="stories9">
  <div className="strip9">
   {(!owner||me===owner)&&<button onClick={()=>{say('');create.current?.showModal()}}><span className="add9">+</span>{l('История','Add story')}</button>}
   {unique.map(s=><button key={s.author} onClick={()=>{list(unique.slice(unique.indexOf(s)).flatMap(u=>items.filter(x=>x.author===u.author).reverse()));move(0);viewer.current?.showModal()}}>
    <span><Avatar url={s.avatar_url} size={56}/></span>{s.author===me?l('Моя','Mine'):s.name||'#'+s.number}</button>)}
   {!items.length&&<p className="text-sm text-mut">{l('Фото или текст на 24 часа','Share a photo or text for 24 hours')}</p>}
  </div>
  <dialog ref={create} className="editor9">
   <div className="flex justify-between items-center mb-3"><b>{l('Новая история','New story')}</b><button className="pill" onClick={()=>create.current?.close()}>×</button></div>
   <div className="storyPreview">{photo&&<img src={photo} alt=""/>}<p>{text||(!photo&&l('Что нового?','What’s new?'))}</p></div>
   <div className="flex flex-wrap gap-2 my-3"><PhotoPicker label={photo?l('Заменить','Replace'):l('Добавить фото','Add photo')} onPhoto={url=>pick(url)}/>{photo&&<button className="pill" onClick={()=>pick('')}>×</button>}</div>
   <textarea className="inp" value={text} placeholder={l('Добавить текст…','Add text…')} maxLength={180} onChange={e=>edit(e.target.value)}/>
   <p className="hint">{l('Видна 24 часа с учётом приватности профиля','Visible for 24 hours according to profile privacy')}</p>
   {error&&<p role="alert">{error}</p>}
   <button disabled={busy||(!text.trim()&&!photo)} className="btn-p w-full" onClick={()=>write()}>{l('Опубликовать','Publish')}</button>
  </dialog>
  <dialog ref={viewer} className="viewer9" onCancel={close} onClick={e=>{if(e.target===viewer.current)close()}} onKeyDown={e=>{if(e.key==='ArrowRight')next();if(e.key==='ArrowLeft')move(Math.max(0,index-1))}}>
   <div className="storyPreview">{current?.photo&&<img alt="" src={'data:image/jpeg;base64,'+current.photo}/>}<p>{current?.caption||error||(!current?'…':'')}</p></div>
   {current&&<div key={current.id+String(paused)} className={'progress9 '+(paused?'paused':'')}/>}
   <div className="storyTools">
    {current&&<Link href={'/'+current.number}>#{current.number}</Link>}<small>{index+1}/{seq.length}</small>
    <button onClick={()=>pause(!paused)}>{paused?'▶':'Ⅱ'}</button>
    {current?.author===me&&<button onClick={()=>{pause(true);if(confirm(l('Удалить историю?','Delete story?')))write(current.id)}}>{l('Удалить','Delete')}</button>}
    <button aria-label={l('Закрыть','Close')} onClick={close}>✕</button>
   </div>
   <button className="prev9" disabled={!index} onClick={()=>move(index-1)}>‹</button><button className="next9" onClick={next}>›</button>
  </dialog>
 </section>
}