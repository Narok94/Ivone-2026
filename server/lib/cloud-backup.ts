import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const base = 'https://api.github.com/repos/Narok94/Ivone-2026-backups/actions';
const backup = 'backup-diario.yml';
const restore = 'recuperar.yml';
export class BackupError extends Error {
  constructor(message: string, public status = 503) { super(message); }
}
function token() {
  if (!process.env.GITHUB_BACKUP_TOKEN) throw new BackupError('Backup automático ainda não configurado.');
  return process.env.GITHUB_BACKUP_TOKEN;
}
async function github(path: string, body?: unknown) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json', 'Content-Type':'application/json', 'X-GitHub-Api-Version':'2026-03-10' },
    ...(body ? {body:JSON.stringify(body)} : {})
  });
  if (!response.ok) throw new BackupError('Não foi possível consultar ou iniciar a operação no GitHub.');
  return response.json();
}
function validArtifact(a: any) {
  return Number.isSafeInteger(a.id) && !a.expired && a.size_in_bytes > 0 && Date.parse(a.expires_at) > Date.now()
    && /^(ivone-backup-\d{4}-\d\d-\d\d|ivone-pre-restore-\d{8}T\d{6}Z-\d+)\.dump\.gpg$/.test(a.name)
    && a.workflow_run?.head_branch === 'main';
}
function artifactInfo(a: any) { return {id:a.id, name:a.name, date:a.created_at, bytes:a.size_in_bytes}; }
export async function artifacts() {
  const list = [];
  for (let page=1; ;page++) {
    const {artifacts: rows} = await github('/artifacts?per_page=100&page='+page);
    list.push(...rows.filter(validArtifact).map(artifactInfo));
    if (rows.length < 100) return list.sort((a,b)=>b.date.localeCompare(a.date));
  }
}
export async function getArtifact(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) throw new BackupError('Escolha um backup da lista.',400);
  const row = await github('/artifacts/'+id);
  if (!validArtifact(row) || row.id !== id) throw new BackupError('Esse backup expirou ou está indisponível.',409);
  return artifactInfo(row);
}
function state(run:any) { return run.status !== 'completed' ? 'pending' : run.conclusion === 'success' ? 'success' : 'failure'; }
export async function latestBackup() {
  const data = await github('/workflows/'+backup+'/runs?branch=main&per_page=30');
  const run=data.workflow_runs.find((r:any)=>r.display_title!=='Teste de restauração fictícia');
  return run ? {id:run.id, date:run.created_at, state:state(run), title:run.display_title} : null;
}
export async function restoreStatus(db:any, remember = false) {
  const marker=(await db.query("SELECT operation_id,result FROM public.operacoes_financeiras WHERE result->>'kind'='cloud-restore' ORDER BY created_at DESC LIMIT 1")).rows[0];
  if (!marker) return null;
  const {run,finished}=marker.result;
  if (finished) return {id:run, state:finished};
  const remote=await github('/runs/'+run);
  const status=remote.status==='completed' ? (marker.result.applied ? 'success' : 'failure') : 'pending';
  if (remember && status!=='pending') {
    await db.query("UPDATE public.operacoes_financeiras SET result=result || jsonb_build_object('finished',$2::text) WHERE operation_id=$1",[marker.operation_id,status]);
  }
  return {id:run, state:status};
}
export async function dispatch(workflow:string, inputs:Record<string,string>) {
  const reply=await github('/workflows/'+workflow+'/dispatches',{ref:'main',inputs});
  if (!Number.isSafeInteger(reply.workflow_run_id)) throw new BackupError('Não foi possível identificar a execução.');
  return reply.workflow_run_id as number;
}
export async function startBackup(db:any) {
  // Serialize across serverless instances without modifying production data.
  await db.query('SELECT pg_advisory_xact_lock(754632)');
  const recent=await latestBackup();
  if (recent && Date.now()-Date.parse(recent.date)<60000) throw new BackupError('Aguarde um minuto para fazer outro backup.',429);
  const id=await dispatch(backup,{apenas_teste:'false'});
  // Keep the dispatch lock until the shared GitHub run list reflects this request.
  for(let i=0;i<10;i++) {
    if ((await latestBackup())?.id >= id) return id;
    await new Promise(resolve=>setTimeout(resolve,300));
  }
  throw new BackupError('Consulte o andamento do backup antes de tentar novamente.');
}
function signature(payload:string,session:string) {
  return createHmac('sha256',token()).update(session+'|'+payload).digest('hex');
}
export function prepare(id:number,session:string) {
  const payload=[id,Date.now()+300000,randomUUID()].join('.');
  return payload+'.'+signature(payload,session);
}
export function verify(id:number,session:string,body:any) {
  const parts=String(body.challenge??'').split('.');
  const [artifact,expires,nonce,mac]=parts;
  const expected=signature(parts.slice(0,3).join('.'),session);
  if (parts.length!==4 || artifact!==String(id) || Number(expires)<Date.now() || !/^\d{13}$/.test(expires)
      || body.confirmation!=='RECUPERAR' || !/^[a-f\d]{64}$/.test(mac) || !timingSafeEqual(Buffer.from(mac),Buffer.from(expected)))
    throw new BackupError('Revise o backup escolhido e digite RECUPERAR.',400);
  return nonce;
}
export async function startRestore(db:any,id:number,nonce:string,user:string) {
  const previous=(await db.query('SELECT result FROM public.operacoes_financeiras WHERE operation_id=$1',[nonce])).rows[0];
  if (previous?.result.kind==='cloud-restore') return previous.result.run;
  if ((await restoreStatus(db))?.state==='pending') throw new BackupError('Uma recuperação já está em andamento.',409);
  await getArtifact(id);
  const run=await dispatch(restore,{artifact_id:String(id),request_id:nonce});
  await db.query('INSERT INTO public.operacoes_financeiras(operation_id,user_id,fingerprint,result) VALUES ($1,$2,$3,$4::jsonb)',
    [nonce,user,'0'.repeat(64),JSON.stringify({kind:'cloud-restore',artifact:id,run})]);
  return run;
}
