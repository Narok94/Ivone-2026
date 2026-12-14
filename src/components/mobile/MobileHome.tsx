import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ShoppingBag, HandCoins, ShoppingCart, CirclePlus, ChevronRight } from 'lucide-react';
import { useData } from '../../contexto/DataContext';
import type { Client } from '../../types';
import { apiFetch } from '../../lib/api';
import { cents, clientBalance, currency, dateLabel, today } from '../../lib/finance';
import { pendingKey } from '../../lib/pending-operation';
import MobileCaderninho from './MobileCaderninho';
import { ClientEditor, ClientPicker } from './GuidedClients';
import { GuidedTransaction } from './GuidedTransaction';
import { ClientContact } from './ClientContact';
import { dueAccounts } from '../../lib/due-dates';
import { FinancialSummary } from './FinancialSummary';
import { MobileTabBar, type MobileTab } from './MobileTabBar';
import { DailyNotice, Hero, isReport, MovementCard, Reports, type ReportPage } from './MobileReports';
import { movementList } from '../../lib/mobile-reports';
import './guided-mobile.css';
import './mobile-reports.css';

type Page = 'home' | 'sale' | 'payment' | 'clients' | ReportPage | 'detail' | 'edit' | 'new' | 'history' | 'statement' | 'chat';
function hashPage(): Page {
  if (location.hash === '#conversar') return 'chat';
  return ['#extratos','#relatorios'].includes(location.hash) ? 'reports' : 'home';
}
export default function MobileHome() {
  const { sales, payments, user, rememberClients, dataError, refreshData, logout } = useData();
  const logoutDialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState<Page>(() => location.hash === '#conversar' || [pendingKey(String(user!.id)), 'ivone_pending_client:' + user!.id, 'ivone_pending_restore:' + user!.id].some(k => sessionStorage.getItem(k)) ? 'chat' : hashPage());
  const [person, setPerson] = useState<Client>();
  const [origin, setOrigin] = useState<Page>('home');
  const [detailOrigin,setDetailOrigin] = useState<Page>('clients');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(false);
  useEffect(() => {
    const change = () => setPage(hashPage());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange',change);
  }, []);

  function go(target: Page) { setNotice(''); setPage(target); }
  function start(kind: 'sale' | 'payment', from: Page) { if (from === 'home') setPerson(undefined); setOrigin(from); go(kind); }
  function selected(client: Client, target: Page) { rememberClients([client]); setPerson(client); go(target); }
  const viewport = useRef<HTMLElement>(null);
  const reportLayout = useRef<HTMLDivElement>(null);
  // Trava a rolagem do documento: quem rola é só o contêiner .v3-mobile.
  // Sem isso, no iOS o body rola atrás do contêiner fixo durante o gesto
  // e o cabeçalho/cartão aparecem duplicados com fantasma.
  useEffect(() => {
    document.documentElement.classList.add('v3-lock');
    document.body.classList.add('v3-lock');
    return () => {
      document.documentElement.classList.remove('v3-lock');
      document.body.classList.remove('v3-lock');
    };
  }, []);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view || page === 'chat') return;
    // Só encolhe o contêiner quando o teclado está aberto (campo focado).
    // Reagir ao 'scroll' do visualViewport ou a mudanças de altura da barra
    // do Safari durante a rolagem deslocava o contêiner fixo no iOS e
    // duplicava o cabeçalho; sem teclado, a altura estável é 100dvh (CSS).
    const surface = reportLayout.current ?? viewport.current;
    const resizeForKeyboard = () => {
      const field = document.activeElement;
      const editing = (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) && viewport.current?.contains(field);
      if (editing) {
        surface?.style.setProperty('--visible-height', view.height + 'px');
        field.scrollIntoView({ block: 'nearest' });
      } else {
        surface?.style.removeProperty('--visible-height');
      }
    };
    view.addEventListener('resize', resizeForKeyboard);
    return () => { view.removeEventListener('resize', resizeForKeyboard); surface?.style.removeProperty('--visible-height'); };
  }, [page]);
  useEffect(() => { viewport.current?.scrollTo(0, 0); }, [page]);
  const { balances, scheduled } = useMemo(() => dueAccounts(sales,payments), [sales,payments]);
  const rows = useMemo(() => movementList(sales,payments),[sales,payments]);
  const [day,setDay] = useState(today);
  useEffect(() => {
    if (page !== 'home' && !isReport(page)) return;
    const update = () => setDay(today());
    update();
    const timer = window.setInterval(update, 30000);
    document.addEventListener('visibilitychange',update);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange',update); };
  },[page]);

  async function openClient(id:string) {
    const [client] = await (await apiFetch('/api/clients?id='+encodeURIComponent(id))).json();
    if (!client) throw new Error('Cliente não encontrada.');
    setDetailOrigin(page); selected(client,'detail');
  }
  const selectClient = (id:string) => void openClient(id).catch(e => setNotice(e.message));
  const balance = person && clientBalance(sales,payments,person.id);
  const summary = <div className={'v3-card' + (!dataError && balance === 0 ? ' is-clear' : '')}>{(balance ?? 0) < 0 ? 'Crédito da cliente' : balance === 0 && !dataError ? 'Saldo da cliente' : 'Saldo devedor'}<strong className="v3-total">{dataError ? 'Indisponível' : currency(Math.abs(balance ?? 0))}</strong>{!dataError && balance === 0 && <b>Tudo pago, nada devendo!</b>}</div>;
  const back = (target: Page) => <button className="v3-back" onClick={() => go(target)}>‹ Voltar</button>;
  function navigate(target: MobileTab) {
    if (target === page) return;
    if (target === 'chat') location.hash = 'conversar';
    else {
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      go(target);
    }
  }
  if (page === 'chat') return <MobileCaderninho onNavigate={navigate}/>;
  const errorAlert = dataError && <p role="alert">{dataError}<button onClick={() => void refreshData().catch(() => {})}>Atualizar</button></p>;
  const activeTab = isReport(page) ? 'reports' : page === 'home' || page === 'clients' ? page : undefined;
  const movements = person && (page === 'detail' || page === 'history' || page === 'statement') ? [
    ...sales.filter(s => s.clientId === person.id).map(s => ({id:'s'+s.id, date:s.saleDate, name:s.quantity + ' × ' + s.productName + (s.productCode ? ' · cód. ' + s.productCode : ''), value:cents(s.total), note: s.observation.replace(/^(?:Pix|Dinheiro|Cartão(?: em [^\n]*)?)(?:\n|$)/i, ''), payment:false})),
    ...(page === 'statement' ? payments.filter(p => p.clientId === person.id).map(p => ({id:'p'+p.id,date:p.paymentDate,name:'Recebimento',value:cents(p.amount),note:p.observation,payment:true})) : [])
  ].sort((a,b) => b.date.localeCompare(a.date)) : [];
  const designed = page === 'home' || isReport(page);
  const tabs = activeTab && !modal && <MobileTabBar active={activeTab} onNavigate={navigate}/>;
  const surface = <main ref={viewport} className={`v3-mobile${activeTab ? ' v3-with-tabs' : ''}${designed ? ' report-surface' : ''}`} inert={modal || undefined}><div className={designed ? 'report-screen' : 'v3-sheet'}>
    {page === 'home' && <>
      <Hero title="Olá, Ivone! 🌸" subtitle="O que vamos fazer hoje?" day={day} logout={()=>logoutDialog.current?.showModal()}/>
      <div className="content">
        <FinancialSummary home revision={0} canSelect onModalChange={setModal} onSelect={openClient}/>
        {notice && <div role="status" className="v3-success">{notice}</div>}
        <div className="actions">{([
          ['sale','Nova venda','Anotar uma compra',ShoppingCart],['payment','Recebimento','Anotar um pagamento',HandCoins],
        ] as const).map(([kind,title,sub,Icon])=><button key={kind} className={'action '+(kind==='sale'?'sale':'pay')} aria-label={title} onClick={()=>start(kind,'home')}>
          <span className="action-icon"><Icon/>{kind==='sale' && <CirclePlus className="cart-plus"/>}</span><span className="arrow"><ChevronRight/></span><b>{title}</b><small>{sub}</small></button>)}</div>
        {errorAlert || <><DailyNotice key={user!.id+':'+day} day={day} userId={String(user!.id)} scheduled={scheduled} balances={balances} select={selectClient}/>
        <MovementCard rows={rows} day={day} select={selectClient} all={()=>go('ledger')}/></>}
      </div>

    </>}
    {(page === 'home' || page === 'reports') && <dialog ref={logoutDialog} className="v3-logout-confirm" aria-labelledby="logout-question">
        <p id="logout-question">Quer sair do Caderninho?</p>
        <div className="v3-row">
          <button className="v3-primary" onClick={() => void logout()}>Sim, sair</button>
          <button autoFocus onClick={() => logoutDialog.current?.close()}>Não, ficar</button>
        </div>
      </dialog>}
    {(page === 'sale' || page === 'payment') && <GuidedTransaction key={page} kind={page} initialClient={origin === 'detail' ? person : undefined} onBack={() => go(origin)} onDone={message => { go('home'); setNotice(message); }}/>}
    {isReport(page) && <>{notice && <p role="alert">{notice}</p>}<Reports logout={()=>logoutDialog.current?.showModal()} page={page} go={go} rows={rows} day={day} sales={sales} scheduled={scheduled} balances={balances} select={selectClient} error={errorAlert}/></>}
    {page === 'clients' && <>{back('home')}<h1>Clientes</h1><p>Toque no nome da cliente.</p><ClientPicker onSelect={client=>{setDetailOrigin('clients');selected(client,'detail');}} onCreate={()=>{setDetailOrigin('clients');go('new');}}/></>}
    {(page === 'edit' || page === 'new') && <ClientEditor person={page === 'edit' ? person : undefined} onBack={() => go(page === 'edit' ? 'detail' : 'clients')} onSaved={client => { selected(client,'detail'); setNotice(page === 'new' ? 'Cliente cadastrada.' : 'Cadastro atualizado.'); }}/>}
    {page === 'detail' && person && <>{back(detailOrigin)}<ClientContact person={person} due={!dataError ? scheduled.find(s => s.clientId === person.id) : undefined} edit={() => go('edit')} refresh={refreshData}/>{notice && <div role="status" className="v3-success">{notice}</div>}{summary}
      <div className="v3-actions"><button onClick={() => start('sale','detail')}><ShoppingBag/> Nova venda</button><button onClick={() => start('payment','detail')}><HandCoins/> Recebimento</button></div>
      <button onClick={() => go('history')}>Histórico de compras</button><button onClick={() => go('statement')}>Extrato de pagamentos</button><button onClick={() => go('edit')}>Editar cadastro</button>
      {!dataError && movements.length > 0 && <><h3>Últimas compras</h3><div className="v3-card v3-recent">{movements.slice(0,3).map(row => <div className="v3-line" key={row.id}><span>{row.name}<small>{dateLabel(row.date)}</small>{row.note && <small>{row.note}</small>}</span><strong>{currency(row.value)}</strong></div>)}</div></>}</>}
    {(page === 'history' || page === 'statement') && person && <>{back('detail')}<h1>{page === 'history' ? 'Histórico de compras' : 'Extrato de pagamentos'}</h1><p>{person.fullName}</p>{summary}
      {!dataError && !movements.length && <p>Nenhum lançamento encontrado.</p>}
      {movements.map(row => <article className={'v3-card v3-entry' + (row.payment ? ' payment' : '')} key={row.id}><small>{dateLabel(row.date)} · {row.payment ? 'Pagamento' : 'Compra'}</small><div className="v3-line"><strong>{row.name}</strong><b>{row.payment && '+'}{currency(row.value)}</b></div>{row.note && <small>{row.note}</small>}</article>)}</>}
    {!designed && !['sale','payment'].includes(page) && errorAlert}
  </div>{!designed && tabs}</main>;
  return designed ? <div ref={reportLayout} className="report-layout">{surface}{tabs}</div> : surface;
}
