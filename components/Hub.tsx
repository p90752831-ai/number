'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from './I18nProvider'
import { Pass } from './Pass'

type Notice = {
  id: number
  kind: string
  number: number
  body: string
  stamp: string
}
type Data = {
  blocked?: boolean
  selfBlock?: boolean
  private?: boolean
  skin?: string
  status?: string
  hearts: number
  liked: boolean
  visits: number
  week: number
  offered: boolean
  inbox?: Notice[]
}
export default function Hub({
  id,
  n,
  own,
  logged,
  community = false,
}: {
  id: string
  n: number
  own: boolean
  logged: boolean
  community?: boolean
}) {
  const ru = useI18n().lang === 'ru'
  const l = (a: string, b: string) => (ru ? a : b)
  const [frame,setFrame]=useState(0)
  useEffect(()=>{createClient().rpc('number_style',{who:id}).then(({data})=>setFrame(Number(data||0)))},[id])
  const [data, set] = useState<Data>()
  const [busy, wait] = useState(false)
  const [msg, say] = useState('')
  const [body, edit] = useState('')
  const mode = 'report'
  useEffect(() => {
    let live = true
    createClient()
      .rpc('number_hub', {
        target: id,
        action: logged && !own ? 'visit' : 'read',
      })
      .then(({ data, error }) => {
        if (live && !error) set(data)
      })
    return () => {
      live = false
    }
  }, [id, own, logged])
  async function send(action: string, payload = '', item?: Notice) {
    if (busy) return
    if (
      (action === 'offer' || action === 'accept') &&
      !confirm(
        l(
          'Обмен меняет номера и адреса обоих профилей. Старые ссылки и QR будут вести к другому человеку. Предложение действует 24 часа. Продолжить?',
          'Swapping changes both profile addresses. Old links and QR codes will point to the other person. Offers last 24 hours. Continue?',
        ),
      )
    )
      return
    wait(true)
    say('')
    try {
      const sb = createClient()
      if(action==='accept'||action==='offer'){
        const {data}=await sb.auth.mfa.listFactors()
        const factorId=data?.totp[0]?.id
        if(!factorId){say('Подключите двухфакторную защиту в настройках безопасности');return}
        const code=prompt('Введите одноразовый код приложения для обмена')
        if(!code)return
        if((await sb.auth.mfa.challengeAndVerify({factorId,code})).error){say('Код не принят');return}
      }
      if (item) {
        const { error } = await sb.rpc('resolve_offer', {
          ticket: item.id,
          decision: action,
          expected: item.body,
        })
        if (error) throw error
        window.location.href = '/'
        return
      }
      const { data, error } = await sb.rpc('number_hub', {
        target: id,
        action,
        payload,
      })
      if (error) throw error
      set(data)
      edit('')
      say(l('Готово', 'Done'))
    } catch {
      say(
        l(
          'Не удалось выполнить действие. Обнови страницу и попробуй снова.',
          'Action failed. Refresh and retry.',
        ),
      )
    } finally {
      wait(false)
    }
  }
  const names: Record<string, string> = {
    message: l('Сообщение', 'Message'),
    heart: l('Нравится номер', 'Liked your number'),
    gift: l('Подарок', 'Gift'),
    follow: l('Подписка', 'Follow'),
    offer: l('Обмен', 'Swap'),
    report: l('Жалоба', 'Report'),
  }
  return (
    <section className="space-y-4 min-w-0">
      <Pass frame={frame} n={n} skin={Number(data?.skin || 0)} />
      {data?.status && <p className="break-words text-xl">{data.status}</p>}
      {data && (
        <fieldset disabled={busy} className="space-y-4 min-w-0">
          {data.blocked ? (
            data.selfBlock ? (
              <button className="pill" onClick={() => send('unblock')}>
                {l('Разблокировать', 'Unblock')}
              </button>
            ) : null
          ) : (
            !data.private && (
              <>
                <div className="flex flex-wrap gap-2 items-center">
                  <button
                    className="pill"
                    disabled={!logged || own}
                    aria-pressed={!!data.liked}
                    onClick={() => send('heart')}
                  >
                    {data.liked ? '♥' : '♡'} {data.hearts}
                  </button>
                  {own && (
                    <span className="text-sm text-mut">
                      {l('Визиты', 'Visits')} · {data.week}{' '}
                      {l('за неделю', 'this week')} / {data.visits}{' '}
                      {l('всего', 'total')}
                    </span>
                  )}
                </div>
                {own ? (
                  <details className="card">
                    <summary className="cursor-pointer font-bold">
                      {l('Входящие и оформление', 'Inbox & style')} ·{' '}
                      {data.inbox?.filter(x=>x.kind!=='message').length || 0}
                    </summary>
                    {data.inbox?.filter(x=>x.kind!=='message').map((x) => (
                      <div
                        key={x.id}
                        className="py-3 border-b border-line break-words"
                      >
                        <Link
                          className="text-acc font-bold"
                          href={'/' + x.number}
                        >
                          #{x.number}
                        </Link>{' '}
                        · {names[x.kind]}{' '}
                        <small>{new Date(x.stamp).toLocaleDateString()}</small>
                        <p>{x.body}</p>
                        {x.kind === 'offer' && (
                          <>
                            <button
                              className="pill"
                              onClick={() => send('accept', '', x)}
                            >
                              {l('Принять', 'Accept')}
                            </button>{' '}
                            <button
                              className="pill"
                              onClick={() => send('reject', '', x)}
                            >
                              {l('Отклонить', 'Reject')}
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                    <p className="mt-4 text-sm text-mut">
                      {l('Уровень', 'Level')}{' '}
                      {1 + Math.floor(Math.sqrt(data.hearts))} ·{' '}
                      {data.hearts >= 10
                        ? '🏆'
                        : data.hearts
                          ? '⭐'
                          : l(
                              'До первой звезды — один лайк',
                              'One like to your first star',
                            )}
                    </p>
                    <div className="my-4 flex flex-wrap gap-2">
                      {(ru
                        ? ['Ирис', 'Графит', 'Коралл']
                        : ['Iris', 'Graphite', 'Coral']
                      ).map((s, i) => (
                        <button
                          key={s}
                          className="pill"
                          onClick={() => send('skin', String(i))}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                    <input
                      className="inp"
                      maxLength={140}
                      placeholder={l('Статус на 24 часа', '24h status')}
                      value={body}
                      onChange={(e) => edit(e.target.value)}
                    />
                    <button
                      className="btn-p mt-2"
                      onClick={() => send('status', body)}
                    >
                      {body
                        ? l('Сохранить', 'Save')
                        : l('Снять статус', 'Clear status')}
                    </button>
                  </details>
                ) : (
                  logged &&
                  !community && (
                    <details className="card">
                      <summary className="cursor-pointer font-bold">
                        {l('Подарки, обмен и жалобы', 'Gifts, swaps and reports')}
                      </summary>
                      <div className="flex gap-2 my-3 flex-wrap">
                        {['🌻', '💎', '🪐'].map((g) => (
                          <button
                            key={g}
                            aria-label={names.gift + ' ' + g}
                            className="pill"
                            onClick={() => send('gift', g)}
                          >
                            {g}
                          </button>
                        ))}
                        <button
                          className="pill"
                          onClick={() =>
                            send(data.offered ? 'cancel' : 'offer', String(n))
                          }
                        >
                          {data.offered
                            ? l('Отменить обмен', 'Cancel offer')
                            : l('Предложить обмен', 'Offer swap')}
                        </button>
                      </div>
                      <p className="text-sm text-mut">{names.report}</p>
                      <textarea
                        className="inp my-2"
                        aria-label={names[mode]}
                        value={body}
                        maxLength={500}
                        onChange={(e) => edit(e.target.value)}
                      />
                      <button
                        disabled={!body.trim()}
                        className="btn-p"
                        onClick={() => send(mode, body)}
                      >
                        {l('Отправить', 'Send')}
                      </button>
                    </details>
                  )
                )}
              </>
            )
          )}
          {logged && !own && !data.blocked && (
            <button className="text-sm text-mut" onClick={() => send('block')}>
              {l('Заблокировать контакты', 'Block contact')}
            </button>
          )}
          <p role="status">{msg}</p>
        </fieldset>
      )}
    </section>
  )
}
