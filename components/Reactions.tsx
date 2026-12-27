'use client'
import {useState} from 'react'
import {createClient} from '@/lib/supabase/client'
import {useI18n} from './I18nProvider'
import type {Post} from '@/lib/types'
export default function Reactions({post,me,initial}:{post:Post;me:string;initial:{likes:number;liked:boolean;saved:boolean}}){
 const [state,set]=useState(initial),[busy,wait]=useState(false),[note,say]=useState('')
 const ru=useI18n().lang==='ru'
 async function toggle(kind:'like'|'save'){
  if(busy)return
  const on=kind==='like'?state.liked:state.saved
  wait(true);say('')
  const table=createClient().from('post_marks')
  const {error}=await (on?table.delete().match({post_id:post.id,uid:me,kind}):table.insert({post_id:post.id,kind}))
  if(error)say(ru?'Не удалось сохранить':'Unable to save')
  else set(kind==='like'?{...state,liked:!on,likes:state.likes+(on?-1:1)}:{...state,saved:!on})
  wait(false)
 }
 return <div className="social13">
 <button aria-pressed={state.liked} disabled={busy} onClick={()=>toggle('like')}>{state.liked?'♥':'♡'} {state.likes}</button>
 <button aria-pressed={state.saved} disabled={busy} onClick={()=>toggle('save')}>{state.saved?(ru?'✓ Сохранено':'✓ Saved'):(ru?'Сохранить':'Save')}</button>
 <button onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+'/post/'+post.id);say(ru?'Ссылка скопирована':'Link copied')}catch{say(ru?'Не удалось скопировать':'Copy failed')}}}>{ru?'Поделиться':'Share'}</button>
 {note&&<small role="status">{note}</small>}
 </div>
}
