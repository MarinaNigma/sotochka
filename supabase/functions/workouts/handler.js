import {summarize,validate,monday} from './domain.js';
export const ALLOWED_ORIGIN='https://marinanigma.github.io';
export function createHandler(store){
 return async request=>{
  const origin=request.headers.get('origin');
  const headers={'Access-Control-Allow-Origin':ALLOWED_ORIGIN,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type, authorization','Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','X-Robots-Tag':'noindex, nofollow','Vary':'Origin'};
  const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&origin!==ALLOWED_ORIGIN)return reply(403,{error:'Этот адрес сайта не разрешён'});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return reply(405,{error:'Метод не поддерживается'});
  try{
   const raw=await request.text();
   if(raw.length>8192)return reply(413,{error:'Слишком большой запрос'});
   let input;try{input=JSON.parse(raw);}catch{return reply(400,{error:'Некорректный запрос'});}
   if(!input||typeof input!=='object'||Array.isArray(input))return reply(400,{error:'Некорректный запрос'});
   if(input.action==='login'){
    if(typeof input.email!=='string'||input.email.length>254||typeof input.password!=='string'||input.password.length>256)return reply(400,{error:'Укажи почту и пароль'});
    const session=await store.login(input.email.trim(),input.password);
    if(!session)return reply(401,{error:'Не удалось войти. Проверь почту и пароль; доступ должен быть выдан владельцем.'});
    return reply(200,session);
   }
   if(input.action==='refresh'){
    if(typeof input.refresh_token!=='string'||input.refresh_token.length>4096)return reply(401,{error:'Войди снова'});
    const session=await store.refresh(input.refresh_token);
    return session?reply(200,session):reply(401,{error:'Войди снова'});
   }
   const bearer=request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
   const member=bearer?await store.authenticate(bearer):null;
   if(!member)return reply(401,{error:'Для доступа к дневнику войди по почте и паролю'});
   if(input.action==='logout'){await store.logout(bearer);return reply(200,{ok:true});}
   const date=await store.today();
   if(input.action==='state')return reply(200,{...summarize(await store.list(),date),profile:member.participant_id});
   const data=input.data;
   if(!data||typeof data!=='object'||!['person1','person2','person3'].includes(data.participant_id))return reply(400,{error:'Выбери участницу'});
   if(data.participant_id!==member.participant_id)return reply(403,{error:'Можно менять только свой профиль'});
   if(input.action==='create'){
    const value=validate(data,date);
    if(typeof data.request_key!=='string'||!uuid(data.request_key))return reply(400,{error:'Некорректный ключ запроса'});
    const old=await store.byKey(data.request_key);
    if(old){if(old.participant_id!==value.participant_id)return reply(409,{error:'Запрос уже использован'});return reply(200,{id:old.id});}
    return reply(201,{id:await store.insert({...value,request_key:data.request_key})});
   }
   if(!['update','delete'].includes(input.action)||!uuid(input.id))return reply(400,{error:'Некорректный запрос'});
   const old=await store.get(input.id);
   if(!old)return reply(404,{error:'Запись не найдена'});
   if(old.participant_id!==data.participant_id||old.activity_date<monday(date)||old.activity_date>date)return reply(403,{error:'Можно менять только свои записи текущей недели'});
   if(input.action==='delete')await store.remove(input.id);
   else await store.update(input.id,validate(data,date));
   return reply(200,{ok:true});
  }catch(error){
   if(error?.validation)return reply(400,{error:error.message});
   // Validation messages are safe; never return SQL details, keys, or infrastructure errors.
   if(error instanceof Error&&['Выбери участницу','Выбери активность','Можно отмечать только прошедшие дни текущей недели и сегодня по Тюмени','Укажи активность: до 60 символов','Комментарий: до 300 символов'].includes(error.message))return reply(400,{error:error.message});
   return reply(503,{error:'Не удалось сохранить или загрузить данные. Попробуй ещё раз'});
  }
 };
}
function uuid(value){return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);}
