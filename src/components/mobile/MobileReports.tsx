import { BackupButton } from '../CloudBackup';
import React, { useEffect, useMemo, useState } from 'react';
import { Bell, CalendarDays, Check, ChevronRight, Crown, History, LogOut, ReceiptText, Search, ShoppingBag, Trophy, UsersRound, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { currency, dateLabel, today } from '../../lib/finance';
import { afterDays } from '../../lib/due-dates';
import type { DebtorPage } from '../../lib/mobile-financial';
import { monthlyRankings, movementList } from '../../lib/mobile-reports';
import type { Sale } from '../../types';

const links = [
  { page:'debtors', title:'Quem está devendo', subtitle:'Maior dívida primeiro', icon:UsersRound, color:'wine' },
  { page:'ledger', title:'Extrato de movimentações', subtitle:'Vendas e pagamentos, dia a dia', icon:ReceiptText, color:'green' },
  { page:'products', title:'Produtos mais vendidos', subtitle:'Os queridinhos deste mês', icon:Trophy, color:'amber' },
  { page:'buyers', title:'Clientes que mais compraram', subtitle:'Quem mais comprou neste mês', icon:Crown, color:'lilac' },
] as const;
export type ReportPage = 'reports' | typeof links[number]['page'];
export const isReport = (page:string): page is ReportPage => page === 'reports' || links.some(link => link.page === page);
type SelectClient = (id:string) => void;
type Movements = ReturnType<typeof movementList>;

export function Hero({title, subtitle, day, back, logout, small = false}: {title:string; subtitle:string; small?:boolean; day?:string; back?:()=>void; logout?:()=>void}) {
  return <section className={'hero' + (small ? ' small' : '')}>
    {back && <button className="report-back" onClick={back}>‹ Relatórios</button>}
    {logout && <div className="brand"><img className="logo-mark" alt="" src="/passione-beleza.png"/>
      <div className="brand-text"><div className="brand-name">Passione Beleza</div><div className="brand-tag">BELEZA • ESTÉTICA • BEM-ESTAR</div></div>
      <button className="sair" aria-haspopup="dialog" onClick={logout}><LogOut/> Sair</button></div>}
    <h1>{title}</h1><p className="ask">{subtitle}</p>
    {day && <time className="date" dateTime={day}><CalendarDays/>{new Intl.DateTimeFormat('pt-BR',{dateStyle:'full',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'))}</time>}
    <img src="/mobile-wave.svg" alt="" className="wave"/>
  </section>;
}

export function DailyNotice({scheduled, balances, day, userId, select}: {scheduled:Sale[]; balances:Map<string,number>; day:string; userId:string; select:SelectClient}) {
  const key = 'ivone:aviso-dia:' + userId;
  const [closed,setClosed] = useState(() => localStorage.getItem(key) === day);
  const [fading,setFading] = useState(false);
  const due = scheduled.filter(s => s.dueDate! <= day);
  const visible = due.length > 0 && !closed;
  function dismiss() { localStorage.setItem(key,day); setFading(true); }
  useEffect(() => {
    if (!visible || fading) return;
    const timer = window.setTimeout(dismiss,15000);
    return () => clearTimeout(timer);
  },[visible,fading,key,day]);
  useEffect(() => {
    if (!fading) return;
    const timer = window.setTimeout(() => setClosed(true),450);
    return () => clearTimeout(timer);
  },[fading]);
  if (!visible) return null;
  return <section className={'notice' + (fading ? ' hide' : '')}><h3><Bell/>Hoje tem cliente pra te pagar</h3>
    <button className="x" aria-label="Fechar aviso do dia" onClick={dismiss}><X/></button>
    {due.map(s => <button className="row-line" key={s.clientId} onClick={() => select(s.clientId)}><span>{s.clientName}
      <small className={s.dueDate! < day ? 'late':'today'}>{s.dueDate! < day ? 'ATRASADO · ERA DIA '+dateLabel(s.dueDate!) : 'PAGA HOJE'}</small></span>
      <b>{currency(balances.get(s.clientId)!)}</b></button>)}<p className="hint">Fecha sozinho em 15 segundos · a lista fica em Relatórios</p><div className="bar"/></section>;
}

export function MovementCard({rows, day, select, all}: {rows:Movements; day:string; select:SelectClient; all?:()=>void}) {
  const [limit,setLimit] = useState(40);
  const previous = afterDays(day,-1);
  return <section className="card moves">{all && <h3><History/>Últimas movimentações<button className="all" onClick={all}>Ver todas <ChevronRight/></button></h3>}
    {rows.slice(0,all ? 3 : limit).map(row => <button className="move" key={row.id} onClick={() => select(row.clientId)}>
      <span className={'badge '+(row.payment?'ok':'buy')}>{row.payment?<Check/>:<ShoppingBag/>}</span>
      <span><span className="who">{row.payment?'Pagamento':'Venda'} – {row.name}</span>
        <small className="when">{row.date === day ? 'Hoje' : row.date === previous ? 'Ontem' : dateLabel(row.date)}
        {row.time && today(new Date(row.time)) === row.date && ', '+new Date(row.time).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'})}{'code' in row && row.code && ' · cód. ' + row.code}</small></span>
      <b className={'val '+(row.payment?'plus':'minus')}>{row.payment && '+ '}{currency(row.value)}</b></button>)}
    {!rows.length && <p className="empty">Nenhuma movimentação ainda.</p>}
    {!all && rows.length>limit && <button className="more" onClick={() => setLimit(n=>n+40)}>Carregar mais</button>}</section>;
}

function Debtors({scheduled,day,select}: {scheduled:Sale[];day:string;select:SelectClient}) {
  const [query,setQuery] = useState('');
  const [offset,setOffset] = useState(0);
  const [page,setPage] = useState<DebtorPage>();
  const [error,setError] = useState(false);
  const [attempt,retry] = useState(0);
  const [loading,setLoading] = useState(true);
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true); setError(false);
    const timer = setTimeout(async () => {
      try {
        const next:DebtorPage = await (await apiFetch('/api/operations?mode=debtors&q='+encodeURIComponent(query)+'&offset='+offset,{signal:abort.signal})).json();
        if (!abort.signal.aborted) setPage(old => ({...next,clients:[...(offset ? old?.clients ?? [] : []), ...next.clients]}));
      } catch { if (!abort.signal.aborted) setError(true); }
      finally { if (!abort.signal.aborted) setLoading(false); }
    },query ? 200 : 0);
    return () => { abort.abort(); clearTimeout(timer); };
  },[query,offset,attempt]);
  const dates = useMemo(() => new Map(scheduled.map(s => [s.clientId,s.dueDate!])),[scheduled]);
  return <><label className="search"><Search/><input aria-label="Buscar pelo nome" type="search" placeholder="Buscar pelo nome" maxLength={300} value={query}
    onChange={e=>{setQuery(e.target.value);setOffset(0);setPage(undefined);}}/></label><section className="card listcard">
    {page?.clients.map(c => { const date = dates.get(c.id); return <button className="move" key={c.id} onClick={()=>select(c.id)}><span className="badge buy"><UsersRound/></span>
      <span><b className="who">{c.fullName}</b><small className="when">{date ? 'Combinado dia '+dateLabel(date) : 'Sem data combinada'}</small>
        {date && date<=day && <small className={'due-tag '+(date<day?'late':'')}>{date<day?'ATRASADO':'PAGA HOJE'}</small>}</span><b className="val minus">{currency(c.balanceCents)}</b></button>; })}
    {loading && <p role="status">Carregando…</p>}
    {error && <button onClick={()=>retry(n=>n+1)}>Não consegui consultar. Tentar novamente</button>}
    {!loading && !error && !page?.clients.length && <p>Nenhuma cliente com saldo pendente.</p>}
    {!loading && !error && page?.hasMore && <button className="more" onClick={()=>setOffset(page.clients.length)}>Carregar mais</button>}</section></>;
}

export function Reports({page,go,rows,day,sales,scheduled,balances,select,error,logout}: {logout:()=>void;page:ReportPage;go:(page:ReportPage)=>void;rows:Movements;day:string;sales:Sale[];scheduled:Sale[];balances:Map<string,number>;select:SelectClient;error:React.ReactNode}) {
  const link = links.find(l=>l.page === page);
  const month = day.slice(0,7);
  const ranking = useMemo(()=>page === 'products' || page === 'buyers' ? monthlyRankings(sales,month)[page] : [],[sales,month,page]);
  const positive = [...balances.values()].filter(n=>n>0);
  const pending = currency(positive.reduce((sum,n)=>sum+n,0))+' · '+positive.length+(positive.length===1?' cliente':' clientes');
  return <><Hero small day={link ? undefined : day} logout={link ? undefined : logout} title={link?.title ?? 'Relatórios'} subtitle={link?.subtitle ?? 'Tudo de consulta, num lugar só'} back={link && (()=>go('reports'))}/>
    <div className="content">{page==='reports' && links.map(l=><button className="shortcut" key={l.page} onClick={()=>go(l.page)}>
      <span className={'badge '+l.color}><l.icon/></span><span><b>{l.title}</b><small>{l.page==='debtors' ? error ? 'Consultar clientes' : pending : l.subtitle}</small></span><ChevronRight className="chev"/></button>)}
      {error || <>{page==='debtors' && <Debtors scheduled={scheduled} day={day} select={select}/>}
      {page==='ledger' && <MovementCard rows={rows} day={day} select={select}/>}
      {(page==='products' || page==='buyers') && <><span className="period">{new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'))}</span>
        <section className="card listcard">{ranking.map((r,i)=><div className="move" key={r.id}><span className="medal">{i+1}</span><span><b className="who">{r.name}</b>
          <small className="when">{r.count} {page==='products' ? (r.count===1?'vendido':'vendidos') : (r.count===1?'compra no mês':'compras no mês')}</small></span><b className="val minus">{currency(r.value)}</b></div>)}
          {!ranking.length && <p>Nenhuma venda neste mês.</p>}</section></>}</>}
      {page==='reports' && <BackupButton />}</div></>;
}
