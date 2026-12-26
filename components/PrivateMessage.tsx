'use client'
import {useEffect,useState} from 'react'
import type {channel} from '@/lib/secure-chat'
export type Channel=ReturnType<typeof channel>
export default function PrivateMessage({id,unlocked,body,mine,chat}:{id:number;unlocked:(id:number)=>void;body:string;mine:boolean;chat?:Channel}){
 const [value,set]=useState('')
 useEffect(()=>{
  let live=true
  if(chat&&body.startsWith('N11:'))chat.open(body,mine).then(x=>{if(live){set(x);if(!mine)unlocked(id)}}).catch(()=>live&&set('Не удалось проверить подпись или открыть сообщение'))
  return ()=>{live=false}
 },[chat,body,mine,id,unlocked])
 return body.startsWith('N11:')?(chat&&value||'🔒 Зашифровано'):<><span className="block text-xs opacity-70">Без шифрования</span>{body}</>
}
