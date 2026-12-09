import React, { useEffect, useState } from 'react';
import { BookHeart, ShoppingBag, HandCoins, UsersRound, MessagesSquare, ReceiptText, ChevronRight } from 'lucide-react';
import { useData } from '../../contexto/DataContext';
import type { Client } from '../../types';
import { apiFetch } from '../../lib/api';
import { cents, clientBalance, currency, dateLabel } from '../../lib/finance';
import { pendingKey } from '../../lib/pending-operation';
import MobileCaderninho from './MobileCaderninho';
import { ClientEditor, ClientPicker } from './GuidedClients';
import { GuidedTransaction } from './GuidedTransaction';
import { FinancialSummary } from './FinancialSummary';
import './guided-mobile.css';

type Page = 'home' | 'sale' | 'payment' | 'clients' | 'extratos' | 'detail' | 'edit' | 'new' | 'history' | 'statement' | 'chat';
export default function MobileHome() {
  const { sales, payments, user, rememberClients, dataError, refreshData } = useData();
  const [page, setPage] = useState<Page>(() => location.hash === '#conversar' || [pendingKey(String(user!.id)), 'ivone_pending_client:' + user!.id, 'ivone_pending_restore:' + user!.id].some(k => sessionStorage.getItem(k)) ? 'chat' : 'home');
  const [person, setPerson] = useState<Client>();
  const [origin, setOrigin] = useState<Page>('home');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(false);
  const [statementOrigin, setStatementOrigin] = useState<Page>('detail');
  useEffect(() => {
    const change = () => setPage(location.hash === '#conversar' ? 'chat' : 'home');
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange',change);
  }, []);
  useEffect(() => { window.scrollTo(0,0); }, [page]);
  function go(target: Page) { setNotice(''); setPage(target); }
  function start(kind: 'sale' | 'payment', from: Page) { if (from === 'home') setPerson(undefined); setOrigin(from); go(kind); }
  function selected(client: Client, target: Page) { rememberClients([client]); setPerson(client); go(target); }
  const balance = person && clientBalance(sales,payments,person.id);
  const summary = <div className="v3-card">{(balance ?? 0) < 0 ? 'Crédito da cliente' : 'Saldo devedor'}<strong className="v3-total">{dataError ? 'Indisponível' : currency(Math.abs(balance ?? 0))}</strong></div>;
  const back = (target: Page) => <button className="v3-back" onClick={() => go(target)}>‹ Voltar</button>;
  if (page === 'chat') return <MobileCaderninho onHome={() => { history.replaceState(null,'',location.pathname + location.search); go('home'); }}/>;
  const movements = person && (page === 'history' || page === 'statement') ? [
    ...sales.filter(s => s.clientId === person.id).map(s => ({id:'s'+s.id, date:s.saleDate, name:s.quantity + ' × ' + s.productName, value:cents(s.total), note:s.observation, payment:false})),
    ...(page === 'statement' ? payments.filter(p => p.clientId === person.id).map(p => ({id:'p'+p.id,date:p.paymentDate,name:'Recebimento',value:cents(p.amount),note:p.observation,payment:true})) : [])
  ].sort((a,b) => b.date.localeCompare(a.date)) : [];
  return <main className="v3-mobile" inert={modal || undefined}><div className="v3-sheet">
    {page === 'home' && <>
      <header className="v3-brand"><span>Passione Beleza</span><span><BookHeart size={20}/> Caderninho</span></header>
      <h1>Olá, Ivone! <span aria-hidden="true">🌸</span></h1><p>O que vamos fazer hoje?</p>
      {notice && <div role="status" className="v3-success">{notice}</div>}
      <FinancialSummary home revision={0} canSelect onModalChange={setModal} onSelect={async id => {
        const [client] = await (await apiFetch('/api/clients?id='+encodeURIComponent(id))).json();
        if (!client) throw new Error('Cliente não encontrada.');
        selected(client,'detail');
      }}/>
      <div className="v3-actions">
        <button className="v3-primary" onClick={() => start('sale','home')}><ShoppingBag/> Nova venda</button>
        <button onClick={() => start('payment','home')}><HandCoins/> Recebimento</button>
        <button onClick={() => go('clients')}><UsersRound/> Clientes</button>
        <button onClick={() => { location.hash = 'conversar'; }}><MessagesSquare/> Conversar com o Caderninho</button>
      </div><button onClick={() => go('extratos')}><ReceiptText/> Extratos <ChevronRight className="v3-arrow"/></button>
    </>}
    {(page === 'sale' || page === 'payment') && <GuidedTransaction key={page} kind={page} initialClient={origin === 'detail' ? person : undefined} onBack={() => go(origin)} onDone={message => { go('home'); setNotice(message); }}/>}
    {(page === 'clients' || page === 'extratos') && <>{back('home')}<h1>{page === 'clients' ? 'Clientes' : 'Extratos'}</h1><p>Toque no nome da cliente.</p><ClientPicker onSelect={client => { setStatementOrigin('extratos'); selected(client,page === 'clients' ? 'detail' : 'statement'); }} onCreate={page === 'clients' ? () => go('new') : undefined}/></>}
    {(page === 'edit' || page === 'new') && <ClientEditor person={page === 'edit' ? person : undefined} onBack={() => go(page === 'edit' ? 'detail' : 'clients')} onSaved={client => { selected(client,'detail'); setNotice(page === 'new' ? 'Cliente cadastrada.' : 'Cadastro atualizado.'); }}/>}
    {page === 'detail' && person && <>{back('clients')}<h1>{person.fullName}</h1>{person.phone && <p>{person.phone}</p>}{notice && <div role="status" className="v3-success">{notice}</div>}{summary}
      <button onClick={() => start('sale','detail')}><ShoppingBag/> Nova venda</button><button onClick={() => start('payment','detail')}><HandCoins/> Recebimento</button>
      <button onClick={() => go('history')}>Histórico de compras</button><button onClick={() => { setStatementOrigin('detail'); go('statement'); }}>Extrato de pagamentos</button><button onClick={() => go('edit')}>Editar cadastro</button></>}
    {(page === 'history' || page === 'statement') && person && <>{back(page === 'statement' ? statementOrigin : 'detail')}<h1>{page === 'history' ? 'Histórico de compras' : 'Extrato de pagamentos'}</h1><p>{person.fullName}</p>{summary}
      {!dataError && !movements.length && <p>Nenhum lançamento encontrado.</p>}
      {movements.map(row => <article className="v3-card" key={row.id}><small>{dateLabel(row.date)} · {row.payment ? 'Pagamento' : 'Compra'}</small><div className="v3-line"><strong>{row.name}</strong><b>{currency(row.value)}</b></div>{row.note && <small>{row.note}</small>}</article>)}</>}
    {dataError && !['sale','payment'].includes(page) && <p role="alert">{dataError}<button onClick={() => void refreshData().catch(() => {})}>Atualizar</button></p>}
  </div></main>;
}
