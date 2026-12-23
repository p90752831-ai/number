'use client'
import { useState } from 'react'
import { useI18n } from '@/components/I18nProvider'
import { createClient } from '@/lib/supabase/client'
export default function Reset() {
  const ru = useI18n().lang === 'ru'
  const [msg, set] = useState('')
  return (
    <form
      className="card mx-auto max-w-md space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        const password = String(new FormData(e.currentTarget).get('password'))
        const { error } = await createClient().auth.updateUser({ password })
        if (error)
          set(
            ru
              ? 'Запроси новую ссылку или выбери другой пароль'
              : 'Request a new link or choose another password',
          )
        else location.href = '/'
      }}
    >
      <h1 className="text-xl font-bold">
        {ru ? 'Новый пароль' : 'New password'}
      </h1>
      <input
        required
        minLength={8}
        autoComplete="new-password"
        className="inp"
        name="password"
        type="password"
        placeholder={ru ? 'От 8 символов' : '8 characters minimum'}
      />
      <button className="btn-p">{ru ? 'Сохранить' : 'Save'}</button>
      <p role="alert">{msg}</p>
    </form>
  )
}
