import Link from 'next/link'
import Stories from '@/components/Stories'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getT } from '@/lib/i18n-server'
import Composer from '@/components/Composer'
import PostList from '@/components/PostList'
import { PAGE } from '@/lib/const'
import type { Post } from '@/lib/types'

export const dynamic = 'force-dynamic'

export default async function Feed() {
  const { t,lang } = await getT()
  const sb = await createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect('/login')
  const { data: fs } = await sb.from('follows').select('following').eq('follower', user.id).eq('status', 'accepted')
  const ids = [user.id, ...(fs ?? []).map((f: { following: string }) => f.following)]
  const { data: ps } = await sb.from('posts').select('*, profiles(number,name,avatar_url)').in('user_id', ids)
    .order('created_at', { ascending: false }).range(0, PAGE - 1)
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <h1 className="text-4xl font-bold tracking-tight">{t('nav.feed')}</h1>
      <div className="flex flex-wrap gap-2"><Link className="pill" href="/saved">{lang==='ru'?'Сохранённое':'Saved'} ↗</Link><Link className="pill" href="/market">{t('nav.market')} ↗</Link></div>
      <Stories me={user.id}/>
      <Composer me={user.id} />
      <PostList initial={(ps ?? []) as Post[]} userIds={ids} me={user.id} empty={t('feed.empty')} />
    </div>
  )
}
