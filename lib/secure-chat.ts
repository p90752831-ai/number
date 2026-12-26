import * as pgp from 'openpgp'
import {createClient} from './supabase/client'

export async function unlock(passphrase:string,me:string){
 const sb=createClient()
 const {data,error}=await sb.rpc('number_security')
 if(error||data.uid!==me)throw Error('Проверьте вход в аккаунт')
 let backup=data.backup,pub=data.pub
 if(!pub){
  if(passphrase.length<16||!confirm('Создать ключ? Сохраните отдельную фразу в менеджере паролей. Без неё вернуть ключ нельзя.'))throw Error('Для нового ключа нужно минимум 16 символов')
  const result=await pgp.generateKey({type:'ecc',curve:'curve25519Legacy',userIDs:[{name:me}],passphrase})
  backup=result.privateKey
  pub=result.publicKey
  if((await sb.rpc('number_security',{public_key:pub,encrypted_key:backup})).error)throw Error('Ключ не сохранён')
 }
 const key=await pgp.decryptKey({privateKey:await pgp.readPrivateKey({armoredKey:backup}),passphrase})
 if(key.getFingerprint()!==(await pgp.readKey({armoredKey:pub})).getFingerprint())throw Error('Ключ не совпадает')
 return key
}
export async function session(me:string,peer:string,passphrase:string){
 const key=await unlock(passphrase,me)
 const {data}=await createClient().rpc('number_peer_key',{peer})
 if(!data)throw Error('Собеседнику нужно создать ключ в настройках безопасности')
 const remote=await pgp.readKey({armoredKey:data})
 const pin='number-key:'+me+':'+peer
 const fingerprint=remote.getFingerprint()
 if(localStorage.getItem(pin)&&localStorage.getItem(pin)!==fingerprint)throw Error('Ключ изменился. Отправка остановлена')
 localStorage.setItem(pin,fingerprint)
 return channel(me,peer,key,remote)
}
export function channel(me:string,peer:string,key:pgp.PrivateKey,remote:pgp.Key){
 return {
  fingerprint:remote.getFingerprint(),
  async seal(body:string){
   const message=await pgp.createMessage({text:JSON.stringify({from:me,to:peer,body})})
   return 'N11:'+await pgp.encrypt({message,encryptionKeys:[remote,key.toPublic()],signingKeys:key})
  },
  async open(text:string,mine:boolean){
   const message=await pgp.readMessage({armoredMessage:text.slice(4)})
   const {data}=await pgp.decrypt({message,decryptionKeys:key,verificationKeys:mine?key.toPublic():remote,expectSigned:true,config:{maxDecompressedMessageSize:32768}})
   const x=JSON.parse(data)
   if(x.from!==(mine?me:peer)||x.to!==(mine?peer:me)||typeof x.body!=='string'||x.body.length>500)throw Error()
   return x.body as string
  }
 }
}
