import Stories from '@/components/Stories'
import Hub from '@/components/Hub'
import { Showcase, Neighbours } from '@/components/Pass'
import Link from 'next/link'
import SearchForm from '@/components/SearchForm'
import CopyNumber from '@/components/CopyNumber'
import Avatar from '@/components/Avatar'
import { createClient } from '@/lib/supabase/server'
import { getT } from '@/lib/i18n-server'
import type { Person } from '@/lib/types'

export default async function Home() {
  const { t, lang } = await getT()
  const sb = await createClient()
  const {
    data: { user },
  } = await sb.auth.getUser()
  if (user) {
    const [{data},{data:ms},{data:joined},{data:discovery}]=await Promise.all([
      sb.from('profiles').select('number').eq('id',user.id).maybeSingle(),
      sb.from('community_members').select('community_id').eq('user_id',user.id),
      sb.from('follows').select('following').eq('follower',user.id).eq('relation_type','community').eq('status','accepted'),
      sb.rpc('number_discovery')
    ])
    const mine=data?.number??null
    const cids=(ms??[]).map((m:{community_id:string})=>m.community_id)
    for(const row of joined||[])if(!cids.includes(row.following))cids.push(row.following)
    const { data: cs } = cids.length
      ? await sb
          .from('profiles')
          .select('id,number,name,avatar_url')
          .in('id', cids)
      : { data: [] as Person[] }

    const communities = (cs ?? []) as Person[]
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <Stories me={user.id}/><div className="flex flex-wrap gap-2"><Link className="pill" href="/market">{t("nav.market")} ↗</Link><Link className="pill self-start" href="/club">✦ {t("nav.club")} ↗</Link></div>
        <section>
          {mine !== null && <Hub key={user.id} id={user.id} n={mine} own logged />}
          <div className="mt-5 flex flex-wrap gap-2">
            {mine !== null && <CopyNumber number={mine} />}
            <Link href="/dashboard" className="btn-s">
              {t('home.qr')}
            </Link>
            <Link href="/feed" className="btn-p">
              {t('home.open_feed')}
            </Link>
          </div>
        </section>
        {mine !== null && <Neighbours n={mine} />}
        {discovery?.daily != null && (
          <Link
            className="card flex justify-between"
            href={'/' + discovery.daily}
          >
            {lang === 'ru' ? 'Профиль дня' : 'Profile of the day'}{' '}
            <b className="text-acc">#{discovery.daily} ↗</b>
          </Link>
        )}
        {discovery?.top?.length > 0 && (
          <div className="flex items-center flex-wrap gap-2">
            <b>{lang === 'ru' ? 'Любимые номера' : 'Most liked'}</b>
            {discovery.top.map((n: number) => (
              <Link className="pill" href={'/' + n} key={n}>
                #{n}
              </Link>
            ))}
          </div>
        )}
        <section>
          <h2 className="mb-4 text-xl font-bold">{t('home.find')}</h2>
          <SearchForm />
        </section>
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold"><Link href="/communities">{t('nav.groups')} ↗</Link></h2>
            <Link href="/communities/new" className="btn-s !px-4 !py-2 text-sm">
              {t('nav.create_community')}
            </Link>
          </div>
          {communities.length === 0 ? (
            <p className="text-mut">{t('home.no_communities')}</p>
          ) : (
            <ul>
              {communities.map((c) => (
                <li key={c.id} className="border-t border-line">
                  <Link
                    href={`/${c.number}`}
                    className="flex items-center gap-3 py-3"
                  >
                    <Avatar url={c.avatar_url} size={44} />
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {c.name}
                    </span>
                    <span className="num text-acc">#{c.number}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    )
  }
  return (
    <div className="welcome rise">
      <section className="intro">
        <div>
          <h1>{lang==='ru'?'Твой профиль.':'Your profile.'}<br/><span>{lang==='ru'?'Один номер.':'One number.'}</span></h1>
          <p>{lang==='ru'?'Собери фото, ссылки и записи в одном профиле. Чтобы друзья тебя нашли, просто назови свой номер.':'Keep photos, links and posts in one profile. Give friends your number so they can find you.'}</p>
          <Link className="btn-p" href="/register">{t('home.get_number')} <span aria-hidden="true">↗</span></Link>
        </div>
        <Showcase />
      </section>
      <section className="finder">
        <div><h2>{t('home.find')}</h2><p>{lang==='ru'?'Введи номер без решётки':'Enter the digits without the # sign'}</p></div>
        <SearchForm />
      </section>
      <ol className="steps">
        {[1,2,3].map((n,i)=><li key={n}>
          <div aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d={['M10 3L6 21M18 3L14 21M4 9H21M3 15H20','M9 15l6-6M11 6l2-2a5 5 0 017 7l-2 2M13 18l-2 2a5 5 0 01-7-7l2-2','M15 20v-1a6 6 0 00-12 0v1M9 11a4 4 0 100-8 4 4 0 000 8M18 7v6M15 10h6'][i]}/>
          </svg></div>
          <h3>{(lang==='ru'?['Получи номер','Поделись профилем','Будь на связи']:['Get a number','Share your profile','Stay connected'])[i]}</h3>
          <p>{(lang==='ru'?['После регистрации тебе достанется уникальный номер.','Отправь ссылку или покажи друзьям свой QR-код.','Подписывайся на друзей и читай их записи в ленте.']:['Registration gives you a unique number.','Send a link or show friends your QR code.','Follow friends and read their posts in your feed.'])[i]}</p>
        </li>)}
      </ol>
    </div>
  )
}
