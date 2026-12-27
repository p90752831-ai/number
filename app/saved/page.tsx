import {redirect} from 'next/navigation'
import Link from 'next/link'
import {createClient} from '@/lib/supabase/server'
import PostList from '@/components/PostList'
import type {Post} from '@/lib/types'
export default async function Saved({searchParams}:{searchParams:Promise<{page?:string}>}){
 const page=Math.min(10000,Math.max(0,parseInt((await searchParams).page||'0')||0))
 const sb=await createClient()
 const {data:{user}}=await sb.auth.getUser()
 if(!user)redirect('/login')
 const {data,error}=await sb.from('post_marks').select('post_id,posts(*,profiles(number,name,avatar_url))').eq('uid',user.id).eq('kind','save').order('created_at',{ascending:false}).range(page*9,page*9+9)
 const rows=(data??[]).slice(0,9).map(r=>r.posts).filter(Boolean) as unknown as Post[]
 return <div className="mx-auto max-w-2xl"><Link href="/feed">← Лента</Link><h1 className="my-4 text-3xl font-bold">Сохранённое</h1>
 <PostList key={page} initial={rows} userIds={[]} me={user.id} empty={error?'Не удалось загрузить записи':'Здесь появятся сохранённые записи.'}/>
 {page>0&&<Link className="pill" href={'/saved?page='+(page-1)}>Назад</Link>}
 {(data?.length||0)>9&&<Link className="pill" href={'/saved?page='+(page+1)}>Дальше</Link>}</div>
}
