'use client'
import {useEffect,useState,type ImgHTMLAttributes} from 'react'
import {createClient} from '@/lib/supabase/client'
export default function PostImage({src,...props}:ImgHTMLAttributes<HTMLImageElement>){
 const [url,set]=useState('')
 useEffect(()=>{
  let live=true,blob=''
  set('')
  const path=typeof src==='string'&&src.split('/posts/')[1]
  if(!path||!/^[-\w]+\/[-\w.]+$/.test(path))return
  createClient().storage.from('posts').download(path).then(({data})=>{
   if(live&&data){blob=URL.createObjectURL(data);set(blob)}
  })
  return ()=>{live=false;if(blob)URL.revokeObjectURL(blob)}
 },[src])
 return url?<img {...props} src={url}/>:null
}
