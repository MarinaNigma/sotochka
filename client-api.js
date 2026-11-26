export function createApi(endpoint,transport=fetch,getToken=async()=>null,onExpired=()=>{}){
 return async function api(url,method='GET',data){
  if(!endpoint)throw Error('Общая база ещё не подключена');
  const id=url.startsWith('/api/workouts/')?url.slice('/api/workouts/'.length):undefined;
  const action=url==='/api/state'&&method==='GET'?'state':method==='POST'?'create':method==='PUT'?'update':method==='DELETE'?'delete':null;
  if(!action)throw Error('Неизвестный запрос');
  let token;try{token=await getToken();}catch(error){if(error.status===401)onExpired();throw error;}
  const response=await transport(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,id,data}),signal:AbortSignal.timeout(15000),credentials:'omit'});
  const value=await response.json();
  if(!response.ok){if(response.status===401)onExpired();throw Error(value.error||'Не удалось сохранить. Попробуй ещё раз');}
  return value;
 };
}
