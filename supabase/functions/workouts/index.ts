import {createClient} from 'npm:@supabase/supabase-js@2.86.0';
import {createHandler} from './handler.js';
// These values exist only in the Supabase function environment, never in GitHub Pages.
const secretKeys=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}');
const serverKey=secretKeys.default||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if(!serverKey)throw new Error('Server credentials are not configured');
const db=createClient(Deno.env.get('SUPABASE_URL')!,serverKey,{auth:{persistSession:false,autoRefreshToken:false}});
const table=()=>db.from('sotochka_workouts');
const fields='id,participant_id,activity_type,custom_activity,activity_date,comment,created_at,updated_at';
function checked(result:any){if(result.error)throw new Error('Database operation failed');return result.data;}
const authClient=()=>createClient(Deno.env.get('SUPABASE_URL')!,serverKey,{auth:{persistSession:false,autoRefreshToken:false}});
async function memberFor(userId:string){return checked(await db.from('sotochka_members').select('participant_id').eq('user_id',userId).maybeSingle());}
async function allowedSession(result:any){
 if(result.error||!result.data.session||!result.data.user)return null;
 const member=await memberFor(result.data.user.id);
 if(!member){await db.auth.admin.signOut(result.data.session.access_token,'local');return null;}
 const s=result.data.session;
 return {access_token:s.access_token,refresh_token:s.refresh_token,expires_at:s.expires_at,profile:member.participant_id};
}
const store={
 async authenticate(token:string){const result=await db.auth.getUser(token);if(result.error||!result.data.user)return null;return memberFor(result.data.user.id);},
 async login(email:string,password:string){return allowedSession(await authClient().auth.signInWithPassword({email,password}));},
 async refresh(refresh_token:string){return allowedSession(await authClient().auth.refreshSession({refresh_token}));},
 async logout(token:string){const {error}=await db.auth.admin.signOut(token,'local');if(error)throw new Error('Logout failed');},
 async today(){return checked(await db.rpc('sotochka_today'));},
 async list(){
  const rows=[];
  for(let from=0;;from+=1000){
   const batch=checked(await table().select(fields).order('activity_date',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,from+999));
   rows.push(...batch);if(batch.length<1000)return rows;
  }
 },
 async get(id:string){return checked(await table().select(fields).eq('id',id).maybeSingle());},
 async byKey(key:string){return checked(await table().select('id,participant_id').eq('request_key',key).maybeSingle());},
 async insert(value:any){
  const result=await table().upsert(value,{onConflict:'request_key',ignoreDuplicates:true}).select('id').maybeSingle();
  const row=checked(result);if(row)return row.id;
  const existing=await this.byKey(value.request_key);
  if(!existing||existing.participant_id!==value.participant_id)throw new Error('Request conflict');
  return existing.id;
 },
 async update(id:string,value:any){const rows=checked(await table().update(value).eq('id',id).select('id'));if(rows.length!==1)throw new Error('Record no longer exists');},
 async remove(id:string){const rows=checked(await table().delete().eq('id',id).select('id'));if(rows.length!==1)throw new Error('Record no longer exists');}
};
Deno.serve(createHandler(store));
