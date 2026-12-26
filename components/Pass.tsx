'use client'
import Link from 'next/link'
import { useState } from 'react'
import { useI18n } from './I18nProvider'

export function Pass({
  n,
  demo = false,
  skin = 0, frame=0,
}: {
  n: number
  demo?: boolean
  skin?: number;frame?:number
}) {
  const ru = useI18n().lang === 'ru'
  const [notice, setNotice] = useState('')
  const digits = String(n)
  const grade =
    /^(\d)\1{2,}$/.test(digits) ||
    /^\d0{3,}$/.test(digits) ||
    (digits.length >= 4 && '123456789'.includes(digits))
      ? 4
      : n < 100
        ? 3
        : n < 1000
          ? 2
          : n < 10000
            ? 1
            : 0
  const label = (
    ru
      ? ['Обычный', 'Редкий', 'Эпический', 'Легендарный', 'Особенный']
      : ['Standard', 'Rare', 'Epic', 'Legendary', 'Special']
  )[grade]
  async function share() {
    const url = location.origin + '/' + n
    try {
      if (navigator.share) await navigator.share({ title: 'NUMBER #' + n, url })
      else {
        await navigator.clipboard.writeText(url)
        setNotice(ru ? 'Ссылка скопирована' : 'Link copied')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNotice(url)
    }
  }
  return (
    <article className={'passport skin' + skin + ' grade' + grade+' frame'+frame}>
      <svg
        viewBox="0 0 640 360"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        {Array.from({length:76},(_,i)=>(
          <path key={i} d={`M ${140+i*4} 440 C ${165+i*4} ${165-i*2}, ${560+i*2} ${460-i*4}, ${490+i*3} -80`}
            strokeWidth={(1+i/52).toFixed(4)} opacity={(.32+.58*Math.sin(Math.PI*i/75)).toFixed(4)}/>
        ))}
      </svg>
      <div className="flex items-center justify-between">
        <b>NUMBER</b>
        <span>✦ {label}</span>
      </div>
      <Link
        href={demo ? '/register' : '/' + n}
        className="num"
        style={{ fontSize: 'min(21cqw,' + 113 / (digits.length + 1) + 'cqw)' }}
      >
        #
        {digits.split('').map((d, i) => (
          <i key={i} style={{ animationDelay: i * 75 + 'ms' }}>
            {d}
          </i>
        ))}
      </Link>
      <footer>
        {demo ? (
          ru ? (
            'Пример номера'
          ) : (
            'Sample number'
          )
        ) : (
          <button onClick={share}>{ru ? 'Поделиться' : 'Share'} ↗</button>
        )}
        <span role="status">{notice}</span>
        <em />
      </footer>
    </article>
  )
}

export function Neighbours({ n }: { n: number }) {
  const ru = useI18n().lang === 'ru'
  const nums = [
    n - 1,
    n + 1,
    Number(String(n).split('').reverse().join('')),
    n * 10,
  ]
  return (
    <div>
      <h2 className="mb-3 text-xl font-bold">{ru ? 'Соседи' : 'Neighbours'}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {nums.map((x, i) =>
          x >= 0 && x !== n && nums.indexOf(x) === i && x <= 2147483647 ? (
            <Link
              key={x}
              className="rounded-2xl border border-line bg-card p-4 hover:border-acc"
              href={'/' + x}
            >
              <small className="text-mut">
                {
                  (ru
                    ? ['Слева', 'Справа', 'Зеркало', '× 10']
                    : ['Left', 'Right', 'Mirror', '× 10'])[i]
                }
              </small>
              <div className="break-all font-bold text-acc">#{x}</div>
            </Link>
          ) : null,
        )}
      </div>
    </div>
  )
}

export function Showcase(){
  const ru=useI18n().lang==='ru'
  const [skin,select]=useState(0)
  return <div className="showcase">
    <div className="stack"><Pass n={728} skin={skin} demo /></div>
    <div className="swatches">
      {ru?'Цвет карточки':'Card colour'}
      {(ru?['Ирис','Графит','Коралл']:['Iris','Graphite','Coral']).map((name,i)=>
        <button type="button" key={name} title={name} aria-label={name} aria-pressed={i===skin} onClick={()=>select(i)}/>)}
    </div>
  </div>
}
