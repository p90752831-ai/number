import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const code = params.get('code')
  if (code) {
    const { error } = await (await createClient()).auth.exchangeCodeForSession(code)
    if (!error) redirect(params.get('reset') === '1' ? '/reset-password' : '/')
  }
  redirect('/login?expired=1')
}
