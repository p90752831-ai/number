'use client'
import {useEffect,useRef,useState} from 'react'
import {createClient} from '@/lib/supabase/client'
import StoryFeedback from './StoryFeedback'
import Avatar from './Avatar'
import PhotoPicker from './PhotoPicker'
import {useI18n} from './I18nProvider'
import Link from 'next/link'
type Story={author:string;id:string;name:string|null;number:number;avatar_url:string|null;stamp:string;caption:string;photo:string|null;video_path?:string;src?:string}
export default function Stories({me,owner}:{me:string;owner?:string}){
 const ru=useI18n().lang==='ru',l=(a:string,b:string)=>ru?a:b
 const sb=createClient()
 const [items,set]=useState<Story[]>([]),[seq,list]=useState<Story[]>([]),[index,move]=useState(0),[current,show]=useState<Story>()
 const [photo,pick]=useState(''),[text,edit]=useState(''),[busy,wait]=useState(false),[error,say]=useState(''),[paused,pause]=useState(false)
 const [invalid,block]=useState(false)
 const [clip,setClip]=useState<File>(),[preview,url]=useState('')
 const video=useRef<HTMLVideoElement>(null)
 useEffect(()=>{
   if(!clip){url('');return}
   const src=URL.createObjectURL(clip);url(src)
   return()=>URL.revokeObjectURL(src)
 },[clip])
 useEffect(()=>{if(!owner)sb.rpc('expired_clips').then(({data})=>{if(data?.length)void sb.storage.from('number-clips').remove(data)})},[])
 function selectClip(file?:File){
  if(!file)return
  if(file.size>26214400||!['video/mp4','video/webm','video/quicktime'].includes(file.type)){
    say(l('Выбери MP4, WebM или MOV до 25 МБ','Select MP4, WebM or MOV up to 25 MB'));return
  }
  say('');block(false);pick('');setClip(file)
 }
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
    if(live){if(data?.[0]?.video_path){
      const row=data[0]
      sb.storage.from('number-clips').createSignedUrl(row.video_path,Math.max(1,Math.min(180,Math.floor((new Date(row.stamp).getTime()+86400000-Date.now())/1000)))).then(({data})=>{
       if(live){if(data?.signedUrl)show({...row,src:data.signedUrl});else say(l('Видео недоступно','Clip unavailable'))}
      })
    }else if(data?.[0])show(data[0]);else say(l('История недоступна','Story unavailable'))}
  })
  return()=>{live=false}
 },[index,seq])
 useEffect(()=>{if(!current||paused||current.src)return;const t=setTimeout(next,7000);return()=>clearTimeout(t)},[current,paused])
 async function write(remove?:string){
  if(busy)return
  wait(true);say('')
  try{
   if(clip&&!remove){
    const bytes=Array.from(new Uint8Array(await clip.slice(0,12).arrayBuffer()))
    if(clip.type==='video/webm'?bytes.slice(0,4).join()!=='26,69,223,163':String.fromCharCode(...bytes.slice(4,8))!=='ftyp')throw Error('video')
     const path=me+'/'+crypto.randomUUID()+'.'+(clip.type==='video/mp4'?'mp4':clip.type==='video/webm'?'webm':'mov')
     const store=sb.storage.from('number-clips')
     const sent=await store.upload(path,clip,{contentType:clip.type})
     if(sent.error)throw sent.error
     const {error}=await sb.rpc('post_clip',{path,caption_text:text})
     if(error){await store.remove([path]);throw error}
     create.current?.close();setClip(undefined);edit('');await reload();return
   }
   const {error}=await sb.rpc('number_story_write',remove?{remove_id:remove}:{caption_text:text,image_data:photo.split(',')[1]||null})
   if(error){say(l('Не удалось сохранить. Лимит — 15 историй за сутки.','Could not save. Limit is 15 stories per day.'));return}
   if(remove){if(current?.video_path)await sb.storage.from("number-clips").remove([current.video_path]);close();}else{create.current?.close();edit('');pick('')}
   await reload()
  }catch{say(l('Не удалось загрузить видео. Проверь формат, размер и лимит историй.','Upload failed. Check format, size and story limit.'))}finally{wait(false)}
 }
 const unique=items.filter((s,i)=>items.findIndex(v=>v.author===s.author)===i)
 if(owner&&owner!==me&&!items.length)return null
 return <section className="stories9">
  {items.some(i=>i.author!==me)&&<small className="text-mut">Автор видит, кто посмотрел историю</small>}<div className="strip9">
   {(!owner||me===owner)&&<button onClick={()=>{say('');create.current?.showModal()}}><span className="add9">+</span>{l('История','Add story')}</button>}
   {unique.map(s=><button key={s.author} onClick={()=>{list(unique.slice(unique.indexOf(s)).flatMap(u=>items.filter(x=>x.author===u.author).reverse()));move(0);viewer.current?.showModal()}}>
    <span><Avatar url={s.avatar_url} size={56}/></span>{s.author===me?l('Моя','Mine'):s.name||'#'+s.number}</button>)}
   {!items.length&&<p className="text-sm text-mut">{l('Фото, видео или текст на 24 часа','Share a photo, video or text for 24 hours')}</p>}
  </div>
  <dialog ref={create} onClose={()=>{block(false);setClip(undefined);pick("");edit("");say("")}} className="editor9 storyEditor10">
   <div className="flex justify-between items-center mb-3"><b>{l('Новая история','New story')}</b><button className="pill" onClick={()=>create.current?.close()}>×</button></div>
   <div className="storyPreview">{preview&&<video controls playsInline src={preview} onError={()=>{block(true);setClip(undefined);say(l('Браузер не поддерживает это видео','Unsupported video'))}}/>}{photo&&<img src={photo} alt=""/>}<p>{text||(!photo&&!clip&&<span style={{fontSize:'10cqw'}}>{l('Что нового?','What’s new?')}</span>)}</p></div>
   <div className="flex flex-wrap gap-2 my-3"><PhotoPicker label={photo?l('Заменить','Replace'):l('Добавить фото','Add photo')} onPhoto={url=>{block(false);setClip(undefined);pick(url);say('')}}/>
   <label className="btn-s relative overflow-hidden">{l('Видео','Video')}<input className="absolute inset-0 w-full opacity-0 cursor-pointer" type="file" accept="video/mp4,video/webm,video/quicktime" onChange={e=>{selectClip(e.target.files?.[0]);e.target.value=''}}/></label>
   {(clip||photo)&&<button className="pill" onClick={()=>{setClip(undefined);pick('');block(false);say('')}} aria-label={l('Убрать файл','Remove file')}>×</button>}</div>
   <textarea className="inp" value={text} placeholder={l('Добавить текст…','Add text…')} maxLength={180} onChange={e=>{if(invalid){block(false);say('')}edit(e.target.value)}}/>
   <p className="hint">{l('24 часа · Видео до 25 МБ · Приватность как в профиле','24h · Video up to 25 MB · Profile privacy applies')}</p>
   {error&&<p role="alert">{error}</p>}
   <button disabled={invalid||busy||(!text.trim()&&!photo&&!clip)} className="btn-p w-full" onClick={()=>write()}>{busy?l("Загрузка…","Uploading…"):l("Опубликовать","Publish")}</button>
  </dialog>
  <dialog ref={viewer} className="viewer9" onCancel={close} onClick={e=>{if(e.target===viewer.current)close()}} onKeyDown={e=>{if(e.key==='ArrowRight')next();if(e.key==='ArrowLeft')move(Math.max(0,index-1))}}>
   <div className="storyPreview">{current?.src&&<video key={current.id} ref={video} autoPlay muted playsInline controls onError={()=>say(l("Не удалось воспроизвести видео","Video playback failed"))} onEnded={next} onPlay={()=>pause(false)} onPause={()=>pause(true)} src={current.src}/>}{current?.photo&&<img alt="" src={'data:image/jpeg;base64,'+current.photo}/>}<p>{error||current?.caption||(!current?'…':'')}</p></div>
   {current&&!current.src&&<div key={current.id+String(paused)} className={'progress9 '+(paused?'paused':'')}/>}
   <div className="storyTools">
    {current&&<Link href={'/'+current.number}>#{current.number}</Link>}<small>{index+1}/{seq.length}</small>
    <button onClick={()=>{if(video.current){if(video.current.paused)void video.current.play();else video.current.pause()}else pause(!paused)}}>{paused?'▶':'Ⅱ'}</button>
    {current?.author===me&&<button onClick={()=>{if(confirm(l('Удалить историю?','Delete story?'))){pause(true);void write(current.id)}}}>{l('Удалить','Delete')}</button>}
    <button aria-label={l('Закрыть','Close')} onClick={close}>✕</button>
   </div>
   {current&&<StoryFeedback key={current.id} item={current.id} author={current.author} own={current.author===me} stop={()=>{pause(true);video.current?.pause()}}/>}
   <button className="prev9" disabled={!index} onClick={()=>move(index-1)}>‹</button><button className="next9" onClick={next}>›</button>
  </dialog>
 </section>
}