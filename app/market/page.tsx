import {redirect} from 'next/navigation'
import {createClient} from '@/lib/supabase/server'
import Market from '@/components/Market'
export default async function MarketPage(){
 const sb=await createClient()
 const {data:{user}}=await sb.auth.getUser()
 if(!user)redirect('/login')
 const {data}=await sb.rpc('number_market')
 return <Market initial={data}/>
}
