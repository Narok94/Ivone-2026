import React, {useCallback, useEffect, useRef, useState} from 'react';
import {apiFetch} from '../lib/api';
import './cloud-backup.css';

type FileInfo = {id:number; date:string; name:string; bytes:number};
type Run = {id:number; state:'pending'|'success'|'failure'};
type Status = {files:FileInfo[]; backup:Run|null; restore:Run|null};
const url='/api/cloud-backup';
const date=(value:string)=>new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const post=async(body:unknown)=>(await apiFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();

export function BackupButton() {
  return <button type="button" className="cloud-launch" onClick={()=>window.dispatchEvent(new Event('ivone:open-backups'))}>Backups do Caderninho</button>;
}
export function CloudBackup() {
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  const [data,setData]=useState<Status>();
  const [step,setStep]=useState<'home'|'list'|'confirm'>('home');
  const [selection,setSelection]=useState<{file:FileInfo;challenge:string}>();
  const [word,setWord]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [pending,setPending]=useState(false);
  const reloadOnClose=useRef(false);
  const inFlight=useRef(false);
  const generation=useRef(0);
  const observe=useCallback((r:Run|null)=>{
    if (r?.state==='pending') {setPending(true); setOpen(true); reloadOnClose.current=true;}
    else {
      setPending(false);
      if (reloadOnClose.current && r) setMessage(r.state==='success'?'Backup recuperado.':'A recuperação falhou. Confira o estado antes de tentar novamente.');
    }
  },[]);
  useEffect(()=>{
    let stopped=false;
    let timer:ReturnType<typeof setTimeout>;
    async function poll() {
      const version=generation.current;
      try {
        const result=await (await apiFetch(open?url:url+'?mode=restore')).json();
        if (!stopped && version===generation.current) {
          observe(result.restore);
          if(open) {
            setData(result);setError('');
            if(result.backup?.state!=='pending') setMessage(old=>old==='Backup iniciado.'?'':old);
          }
        }
      } catch(e) {if(!stopped && open) setError((e as Error).message);}
      if (!stopped) timer=setTimeout(poll,open?5000:30000);
    }
    void poll();
    return ()=>{stopped=true;clearTimeout(timer);};
  },[open,observe]);
  useEffect(()=>{
    const show=()=>setOpen(true);
    window.addEventListener('ivone:open-backups',show);
    return ()=>window.removeEventListener('ivone:open-backups',show);
  },[]);
  useEffect(()=>{if(open && !dialog.current?.open) dialog.current?.showModal();},[open]);
  function close() {
    if(pending || busy) return;
    dialog.current?.close();setOpen(false);setStep('home');setWord('');setSelection(undefined);setMessage('');setError('');
    if(reloadOnClose.current) window.location.reload();
  }
  async function act(work:()=>Promise<void>) {
    if(inFlight.current) return;
    inFlight.current=true;setBusy(true);setError('');generation.current++;
    try {await work();} catch(e){setError((e as Error).message);}
    finally {generation.current++;inFlight.current=false;setBusy(false);}
  }
  return <dialog ref={dialog} className="cloud-backup" aria-labelledby="cloud-title" onCancel={e=>{e.preventDefault();close();}}>
    <header><h2 id="cloud-title">{pending?'Recuperando backup':step==='confirm'?'Confirmar recuperação':step==='list'?'Escolha o backup':'Backups do Caderninho'}</h2>
      {!pending && <button aria-label="Fechar backups" disabled={busy} onClick={close}>×</button>}</header>
    {pending ? <p className="cloud-warning" role="status">Recuperando backup, não feche esta tela. Os lançamentos estão bloqueados até a conclusão.</p> : <>
      {step==='home' && <>
        <p>{data?.files[0]?'Último backup: '+date(data.files[0].date):data?'Nenhum backup disponível.':'Consultando backups…'}</p>
        <button className="cloud-primary" disabled={busy || !data || data.backup?.state==='pending'} onClick={()=>void act(async()=>{
          const {run}=await post({action:'backup'});setMessage('Backup iniciado.');
          setData(d=>d && {...d,backup:{id:run,state:'pending'}});
        })}>Fazer backup agora</button>
        <button disabled={busy || !data?.files.length} onClick={()=>{setStep('list');setMessage('');}}>Recuperar backup</button>
        {data?.backup && <small>Última execução de backup · {{pending:'em andamento',success:'concluída',failure:'falhou'}[data.backup.state]}</small>}
        {data?.restore && <small>Última recuperação · {data.restore.state==='success'?'concluída':'falhou'}</small>}
      </>}
      {step==='list' && <>
        <p>Cópias guardadas por 30 dias. Horário de São Paulo.</p>
        <ul>{data?.files.map(f=><li key={f.id}><button disabled={busy} onClick={()=>void act(async()=>{
          const selection=await post({action:'prepare',artifactId:f.id});setSelection(selection);setWord('');setStep('confirm');
        })}><strong>{date(f.date)}</strong><small>{f.name.startsWith('ivone-pre-')?'Antes da recuperação':'Backup'} · {Math.ceil(f.bytes/1024)} KB</small></button></li>)}</ul>
        <button disabled={busy} onClick={()=>setStep('home')}>Voltar</button>
      </>}
      {step==='confirm' && selection && <>
        <p className="cloud-warning">Clientes, vendas e pagamentos voltarão para {date(selection.file.date)}. O que foi lançado depois será perdido.</p>
        <label>Digite RECUPERAR para confirmar<input autoComplete="off" value={word} onChange={e=>setWord(e.target.value)}/></label>
        <button className="cloud-danger" disabled={busy || word!=='RECUPERAR'} onClick={()=>void act(async()=>{
          await post({action:'restore',artifactId:selection.file.id,confirmation:word,challenge:selection.challenge});
          reloadOnClose.current=true;setPending(true);setMessage('');setStep('home');setWord('');
        })}>Confirmar recuperação</button>
        <button disabled={busy} onClick={()=>{setWord('');setStep('list');}}>Voltar</button>
      </>}
    </>}
    {error && <p role="alert">{error}</p>}{message && !pending && <p role="status">{message}</p>}
  </dialog>;
}
