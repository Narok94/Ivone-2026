import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  const { sales, payments, user, getClientById, rememberClients, dataError, refreshData } = useData();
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

  function go(target: Page) { setNotice(''); setPage(target); }
  function start(kind: 'sale' | 'payment', from: Page) { if (from === 'home') setPerson(undefined); setOrigin(from); go(kind); }
  function selected(client: Client, target: Page) { rememberClients([client]); setPerson(client); go(target); }
  const viewport = useRef<HTMLElement>(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view || page === 'chat') return;
    const resize = () => {
      viewport.current?.style.setProperty('--visible-height', view.height + 'px');
      viewport.current?.style.setProperty('--visible-top', view.offsetTop + 'px');
    };
    const resizeForKeyboard = () => {
      resize();
      const field = document.activeElement;
      if (field instanceof HTMLInputElement && viewport.current?.contains(field)) {
        field.scrollIntoView({ block: 'nearest' });
      }
    };
    resize();
    view.addEventListener('resize', resizeForKeyboard);
    view.addEventListener('scroll', resize);
    return () => { view.removeEventListener('resize', resizeForKeyboard); view.removeEventListener('scroll', resize); };
  }, [page]);
  useEffect(() => { viewport.current?.scrollTo(0, 0); }, [page]);
  const { recent, debtorCount } = useMemo(() => {
    const balances = new Map<string, number>();
    const entries = [
      ...sales.map(s => ({ id: 's'+s.id, client: s.clientId, name: s.clientName, date: s.saleDate, label: s.productName, amount: cents(s.total), payment: false })),
      ...payments.map(p => ({ id: 'p'+p.id, client: p.clientId, name: p.clientName, date: p.paymentDate, label: 'Recebimento', amount: cents(p.amount), payment: true }))
    ];
    for (const row of entries) balances.set(row.client, (balances.get(row.client) ?? 0) + (row.payment ? -row.amount : row.amount));
    return { recent: entries.sort((a,b) => b.date.localeCompare(a.date)).slice(0,3), debtorCount: [...balances.values()].filter(value => value > 0).length };
  }, [sales, payments]);
  const balance = person && clientBalance(sales,payments,person.id);
  const summary = <div className={'v3-card' + (!dataError && balance === 0 ? ' is-clear' : '')}>{(balance ?? 0) < 0 ? 'Crédito da cliente' : balance === 0 && !dataError ? 'Saldo da cliente' : 'Saldo devedor'}<strong className="v3-total">{dataError ? 'Indisponível' : currency(Math.abs(balance ?? 0))}</strong>{!dataError && balance === 0 && <b>Tudo pago, nada devendo!</b>}</div>;
  const back = (target: Page) => <button className="v3-back" onClick={() => go(target)}>‹ Voltar</button>;
  if (page === 'chat') return <MobileCaderninho onHome={() => { history.replaceState(null,'',location.pathname + location.search); go('home'); }}/>;
  const movements = person && (page === 'detail' || page === 'history' || page === 'statement') ? [
    ...sales.filter(s => s.clientId === person.id).map(s => ({id:'s'+s.id, date:s.saleDate, name:s.quantity + ' × ' + s.productName, value:cents(s.total), note: /^(Pix|Dinheiro|Cartão(?: em .*)?)$/i.test(s.observation.trim()) ? '' : s.observation, payment:false})),
    ...(page === 'statement' ? payments.filter(p => p.clientId === person.id).map(p => ({id:'p'+p.id,date:p.paymentDate,name:'Recebimento',value:cents(p.amount),note:p.observation,payment:true})) : [])
  ].sort((a,b) => b.date.localeCompare(a.date)) : [];
  return <main ref={viewport} className="v3-mobile" inert={modal || undefined}><div className="v3-sheet">
    {page === 'home' && <>
      <section className="v3-hero"><header className="v3-brand"><span>Passione Beleza</span><span><BookHeart size={20}/> Caderninho</span></header>
      <h1>Olá, Ivone! <span aria-hidden="true">🌸</span></h1><p>O que vamos fazer hoje?</p><time>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' }).format(new Date())}</time></section>
      <FinancialSummary home debtorCount={dataError ? undefined : debtorCount} revision={0} canSelect onModalChange={setModal} onSelect={async id => {
        const [client] = await (await apiFetch('/api/clients?id='+encodeURIComponent(id))).json();
        if (!client) throw new Error('Cliente não encontrada.');
        selected(client,'detail');
      }}/>
      {notice && <div role="status" className="v3-success">{notice}</div>}
      <div className="v3-actions">
        <button aria-label="Nova venda" onClick={() => start('sale','home')}><ShoppingBag/><b>Nova venda</b><small>Anotar uma compra</small></button>
        <button aria-label="Recebimento" onClick={() => start('payment','home')}><HandCoins/><b>Recebimento</b><small>Anotar um pagamento</small></button>
      </div>
      <nav className="v3-menu">
        <button aria-label="Clientes" onClick={() => go('clients')}><UsersRound/><span>Clientes<small>Ver fichas e cadastros</small></span><ChevronRight/></button>
        <button aria-label="Conversar com o Caderninho" onClick={() => { location.hash = 'conversar'; }}><MessagesSquare/><span>Conversar com o Caderninho<small>Perguntar ou anotar por mensagem</small></span><ChevronRight/></button>
        <button aria-label="Extratos" onClick={() => go('extratos')}><ReceiptText/><span>Extratos<small>Consultar compras e pagamentos</small></span><ChevronRight/></button>
      </nav>
      <h3>Últimas movimentações</h3>
      {!dataError && <div className="v3-card v3-recent">{recent.length ? recent.map(row => {
        const name = row.name || getClientById(row.client)?.fullName || (row.payment ? 'Pagamento' : 'Compra');
        return <div className="v3-movement" key={row.id}>
          <span aria-hidden="true" className={'v3-avatar' + (row.payment ? ' is-clear' : '')}>{name.slice(0,1)}</span>
          <span><b>{name}</b><small>{dateLabel(row.date)} · {row.label}</small></span>
          <strong className={row.payment ? 'v3-income' : ''}>{row.payment && '+'}{currency(row.amount)}</strong>
        </div>;
      }) : <p>Nenhuma movimentação ainda.</p>}</div>}
    </>}
    {(page === 'sale' || page === 'payment') && <GuidedTransaction key={page} kind={page} initialClient={origin === 'detail' ? person : undefined} onBack={() => go(origin)} onDone={message => { go('home'); setNotice(message); }}/>}
    {(page === 'clients' || page === 'extratos') && <>{back('home')}<h1>{page === 'clients' ? 'Clientes' : 'Extratos'}</h1><p>Toque no nome da cliente.</p><ClientPicker onSelect={client => { setStatementOrigin('extratos'); selected(client,page === 'clients' ? 'detail' : 'statement'); }} onCreate={page === 'clients' ? () => go('new') : undefined}/></>}
    {(page === 'edit' || page === 'new') && <ClientEditor person={page === 'edit' ? person : undefined} onBack={() => go(page === 'edit' ? 'detail' : 'clients')} onSaved={client => { selected(client,'detail'); setNotice(page === 'new' ? 'Cliente cadastrada.' : 'Cadastro atualizado.'); }}/>}
    {page === 'detail' && person && <>{back('clients')}<h1>{person.fullName}</h1>{person.phone && <p>{person.phone}</p>}{notice && <div role="status" className="v3-success">{notice}</div>}{summary}
      <div className="v3-actions"><button onClick={() => start('sale','detail')}><ShoppingBag/> Nova venda</button><button onClick={() => start('payment','detail')}><HandCoins/> Recebimento</button></div>
      <button onClick={() => go('history')}>Histórico de compras</button><button onClick={() => { setStatementOrigin('detail'); go('statement'); }}>Extrato de pagamentos</button><button onClick={() => go('edit')}>Editar cadastro</button>
      {!dataError && movements.length > 0 && <><h3>Últimas compras</h3><div className="v3-card v3-recent">{movements.slice(0,3).map(row => <div className="v3-line" key={row.id}><span>{row.name}<small>{dateLabel(row.date)}</small></span><strong>{currency(row.value)}</strong></div>)}</div></>}</>}
    {(page === 'history' || page === 'statement') && person && <>{back(page === 'statement' ? statementOrigin : 'detail')}<h1>{page === 'history' ? 'Histórico de compras' : 'Extrato de pagamentos'}</h1><p>{person.fullName}</p>{summary}
      {!dataError && !movements.length && <p>Nenhum lançamento encontrado.</p>}
      {movements.map(row => <article className={'v3-card v3-entry' + (row.payment ? ' payment' : '')} key={row.id}><small>{dateLabel(row.date)} · {row.payment ? 'Pagamento' : 'Compra'}</small><div className="v3-line"><strong>{row.name}</strong><b>{row.payment && '+'}{currency(row.value)}</b></div>{row.note && <small>{row.note}</small>}</article>)}</>}
    {dataError && !['sale','payment'].includes(page) && <p role="alert">{dataError}<button onClick={() => void refreshData().catch(() => {})}>Atualizar</button></p>}
  </div></main>;
}
