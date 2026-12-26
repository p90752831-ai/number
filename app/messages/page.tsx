import {redirect} from 'next/navigation'
import {createClient} from '@/lib/supabase/server'
import Messenger from '@/components/Messenger'
export default async function Messages({searchParams:input}:{searchParams:Promise<{to?:string}>}){
 const searchParams=await input
 const sb= await createClient()
 const {data:{user}}=await sb.auth.getUser()
 if(!user)redirect('/login')
 const to=searchParams.to
 const {data}=to&&to!==user.id&&/^[a-f0-9-]{36}$/i.test(to)?await sb.from('profiles').select('id,number,name,avatar_url').eq('id',to).eq('kind','person').maybeSingle():{data:null}
 return <Messenger key={data?.id||'list'} me={user.id} peer={data}/>
}