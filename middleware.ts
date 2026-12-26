import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req })
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll(list: { name: string; value: string; options: CookieOptions }[]) {
        list.forEach(({ name, value }) => req.cookies.set(name, value))
        res = NextResponse.next({ request: req })
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options))
      },
    },
  })
  const {data:{user}}=await sb.auth.getUser()
  if(user&&!['/security','/auth/callback'].includes(req.nextUrl.pathname)){
    const {data,error}=await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    if(error||(data?.nextLevel==='aal2'&&data.currentLevel!=='aal2')){
      const redirect=NextResponse.redirect(new URL('/security',req.url))
      res.cookies.getAll().forEach(c=>redirect.cookies.set(c))
      return redirect
    }
  }
  return res
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
