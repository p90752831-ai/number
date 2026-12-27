'use client'
import {useEffect,useRef,useState,type ImgHTMLAttributes} from 'react'
import {createClient} from '@/lib/supabase/client'
import {useI18n} from './I18nProvider'
export default function PostImage({src,...props}:ImgHTMLAttributes<HTMLImageElement>){
 const {lang}=useI18n()
 const [url,set]=useState<string|null>('')
 const anchor=useRef<HTMLSpanElement>(null)
 const [visible,show]=useState(props.loading!=='lazy')
 useEffect(()=>{
  if(visible||!anchor.current)return
  if(!('IntersectionObserver' in window)){show(true);return}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){show(true);observer.disconnect()}},{rootMargin:'500px'})
  observer.observe(anchor.current)
  return ()=>observer.disconnect()
 },[visible])
 const [attempt,retry]=useState(0)
 useEffect(()=>{
  if(!visible)return
  let live=true,blob=''
  set('')
  const path=typeof src==='string'&&src.split('/posts/')[1]?.split(/[?#]/)[0]
  if(!path||!/^[-\w]+\/[-\w.]+$/.test(path)){set(null);return}
  createClient().storage.from('posts').download(path).then(({data})=>{
   if(!live)return
   if(!data){set(null);return}
   blob=URL.createObjectURL(data);set(blob)
  }).catch(()=>{if(live)set(null)})
  return ()=>{live=false;if(blob)URL.revokeObjectURL(blob)}
 },[src,attempt,visible])
 if(url===null){
  const label=lang==='ru'?'Фото недоступно':'Photo unavailable'
  if(props.onError)return <span className="text-xs text-mut">{label}</span>
  return <button type="button" className="btn-s mt-3 bg-card text-sm text-fg" onClick={e=>{e.stopPropagation();retry(n=>n+1)}}>{label} · {lang==='ru'?'Повторить':'Retry'}</button>
 }
 return url?<img {...props} src={url} onError={e=>{set(null);props.onError?.(e)}}/>:<span ref={anchor} className="block p-3 text-xs text-mut" role="status">{lang==='ru'?'Загрузка…':'Loading…'}</span>
}
