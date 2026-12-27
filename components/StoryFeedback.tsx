'use client'
import Link from 'next/link'
import {useEffect,useState} from 'react'
type Info={total?:number;people?:{name:string;number:number;reaction:string}[];reaction?:string}
import {createClient} from '@/lib/supabase/client'
export default function StoryFeedback({item,author,own,stop}:{item:string;author:string;own:boolean;stop:()=>void}){
 const [info,set]=useState<Info>({}),[open,toggle]=useState(false),[busy,wait]=useState(false)
 useEffect(()=>{
  let live=true
  createClient().rpc('story_feedback',{item}).then(({data})=>{if(live&&data)set(data)})
  return ()=>{live=false}
 },[item])
 return <div className="feedback13">{own?<><button onClick={()=>{stop();toggle(!open)}}>Просмотры · {info.total??'…'}</button>
 {open&&<div>{info.people?.map(x=><Link key={x.number} href={'/'+x.number}>{x.reaction} {x.name} #{x.number}</Link>)}{info.total===0&&'Нет просмотров'}</div>}</>:<>
 {['❤️','🔥','👏'].map(x=><button key={x} aria-pressed={info.reaction===x} disabled={busy} onClick={async()=>{
 wait(true)
 const {data}=await createClient().rpc('story_feedback',{item,emoji:info.reaction===x?'':x})
 if(data)set(data)
 wait(false)
 }}>{x}</button>)}
 <Link href={'/messages?to='+author}>Написать ↗</Link></>}</div>
}
