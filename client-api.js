export function createApi(endpoint,transport=fetch){
 return async function api(url,method='GET',data){
  if(!endpoint)throw Error('Общая база ещё не подключена');
  const id=url.startsWith('/api/workouts/')?url.slice('/api/workouts/'.length):undefined;
  const action=url==='/api/state'&&method==='GET'?'state':method==='POST'?'create':method==='PUT'?'update':method==='DELETE'?'delete':null;
  if(!action)throw Error('Неизвестный запрос');
  const response=await transport(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id,data}),signal:AbortSignal.timeout(15000),credentials:'omit'});
  const value=await response.json();
  if(!response.ok)throw Error(value.error||'Не удалось сохранить. Попробуй ещё раз');
  return value;
 };
}
