'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { KINDS } from '@/lib/links'
import type { Link, LinkKind, Profile } from '@/lib/types'
import PhotoPicker from './PhotoPicker'
import Avatar from './Avatar'
import LogoutButton from './LogoutButton'
import ThemeToggle from './ThemeToggle'
import LangToggle from './LangToggle'
import { useI18n } from './I18nProvider'


export default function EditForm({ profile, initialLinks }: { profile: Profile; initialLinks: Link[] }) {
  const { t,lang } = useI18n()
  const sb = createClient()
  const router = useRouter()
  const [name, setName] = useState(profile.name ?? '')
  const [bio, setBio] = useState(profile.bio ?? '')
  const [isPrivate, setIsPrivate] = useState(profile.is_private)
  const [avatar, setAvatar] = useState<string | null>(profile.avatar_url)
  const [links, setLinks] = useState<Link[]>(initialLinks)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const upd = (i: number, patch: Partial<Link>) => setLinks(links.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  async function upload(url:string){
    const file=await (await fetch(url)).blob()
    const path=profile.id+'/avatar-'+crypto.randomUUID()+'.jpg'
    const {error}=await sb.storage.from('avatars').upload(path,file,{contentType:'image/jpeg'})
    if(error)throw error
    const avatar_url=sb.storage.from('avatars').getPublicUrl(path).data.publicUrl
    const saved=await sb.from('profiles').update({avatar_url}).eq('id',profile.id).select('id').single()
    if(saved.error){await sb.storage.from('avatars').remove([path]);throw saved.error}
    setAvatar(avatar_url);router.refresh()
  }
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMsg(null); setBusy(true)
    const clean = links.filter(l => l.url.trim()).slice(0, 10).map((l, i) => ({
      user_id: profile.id, kind: l.kind, label: l.kind === 'other' ? (l.label ?? '').trim().slice(0, 30) || null : null,
      url: l.url.trim().slice(0, 200), visibility: l.visibility, position: i,
    }))
    const r1 = await sb.from('profiles').update({ name: name.trim() || null, bio: bio.trim() || null, avatar_url: avatar, is_private: isPrivate }).eq('id', profile.id)
    let err = r1.error?.message
    if (!err) err = (await sb.from('profile_links').delete().eq('user_id', profile.id)).error?.message
    if (!err && clean.length) err = (await sb.from('profile_links').insert(clean)).error?.message
    setBusy(false)
    if (err) return setMsg({ ok: false, t: t('edit.err', { m: err }) })
    setMsg({ ok: true, t: t('common.saved') }); router.refresh()
  }
  return (
    <form onSubmit={save} className="edit12 mx-auto flex max-w-xl flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight">{t('edit.title')} <span className="num text-acc">#{profile.number}</span></h1>
      <a href="/security" className="securityLink12"><span>{lang==='ru'?'Безопасность и конфиденциальность':'Security and privacy'}</span><span aria-hidden="true">→</span></a>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar url={avatar} size={80} />
        <PhotoPicker avatar label={t('edit.upload')} onPhoto={upload}/>
      </div>
      <label className="flex flex-col gap-1 text-sm text-mut">{t('edit.name')}
        <input className="inp" value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder={t('edit.name_ph')} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-mut">{t('edit.bio')}
        <textarea className="inp" rows={3} maxLength={240} value={bio} onChange={e => setBio(e.target.value)} placeholder={t('edit.bio_ph')} />
      </label>
      <label className="flex items-start gap-3 rounded-2xl bg-card p-4">
        <input type="checkbox" className="mt-1 h-5 w-5 accent-[rgb(var(--acc))]" checked={isPrivate} onChange={e => setIsPrivate(e.target.checked)} />
        <span><b>{t('edit.private')}</b><br /><span className="text-sm text-mut">{t('edit.private_note')}</span></span>
      </label>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-mut">{t('edit.links_note')}</p>
        {links.map((l, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-2xl bg-card p-3">
            <div className="flex gap-2">
              <select className="inp !w-auto" aria-label={t('edit.link_type')} value={l.kind} onChange={e => upd(i, { kind: e.target.value as LinkKind })}>
                {KINDS.map(k => <option key={k.v} value={k.v}>{t(k.k)}</option>)}
              </select>
              {l.kind === 'other' && <input className="inp" placeholder={t('edit.link_label')} maxLength={30} value={l.label ?? ''} onChange={e => upd(i, { label: e.target.value })} />}
            </div>
            <input className="inp" placeholder={l.kind === 'website' || l.kind === 'other' ? 'example.com' : t('edit.link_ph')} maxLength={200} value={l.url} onChange={e => upd(i, { url: e.target.value })} />
            <div className="flex items-center justify-between gap-2">
              <select className="inp !w-auto !py-2 text-sm" aria-label={t('edit.visibility')} value={l.visibility} onChange={e => upd(i, { visibility: e.target.value as Link['visibility'] })}>
                <option value="public">{t('edit.vis_public')}</option>
                <option value="followers">{t('edit.vis_followers')}</option>
              </select>
              <button type="button" className="text-sm text-mut hover:text-fg" onClick={() => setLinks(links.filter((_, j) => j !== i))}>{t('common.delete')}</button>
            </div>
          </div>
        ))}
        {links.length < 10 && <button type="button" className="btn-s !py-2 text-sm" onClick={() => setLinks([...links, { kind: 'telegram', label: null, url: '', visibility: 'public' }])}>{t('edit.add_link')}</button>}
      </div>
      <div className="flex items-center justify-between gap-3"><span className="text-sm text-mut">{t('theme.label')}</span><ThemeToggle variant="segment" /></div>
      <div className="flex items-center justify-between gap-3"><span className="text-sm text-mut">{t('lang.label')}</span><LangToggle variant="segment" /></div>
      {msg && <p role="status" className={msg.ok ? 'text-acc' : 'text-err'}>{msg.t}</p>}
      <button className="btn-p" disabled={busy}>{busy ? t('common.saving') : t('common.save')}</button>
      <LogoutButton className="btn-s md:hidden" label={false} />
    </form>
  )
}
