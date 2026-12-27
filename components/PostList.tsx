'use client'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { PAGE } from '@/lib/const'
import type { Post } from '@/lib/types'
import Reactions from './Reactions'
import PostCard from './PostCard'
import { useI18n } from './I18nProvider'

export default function PostList({ initial, userIds, me, empty, canManage = false }: { initial: Post[]; userIds: string[]; me: string | null; empty: string; canManage?: boolean }) {
  const { t } = useI18n()
  const sb = createClient()
  const [metrics,stats]=useState<Record<string,{likes:number;liked:boolean;saved:boolean}>>({})
  const [posts, setPosts] = useState<Post[]>(initial)
  const [done, setDone] = useState(initial.length < PAGE)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { setPosts(initial); setDone(initial.length < PAGE) }, [initial])

  useEffect(()=>{
    if(!me||!posts.length)return
    let live=true
    const ids=posts.map(p=>p.id)
    for(let i=0;i<ids.length;i+=100){
      sb.rpc('post_metrics',{batch:ids.slice(i,i+100)}).then(({data,error})=>{
        if(!live||error)return
        const batch=Object.fromEntries(ids.slice(i,i+100).map(id=>[id,{likes:0,liked:false,saved:false}]))
        for(const row of data||[])batch[row.post_id]=row
        stats(prev=>({...batch,...prev}))
      })
    }
    return ()=>{live=false}
  },[posts,me])
  async function more() {
    setBusy(true); setErr('')
    const { data, error } = await sb.from('posts').select('*, profiles(number,name,avatar_url)').in('user_id', userIds)
      .order('created_at', { ascending: false }).range(posts.length, posts.length + PAGE - 1)
    setBusy(false)
    if (error) return setErr(t('posts.err_load'))
    const next = (data ?? []) as Post[]
    setPosts([...posts, ...next])
    if (next.length < PAGE) setDone(true)
  }
  if (posts.length === 0) return <p className="py-12 text-center text-mut">{empty}</p>
  return (
    <div>
      {posts.map(p => (
        <PostCard key={p.id} post={p} me={me} canManage={canManage}
          children={me&&metrics[p.id]?<Reactions me={me} post={p} initial={metrics[p.id]}/>:null} onDelete={id => setPosts(posts.filter(x => x.id !== id))}
          onSaved={(id, body) => setPosts(posts.map(x => (x.id === id ? { ...x, body, updated_at: new Date().toISOString() } : x)))} />
      ))}
      {err && <p role="alert" className="py-2 text-center text-sm text-err">{err}</p>}
      {!done && <div className="pt-4 text-center"><button className="btn-s" disabled={busy} onClick={more}>{busy ? t('common.loading') : t('common.more')}</button></div>}
    </div>
  )
}
