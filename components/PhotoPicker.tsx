'use client'
import {useEffect,useRef,useState} from 'react'
import {useI18n} from './I18nProvider'
export default function PhotoPicker({avatar=false,label,onPhoto}:{avatar?:boolean;label:string;onPhoto:(url:string)=>Promise<void>|void}){
 const ru=useI18n().lang==='ru'
 const [source,set]=useState<HTMLImageElement>(),[error,say]=useState(''),[zoom,Z]=useState(1),[x,X]=useState(0),[y,Y]=useState(0),[busy,wait]=useState(false)
 const ref=useRef<HTMLCanvasElement>(null),modal=useRef<HTMLDialogElement>(null)
 const w=avatar?640:864,h=avatar?640:1536
 async function pick(file?:File){
  if(!file)return
  say('')
  if(file.size>25000000||!/^image\/(jpeg|png|webp|avif)$/i.test(file.type)){say(ru?'Выбери JPG, PNG, AVIF или WebP до 25 МБ':'Select JPG, PNG, AVIF or WebP under 25 MB');return}
  const img=new Image(),url=URL.createObjectURL(file)
  try{img.src=url;await img.decode();Z(1);X(0);Y(0);set(img);modal.current?.showModal()}catch{say(ru?'Не удалось открыть фото':'Cannot open photo')}finally{URL.revokeObjectURL(url)}
 }
 useEffect(()=>{
  if(!source)return
  const ctx=ref.current?.getContext('2d')
  if(!ctx)return
  const a=source.naturalWidth,b=source.naturalHeight
  const fit=(avatar?Math.max:Math.min)(w/a,h/b)*zoom
  ctx.fillStyle='#242438';ctx.fillRect(0,0,w,h)
  ctx.drawImage(source,(w-a*fit)*(1+x)/2,(h-b*fit)*(1+y)/2,a*fit,b*fit)
 },[source,zoom,x,y])
 async function apply(){
  if(!ref.current)return
  wait(true);say('')
  try{
   let quality=.89,url=ref.current.toDataURL('image/jpeg',quality)
   while(url.length>545000&&quality>.18){quality-=.1;url=ref.current.toDataURL('image/jpeg',quality)}
   if(url.length>545000)throw Error()
   await onPhoto(url);modal.current?.close();set(undefined)
  }catch{say(ru?'Не удалось сохранить. Попробуй другое фото.':'Could not save. Try another image.')}finally{wait(false)}
 }
 return <div onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();pick(e.dataTransfer.files[0])}}>
  <label className="btn-s cursor-pointer relative overflow-hidden">{label}<input className="absolute inset-0 w-full opacity-0 cursor-pointer" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>{pick(e.target.files?.[0]);e.target.value=''}}/></label>
  {error&&!source&&<p role="alert">{error}</p>}
  <dialog ref={modal} className="editor9" onClose={()=>set(undefined)}>
   <div className="flex items-center justify-between mb-3"><b>{ru?'Настрой фото':'Adjust photo'}</b><button type="button" className="pill" onClick={()=>modal.current?.close()}>×</button></div>
   <canvas ref={ref} width={w} height={h} className={avatar?'round9':''}/>
   {[[ru?'Масштаб':'Zoom',zoom,Z],[ru?'По горизонтали':'Horizontal',x,X],[ru?'По вертикали':'Vertical',y,Y]].map(([title,val,change],i)=><label key={i} className="slider9">{String(title)}<input type="range" min={i?-1:1} max={i?1:5} step=".01" value={Number(val)} onChange={e=>(change as (n:number)=>void)(Number(e.target.value))}/></label>)}
   {error&&<p role="alert">{error}</p>}
   <button type="button" className="btn-p w-full mt-2" onClick={apply} disabled={busy}>{busy?'…':avatar?(ru?'Сохранить фото':'Save photo'):(ru?'Использовать фото':'Use photo')}</button>
  </dialog>
 </div>
}