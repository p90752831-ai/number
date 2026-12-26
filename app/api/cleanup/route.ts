import {createClient} from '@supabase/supabase-js'
export const dynamic='force-dynamic'
export async function GET(req:Request){
 const secret=process.env.CRON_SECRET,key=process.env.SUPABASE_SERVICE_ROLE_KEY
 if(!secret||!key||req.headers.get('authorization')!=='Bearer '+secret)return new Response(null,{status:403})
 const sb=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,key,{auth:{persistSession:false,autoRefreshToken:false}})
 const {data,error}=await sb.rpc('number_cleanup')
 if(error)return new Response(null,{status:500})
 if(data?.length){
  const result=await sb.storage.from('number-clips').remove(data)
  if(result.error)return new Response(null,{status:502})
 }
 return Response.json({deleted:data?.length||0})
}
