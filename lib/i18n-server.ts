import { cookies, headers } from 'next/headers'
import { makeT, type Lang } from './i18n'

// cookie "lang" wins; first visit follows the browser language (ru -> ru, everything else -> en)
export async function getLang(): Promise<Lang> {
  const c = (await cookies()).get('lang')?.value
  if (c === 'ru' || c === 'en') return c
  return ((await headers()).get('accept-language') ?? '').toLowerCase().includes('ru') ? 'ru' : 'en'
}
export const getT = async () => makeT(await getLang())
