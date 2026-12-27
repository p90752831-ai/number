import {notFound} from 'next/navigation'
import {createClient} from '@/lib/supabase/server'
import PostList from '@/components/PostList'
import type {Post} from '@/lib/types'
export default async function Single({params}:{params:Promise<{id:string}>}){
 const {id}=await params
 if(!/^[a-f0-9-]{36}$/i.test(id))notFound()
 const sb=await createClient()
 const [{data:{user}},{data}]=await Promise.all([sb.auth.getUser(),sb.from('posts').select('*,profiles(number,name,avatar_url)').eq('id',id).maybeSingle()])
 if(!data)notFound()
 return <div className="mx-auto max-w-2xl"><PostList initial={[data as Post]} userIds={[]} me={user?.id??null} empty="Запись недоступна"/></div>
}
