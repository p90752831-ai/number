'use client'
import {Turnstile} from '@marsidev/react-turnstile'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from './I18nProvider'

export default function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { t, lang } = useI18n()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const ru = lang === 'ru'
  useEffect(() => {
    if (new URLSearchParams(location.search).has('expired'))
      setMsg({
        ok: false,
        t: ru
          ? 'Ссылка недействительна. Повтори запрос в этом браузере.'
          : 'Link expired. Request a new one in this browser.',
      })
  }, [ru])
  async function alternative(google: boolean) {
    if (!google && !/^\S+@\S+\.\S+$/.test(email))
      return setMsg({ ok: false, t: t('auth.err_email') })
    setBusy(true)
    const sb = createClient()
    const redirectTo = location.origin + '/auth/callback'
    const { error } = google
      ? await sb.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo },
        })
      : await sb.auth.resetPasswordForEmail(email, {
          captchaToken,redirectTo: redirectTo + '?reset=1',
        })
    setBusy(false)
    if(!google){token("");reset(x=>x+1)}
    if (error) setMsg({ ok: false, t: t('auth.err_login') })
    else if (!google)
      setMsg({
        ok: true,
        t: ru
          ? 'Если аккаунт существует, проверь почту. Открой ссылку в этом браузере.'
          : 'If registered, check your email. Open the link in this browser.',
      })
  }
  const site=process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  const [captchaToken,token]=useState(''),[cycle,reset]=useState(0)
  const reg = mode === 'register'

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMsg(null)
    if (!/^\S+@\S+\.\S+$/.test(email))
      return setMsg({ ok: false, t: t('auth.err_email') })
    if(site&&!captchaToken)return setMsg({ok:false,t:"Пройдите проверку"})
    if (password.length < 8)
      return setMsg({ ok: false, t: t('auth.err_password') })
    setBusy(true)
    const sb = createClient()
    const { data, error } = reg
      ? await sb.auth.signUp({
          email,
          password,
          options: { captchaToken,data:{number_invite:new URLSearchParams(location.search).get('invite')},emailRedirectTo: location.origin + '/auth/callback' },
        })
      : await sb.auth.signInWithPassword({ email, password,options:{captchaToken} })
    token("");reset(x=>x+1)
    setBusy(false)
    if (error)
      return setMsg({
        ok: false,
        t: reg
          ? t('auth.err_register', { m: error.message })
          : t('auth.err_login'),
      })
    if (reg && data.user && data.user.identities?.length === 0)
      return setMsg({ ok: false, t: t('auth.err_exists') })
    if (reg && !data.session) return setMsg({ ok: true, t: t('auth.confirm') })
    window.location.href = '/'
  }
  return (
    <form
      onSubmit={submit}
      className="entry mx-auto mt-6 flex max-w-md flex-col gap-4"
    >
      <h1 className="text-4xl font-bold tracking-tight">
        {reg ? t('auth.title_register') : t('auth.title_login')}
      </h1>
      {reg && <p className="text-mut">{t('auth.note_register')}</p>}
      <input
        className="inp"
        type="email"
        placeholder={t('auth.email')}
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <input
        className="inp"
        type="password"
        placeholder={t('auth.password')}
        autoComplete={reg ? 'new-password' : 'current-password'}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {msg && (
        <p role="alert" className={msg.ok ? 'text-acc' : 'text-err'}>
          {msg.t}
        </p>
      )}
      <button className="btn-p" disabled={busy}>
        {busy
          ? t('common.wait')
          : reg
            ? t('auth.submit_register')
            : t('auth.submit_login')}
      </button>
      {!reg && (
        <button
          type="button"
          className="text-sm text-acc"
          disabled={busy}
          onClick={() => alternative(false)}
        >
          {ru
            ? 'Забыл пароль? Введи почту и нажми здесь'
            : 'Forgot password? Enter email and click here'}
        </button>
      )}
      {process.env.NEXT_PUBLIC_GOOGLE_AUTH === 'true' && (
        <button
          type="button"
          className="btn-s"
          disabled={busy}
          onClick={() => alternative(true)}
        >
          {ru ? 'Войти через Google' : 'Continue with Google'}
        </button>
      )}
      <p className="text-center text-sm text-mut">
        {reg ? (
          <>
            {t('auth.have_account')}{' '}
            <Link href="/login" className="text-fg underline">
              {t('nav.login')}
            </Link>
          </>
        ) : (
          <>
            {t('auth.no_account')}{' '}
            <Link href="/register" className="text-fg underline">
              {t('nav.register')}
            </Link>
          </>
        )}
      </p>
      {site&&<Turnstile key={cycle} siteKey={site} onSuccess={token} onExpire={()=>token("")} options={{size:"flexible"}}/>}
    </form>
  )
}
