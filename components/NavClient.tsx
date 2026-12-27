'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import {createClient} from '@/lib/supabase/client'
import Icon from './Icon'
import LogoutButton from './LogoutButton'
import ThemeToggle from './ThemeToggle'
import LangToggle from './LangToggle'
import { useI18n } from './I18nProvider'

export default function NavClient({ number }: { number: number | null }) {
  const { t,lang } = useI18n()
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const me = number !== null ? `/${number}` : '/dashboard'
  const [unread,count]=useState(0)
  const [login,alertLogin]=useState(false)
  useEffect(()=>{
    const sb=createClient()
    let live=true
    async function check(){
      if(document.hidden)return
      const {data}=await sb.rpc('number_devices')
      if(!live||!Array.isArray(data))return
      const own=data.find(x=>x.current)
      if(!own)return
      const last=data.find(x=>!x.current&&x.started>own.started)
      alertLogin(!!last&&localStorage.getItem('number-seen-login:'+own.started)!==last.started)
      if(last&&location.pathname==='/security'){localStorage.setItem('number-seen-login:'+own.started,last.started);alertLogin(false)}
    }
    void check();const timer=setInterval(check,60000)
    window.addEventListener('focus',check)
    return ()=>{live=false;clearInterval(timer);window.removeEventListener('focus',check)}
  },[path])
  const [toast,popup]=useState('')
  useEffect(()=>{
    const sb=createClient()
    let live=true,last=-1,sequence=0,channel:ReturnType<typeof sb.channel>|undefined,hide:ReturnType<typeof setTimeout>
    const update=async()=>{
      const key=++sequence
      const {data}=await sb.rpc('number_unread')
      if(!live||key!==sequence||!data)return
      const total=Number(data.total)
      if(last>=0&&total>last){
        const chat=data.peer?{id:data.peer}:null
        if(chat&&!(location.pathname==='/messages'&&new URLSearchParams(location.search).get('to')===chat.id)){
          popup(chat.id);clearTimeout(hide);hide=setTimeout(()=>popup(''),5200)
        }
      }
      last=total;count(total)
    }
    const refresh=()=>{if(document.hidden)return;update();window.dispatchEvent(new Event('number-refresh'))}
    update()
    sb.auth.getUser().then(({data:{user}})=>{
      if(!live||!user)return
      channel=sb.channel('number-inbox-'+user.id).on('postgres_changes',{event:'*',schema:'public',table:'number_signal',filter:'uid=eq.'+user.id},refresh).subscribe(status=>{if(status==='SUBSCRIBED')refresh()})
    })
    const timer=setInterval(()=>{if(!document.hidden)update()},20000)
    document.addEventListener('visibilitychange',refresh);window.addEventListener('focus',refresh)
    return()=>{live=false;clearTimeout(hide);clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh);if(channel)sb.removeChannel(channel)}
  },[])
  const badge=(href:string)=>href==='/messages'&&unread>0?<span className="badge9">{unread>99?'99+':unread}</span>:null
  const main = [
    { href: '/feed', k: 'nav.feed', icon: 'feed' },
    { href: '/messages', k: 'nav.messages', icon: 'chat' },
    { href: '/communities', k: 'nav.groups', icon: 'group' },
    { href: me, k: 'nav.profile', icon: 'user' },
  ]
  const extra = [
    {href:'/market',k:'nav.market',icon:'store'},
    { href: '/search', k: 'nav.search', icon: 'search' },
    { href: '/dashboard', k: 'nav.mynumber', icon: 'hash' },
    { href: '/club', k: 'nav.club', icon: 'hash' },
    {href:'/communities/new',k:'nav.create_community',icon:'plus'},
    { href: '/profile/edit', k: 'nav.settings', icon: 'settings' },
  ]
  useEffect(() => { setOpen(false) }, [path])
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [open])
  const activePath=path==='/security'?'/profile/edit':path
  const cur = (h: string) => (activePath === h ? 'page' : undefined)
  const cls = (h: string) => `navlink ${activePath === h ? 'is-active' : ''}`

  return (
    <>
      {login&&!toast&&<Link className="toast10" href="/security">Новый вход · Проверить сеансы →</Link>}
      {toast&&<Link className="toast10" role="status" onClick={()=>popup('')} href={'/messages?to='+toast}><Icon n="chat"/>{lang==='ru'?'Новое сообщение':'New message'} ↗</Link>}
      <aside className="side fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-bg md:flex" aria-label={t('nav.aria')}>
        <Link href="/" aria-label={t('nav.home_aria')} className="relative flex h-20 items-center px-[26px]">
          <span className="num logo-short text-2xl text-acc">#</span>
          <span className="num logo-full absolute left-[26px] whitespace-nowrap text-xl">Number<span className="text-acc">#</span></span>
        </Link>
        <nav className="flex flex-col gap-1">
          {[...main, ...extra].map(i => (
            <Link key={i.href} href={i.href} title={t(i.k)} aria-current={cur(i.href)} className={cls(i.href)}>
              <span className="relative"><Icon n={i.icon} />{badge(i.href)}</span><span className="lbl">{t(i.k)}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1 pb-5">
          <LangToggle variant="nav" />
          <ThemeToggle variant="nav" />
          <LogoutButton className="navlink" icon={<Icon n="logout" />} />
        </div>
      </aside>

      <header className="fixed inset-x-0 top-0 z-20 flex h-14 items-center border-b border-line bg-bg/90 px-5 backdrop-blur md:hidden" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <Link href="/" className="num text-xl" aria-label={t('nav.home_aria')}>Number<span className="text-acc">#</span></Link>
        <Link aria-label={t('nav.search')} href="/search"><Icon n="search"/></Link>
      </header>
      {open && <button aria-label={t('nav.close')} className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setOpen(false)} />}
      <div className="bottom9 fixed inset-x-0 bottom-0 z-40 md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {open && (
          <div id="more-sheet" role="dialog" aria-label={t('nav.menu')} className="mx-3 mb-2 flex flex-col gap-1 rounded-3xl border border-line bg-card p-3 shadow-xl">
            {extra.map(i => (
              <Link key={i.href} href={i.href} aria-current={cur(i.href)} className={`${cls(i.href)} !m-0 !w-full`}><span className="relative"><Icon n={i.icon} />{badge(i.href)}</span>{t(i.k)}</Link>
            ))}
            <div className="flex items-center justify-between gap-2 px-3 py-2"><span className="text-sm text-mut">{t('theme.label')}</span><ThemeToggle variant="segment" /></div>
            <div className="flex items-center justify-between gap-2 px-3 py-2"><span className="text-sm text-mut">{t('lang.label')}</span><LangToggle variant="segment" /></div>
            <LogoutButton className="navlink !m-0 !w-full" icon={<Icon n="logout" />} label={false} />
          </div>
        )}
        <nav className="flex border-t border-line bg-bg/95 backdrop-blur" aria-label={t('nav.aria')}>
          {main.map(i => (
            <Link key={i.href} href={i.href} aria-current={cur(i.href)} className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${path === i.href ? 'text-acc' : 'text-mut'}`}>
              <span className="relative"><Icon n={i.icon} />{badge(i.href)}</span>{t(i.k)}
            </Link>
          ))}
          <button type="button" aria-expanded={open} aria-controls="more-sheet" onClick={() => setOpen(!open)}
            className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${open ? 'text-acc' : 'text-mut'}`}>
            <Icon n="more" />{t('nav.more')}
          </button>
        </nav>
      </div>
    </>
  )
}
