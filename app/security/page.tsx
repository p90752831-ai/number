'use client'
import {useEffect,useState} from 'react'
import {createClient} from '@/lib/supabase/client'
type Device={current:boolean;agent:string;started:string}
const labels={dm:'Кто может писать',stories:'Кто видит истории',swaps:'Кто предлагает обмен'}
type Pref=keyof typeof labels
export default function Security(){
 const [prefs,setPrefs]=useState({dm:'all',stories:'all',swaps:'all'})
 const [devices,list]=useState<Device[]>([]),[uid,user]=useState('')
 const [factor,setFactor]=useState(''),[qr,setQr]=useState(''),[code,setCode]=useState('')
 const [msg,say]=useState(''),[busy,wait]=useState(false),[challenge,ask]=useState(false)
 const [pass,setPass]=useState(''),[finger,setFinger]=useState(''),[hasKey,exists]=useState(false)
 const sb=createClient()
 async function run(fn:()=>Promise<void>){
  wait(true);say('')
  try{await fn()}catch{say('Не удалось выполнить действие. Проверьте код, парольную фразу и подключение.')}finally{wait(false)}
 }
 async function load(){
  const {data:{user:u}}=await sb.auth.getUser()
  if(!u){location.replace('/login');return}
  const {data:f}=await sb.auth.mfa.listFactors()
  const {data:a}=await sb.auth.mfa.getAuthenticatorAssuranceLevel()
  if(!a||!f)throw Error()
  setFactor(f.totp[0]?.id||'')
  if(a.nextLevel==='aal2'&&a.currentLevel!=='aal2'){ask(true);return}
  const {data,error}=await sb.rpc('number_security')
  if(error)throw error
  setPrefs({dm:data.dm,stories:data.stories,swaps:data.swaps})
  exists(!!data.pub);user(u.id)
  const {data:d,error:e}=await sb.rpc('number_devices')
  if(e)throw e
  list(d)
 }
 useEffect(()=>{void run(load)},[])
 const btn='btn-s mt-3'
 return <div className="safety12 mx-auto max-w-xl space-y-5"><a className="text-sm text-acc" href="/profile/edit">← Настройки профиля</a>
 <h1 className="text-2xl font-bold">Безопасность и конфиденциальность</h1>
 {msg&&<p role="status" className="sticky top-4 z-10 rounded-xl bg-slate-800 p-3 text-white">{msg}</p>}
 <section className="card rounded-3xl p-5 space-y-3">
 <h2 className="text-lg font-semibold">Двухфакторная защита</h2>
 {qr&&<><p>Отсканируйте QR-код в приложении для одноразовых кодов. Сохраните резервную копию в приложении до подтверждения.</p><img className="bg-white p-2 w-48" src={qr} alt="QR для подключения"/></>}
 {challenge||qr?<form onSubmit={e=>{e.preventDefault();void run(async()=>{
  const {error}=await sb.auth.mfa.challengeAndVerify({factorId:factor,code})
  if(error)throw error
  location.replace(challenge?'/':'/security')
 })}}>
 <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" className="inp w-full" placeholder="Код из приложения" value={code} onChange={e=>setCode(e.target.value)}/>
 <button className={btn} disabled={busy}>Подтвердить</button></form>:factor?<p>Подключена · одноразовый код</p>:<button className={btn} disabled={busy||!uid} onClick={()=>run(async()=>{
 const {data,error}=await sb.auth.mfa.enroll({factorType:'totp',friendlyName:'Number '+Date.now()})
 if(error)throw error
 setQr(data.totp.qr_code);setFactor(data.id)
 })}>Подключить приложение</button>}
 </section>
 {uid&&<>
 <section className="card rounded-3xl p-5 space-y-4">
 <h2 className="text-lg font-semibold">Приватность</h2>
 {(Object.keys(labels) as Pref[]).map(k=><label key={k} className="flex flex-wrap justify-between gap-2 items-center">{labels[k]}
 <select className="inp !w-auto" value={prefs[k]} onChange={e=>setPrefs({...prefs,[k]:e.target.value})}><option value="all">Все с доступом</option><option value="followers">Подписчики</option><option value="none">Никто</option></select></label>)}
 <button className="btn-p" disabled={busy} onClick={()=>run(async()=>{if((await sb.rpc('number_security',{prefs})).error)throw Error();say('Настройки сохранены')})}>Сохранить</button>
 </section>
 <section className="card rounded-3xl p-5 space-y-3">
 <h2 className="text-lg font-semibold">Ключ переписки</h2>
 <p className="text-sm text-mut">Копия ключа хранится зашифрованной. На новом устройстве введите ту же отдельную фразу. Без неё доступ к переписке восстановить нельзя. Сохраните её в менеджере паролей.</p>
 <input type="password" autoComplete="off" className="inp w-full" aria-label="Парольная фраза переписки" placeholder="Фраза от 16 символов" value={pass} onChange={e=>setPass(e.target.value)}/>
 <button className={btn} disabled={busy||pass.length<16} onClick={()=>run(async()=>{
 const key=await (await import('@/lib/secure-chat')).unlock(pass,uid)
 setPass('');exists(true);setFinger(key.getFingerprint())
 })}>{hasKey?'Проверить ключ':'Создать ключ'}</button>
 {finger&&<p className="break-all">Ваш отпечаток · {finger}</p>}
 </section>
 <section className="card rounded-3xl p-5 space-y-3">
 <h2 className="text-lg font-semibold">Сеансы</h2>
 {devices.map((d,i)=><div key={i} className="session12 text-sm break-words"><b>{d.current?'Это устройство':'Другой сеанс'} · {new Date(d.started).toLocaleString('ru')}</b><p className="text-mut">{d.agent||'Неизвестный браузер'}</p></div>)}
 <button className={btn} disabled={busy||!devices.some(d=>!d.current)} onClick={()=>run(async()=>{if((await sb.auth.signOut({scope:'others'})).error)throw Error();await load();say('Другие сеансы завершены. Выданные токены действуют до истечения срока.')})}>Завершить другие сеансы</button>
 </section></>}
 </div>
}
