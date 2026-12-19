import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){
  if(specifier==='./db.js' && context.parentURL?.includes('/api/')) return {url:new URL('./fixtures/financial-database.ts',import.meta.url).href,shortCircuit:true};
  return next(specifier,context);
}});
const {pool,clientIds}=await import('./fixtures/financial-database');
const {default:handler}=await import('../api/cloud-backup');
const {executeFinancial}=await import('../server/lib/financial');
const {createSession}=await import('../server/lib/session');
function response(){
  return {code:200,headers:{} as Record<string,string>,body:null as any,
    setHeader(k:string,v:string){this.headers[k]=v;},status(n:number){this.code=n;return this;},json(b:any){this.body=b;return this;}};
}
test('backup e recuperação com sessão, CSRF, GitHub simulado e bloqueio transacional',async()=>{
  process.env.NODE_ENV='test';
  delete process.env.VERCEL;delete process.env.VERCEL_ENV;
  process.env.GITHUB_BACKUP_TOKEN='fixture-token';
  const original=globalThis.fetch;
  const now=new Date().toISOString();
  const file={id:41,created_at:now,name:'ivone-backup-2026-12-19.dump.gpg',expired:false,
    expires_at:new Date(Date.now()+600000).toISOString(),size_in_bytes:5120,workflow_run:{head_branch:'main'}};
  let runs:any[]=[];
  let complete=false;
  const dispatched:string[]=[];
  globalThis.fetch=async(input,init)=>{
    const url=new URL(String(input));
    assert.equal(url.host,'api.github.com');
    const path=url.pathname;
    let reply:unknown;
    if(init?.method==='POST'){
      dispatched.push(path);
      if(path.includes('backup-diario')) runs=[{id:177,created_at:now,status:'in_progress'}];
      reply={workflow_run_id:path.includes('backup-diario')?177:178};
    }else if(path.endsWith('/artifacts')) reply={artifacts:[{...file,id:42,expired:true},file]};
    else if(path.endsWith('/artifacts/41')) reply=file;
    else if(path.endsWith('/workflows/backup-diario.yml/runs')) reply={workflow_runs:runs};
    else if(path.endsWith('/runs/178')) reply={status:complete?'completed':'in_progress',conclusion:complete?'failure':null};
    else throw new Error('Requisição inesperada');
    return Response.json(reply);
  };
  try {
    const login=response();
    const session=await createSession({headers:{}},login,{id:'owner',username:'Ivone'});
    const headers={cookie:login.headers['Set-Cookie'].split(';')[0],host:'ivone.local',origin:'http://ivone.local','x-csrf-token':session.csrfToken};
    async function call(body?:any,h:Record<string,string>=headers){
      const res=response();await handler({method:body?'POST':'GET',body,query:{},headers:h},res);return res;
    }
    assert.equal((await call(undefined,{})).code,401);
    assert.equal((await call({action:'backup'},{...headers,'x-csrf-token':''})).code,403);
    assert.deepEqual((await call()).body.files.map((x:any)=>x.id),[41]);
    assert.equal((await call({action:'backup'})).code,202);
    assert.equal((await call({action:'backup'})).code,429);
    const prep={action:'prepare',artifactId:41};
    const confirmation={action:'restore',artifactId:41,challenge:(await call(prep)).body.challenge,confirmation:'RECUPERAR'};
    assert.equal((await call({...confirmation,artifactId:42})).code,400);
    assert.equal((await call({...confirmation,confirmation:'sim'})).code,400);
    assert.equal((await call(confirmation)).code,202);
    assert.equal((await call(confirmation)).body.run,178);
    assert.equal((await call({...confirmation,challenge:(await call(prep)).body.challenge})).code,409);
    assert.equal((await call()).body.restore.state,'pending');
    const op={operationId:crypto.randomUUID(),clientId:clientIds[0],confirmed:true,date:'2026-12-19',kind:'sale',items:[{productName:'Fictício',quantity:1,unitCents:100}]};
    await assert.rejects(executeFinancial(pool,'owner',op),/Recuperando backup/);
    complete=true;
    assert.equal((await call()).body.restore.state,'failure');
    await executeFinancial(pool,'owner',op);
    assert.equal(dispatched.length,2);
  } finally {globalThis.fetch=original;await pool.end();}
});
