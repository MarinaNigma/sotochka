// Sessions stay in memory. Passwords and tokens never go into localStorage or GitHub.
export function createSession(endpoint,transport=fetch){
 let session=null,refreshing=null;
 async function request(body,token){
  const response=await transport(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),credentials:'omit',signal:AbortSignal.timeout(15000)});
  const data=await response.json();
  if(!response.ok){const error=Error(data.error||'Не удалось войти. Попробуй ещё раз');error.status=response.status;throw error;}
  return data;
 }
 return {
  async login(email,password){session=await request({action:'login',email,password});return session.profile;},
  async token(){
   if(!session)return null;
   if(session.expires_at*1000>Date.now()+60000)return session.access_token;
   if(!refreshing)refreshing=request({action:'refresh',refresh_token:session.refresh_token}).then(next=>session=next).catch(error=>{session=null;throw error;}).finally(()=>refreshing=null);
   await refreshing;return session?.access_token||null;
  },
  async logout(){const old=session;session=null;if(old)await request({action:'logout'},old.access_token);},
  clear(){session=null;}
 };
}
