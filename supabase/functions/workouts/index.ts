import {createClient} from 'npm:@supabase/supabase-js@2.86.0';
import {createHandler} from './handler.js';
// These values exist only in the Supabase function environment, never in GitHub Pages.
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const table=()=>db.from('sotochka_workouts');
const fields='id,participant_id,activity_type,custom_activity,activity_date,comment,created_at,updated_at';
function checked(result:any){if(result.error)throw new Error('Database operation failed');return result.data;}
const store={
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
