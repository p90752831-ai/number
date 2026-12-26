import {redirect} from 'next/navigation'
import {createClient} from '@/lib/supabase/server'
import Club from '@/components/Club'
export default async function Page(){
 const sb= await createClient()
 const {data:{user}}=await sb.auth.getUser()
 if(!user)redirect('/login')
 const {data}=await sb.from('profiles').select('number').eq('id',user.id).single()
 return <Club id={user.id} n={data?.number}/>
}