import React, { useLayoutEffect, useRef, useState } from 'react';
import { CircleCheck, Clock3, Coins } from 'lucide-react';
import type { Client } from '../../types';
import { useData } from '../../contexto/DataContext';
import { ApiError } from '../../lib/api';
import { brCents, cents, clientBalance, currency, decimal, lineTotal, MAX_CENTS, today, validDate, type FinancialOperation } from '../../lib/finance';
import { DuePicker } from './DuePicker';
import { dueLabel } from '../../lib/due-dates';
import { ClientEditor, ClientPicker } from './GuidedClients';

const blankItem = () => ({ name: '', quantity: 1, price: '', code: '' });
function money(input: string) {
  try { return brCents(input); } catch { return 0; }
}
function itemTotal(item: ReturnType<typeof blankItem>) {
  try { return lineTotal(item.quantity, money(item.price)); } catch { return 0; }
}
function installmentLabel(amount: number, count: number) {
  const base = Math.floor(amount / count), extra = amount % count;
  const groups = [];
  if (extra) groups.push(extra + ' × ' + currency(base + 1));
  if (count > extra) groups.push((count - extra) + ' × ' + currency(base));
  return groups.join(' + ');
}

export function GuidedTransaction({ kind, initialClient, onBack, onDone }: {
  kind: 'sale' | 'payment'; initialClient?: Client; onBack: () => void; onDone: (message: string) => void;
}) {
  const { sales, payments, commitOperation, dataError, refreshData, rememberClients } = useData();
  const sale = kind === 'sale', last = sale ? 5 : 3;
  const [step, setStep] = useState(initialClient ? 2 : 1);
  const [client, setClient] = useState(initialClient);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const [items, setItems] = useState([blankItem()]);
  const [index, setIndex] = useState(0);
  const [paid, setPaid] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  const [parts, setParts] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [note, setNote] = useState('');
  const [credit, setCredit] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<FinancialOperation | null>(null);
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => { heading.current?.focus(); heading.current?.closest('.v3-mobile')?.scrollTo(0,0); }, [step, creating]);
  const item = items[index];
  function edit(value: Partial<typeof item>) { setItems(items.map((old,i) => i === index ? { ...old, ...value } : old)); }
  const total = items.reduce((sum,i) => sum + itemTotal(i), 0);
  const balance = client ? clientBalance(sales, payments, client.id) : 0;
  const received = sale && paid === 'Pagou tudo' ? total : sale && paid === 'Ainda não pagou' ? 0 : money(amount);
  const excess = !sale && received > Math.max(0, balance);
  const count = Number(parts);
  const cardValid = Number.isSafeInteger(count) && count > 0 && count <= received;
  const methodText = received > 0 ? method === 'Cartão' && cardValid ? 'Cartão em ' + count + 'x · ' + installmentLabel(received, count) : method : '';
  const observation = [methodText, sale && note.trim()].filter(Boolean).join('\n');
  const validPayment = sale && paid === 'Ainda não pagou' || ((!sale || !!paid) && received > 0 && received <= MAX_CENTS && (!sale || paid !== 'Pagou uma parte' || received < total) && (!excess || credit) && !!method && (method !== 'Cartão' || cardValid));
  function select(person: Client) {
    if (client?.id !== person.id) { setCredit(false); if (!sale) setAmount(''); }
    setClient(person); setStep(2);
  }
  function back() {
    setNotice(''); setError('');
    if (step === 1) onBack();
    else setStep(step - 1);
  }
  const seenProducts = new Set<string>();
  const suggestions = sales.filter(s => {
    const key = JSON.stringify([s.productName, s.productCode]);
    if (seenProducts.has(key) || !s.productName.toLocaleLowerCase().includes(item.name.toLocaleLowerCase())) return false;
    seenProducts.add(key); return true;
  }).slice(0,6);
  async function confirm() {
    if (busy.current || !client || !validPayment || dataError) return;
    busy.current = true; setSaving(true); setError('');
    try {
      const operation: FinancialOperation = pending ?? { operationId: crypto.randomUUID(), confirmed: true, date: today(), clientId: client.id, kind,
        observation, ...(sale ? { dueDate: paid === 'Pagou tudo' ? null : dueDate || null, receivedCents: received, items: items.map(i => ({ productName: i.name.trim(), productCode: i.code, quantity: i.quantity, unitCents: money(i.price) })) } : { amountCents: received, allowCredit: excess && credit }) };
      setPending(operation);
      const result = await commitOperation(operation);
      onDone((sale ? 'Venda registrada' : 'Recebimento registrado') + ' para ' + client.fullName + '. ' + (result.balanceCents === 0 ? 'Tudo pago, nada devendo!' : (result.balanceCents < 0 ? 'Crédito' : 'Saldo devedor') + ': ' + currency(Math.abs(result.balanceCents)) + '.'));
    } catch (e) {
      if (e instanceof ApiError && [400,404,422].includes(e.status)) setPending(null);
      setError((e as Error).message);
    } finally { busy.current = false; setSaving(false); }
  }
  if (creating) return <ClientEditor onBack={() => setCreating(false)} onSaved={person => { rememberClients([person]); setCreating(false); select(person); setNotice('Cliente cadastrada.'); }}/>;
  const next = (disabled = false) => <footer className="v3-footer"><button className="v3-primary" disabled={disabled} onClick={() => { setNotice(''); setStep(step + 1); }}>Continuar ›</button>{disabled && <small>{step === last-1 && !paid && sale ? 'Toque em uma opção para continuar' : 'Complete os dados para continuar'}</small>}</footer>;
  const titles = sale ? ['Para quem é a venda?', 'O que ela comprou?', 'Quantas e quanto custa?', 'A cliente já pagou?', 'Está tudo certo?'] : ['Quem pagou?', 'Quanto você recebeu?', 'Está tudo certo?'];
  const itemList = <div className="v3-card"><h3>Produtos da venda</h3>{items.map((i,n) => <div className="v3-line" key={n}><span>{i.quantity} × {i.name} {i.code.trim() && <span className="v3-code">cód. {i.code.trim()}</span>} <small>{currency(money(i.price))} cada</small></span><strong>{currency(itemTotal(i))}</strong>
    {items.length > 1 && step === 3 && <button aria-label={'Corrigir ' + i.name} onClick={() => { setIndex(n); setStep(2); }}>Editar</button>}</div>)}<strong className={total ? "v3-item-total" : "v3-item-total is-clear"}>Total da venda · {currency(total)}{!total && <small>Informe o valor do produto</small>}</strong></div>;
  const paymentFields = <>
      {(!sale || paid === 'Pagou uma parte') && <><label className="v3-received-input">Valor recebido (R$)<input inputMode="decimal" value={amount} onChange={e => { setAmount(e.target.value); setCredit(false); }}/></label>{!sale && balance > 0 && <button onClick={() => setAmount(decimal(balance).replace('.',','))}>Pagou tudo · {currency(balance)}</button>}</>}
      {excess && <label><input type="checkbox" checked={credit} onChange={e => setCredit(e.target.checked)}/> Confirmo o excedente como crédito.</label>}
      {(!sale || paid && paid !== 'Ainda não pagou') && <><h3>Como ela pagou?</h3><div className="v3-row">{['Pix','Dinheiro','Cartão'].map(m => <button key={m} aria-pressed={method === m} onClick={() => setMethod(m)}>{m}</button>)}</div>
        {method === 'Cartão' && <><label className="v3-count-input">Em quantas vezes?<input inputMode="numeric" type="number" min="1" step="1" value={parts} onChange={e => setParts(e.target.value)}/></label><div className="v3-chips">{[1,2,3].map(n => <button key={n} aria-label={n + 'x'} aria-pressed={count === n} onClick={() => setParts(String(n))}>{n}x{sale && count === n && cardValid && ' · ' + installmentLabel(received,count)}</button>)}</div>{cardValid && (!sale || count > 3) && <p>{installmentLabel(received,count)}</p>}</>}
      </>}
      {sale && paid && paid !== 'Pagou tudo' && <DuePicker partial={paid === 'Pagou uma parte'} value={dueDate} onChange={setDueDate}/>}
    </>;
  return <>
    <header className={sale && step >= 4 ? 'v3-sale-heading' : undefined}><button className="v3-back" disabled={saving || !!pending} onClick={back}>‹ Voltar</button><span>Passo {step} de {last}</span></header>
    <div className="v3-progress" aria-hidden="true">{Array.from({length:last},(_,i) => <i key={i} className={i < step ? 'filled' : ''}/>)}</div>
    <small>{sale ? 'Nova venda' : 'Recebimento'}{step > 1 && ' · ' + client?.fullName}</small>
    <h1 tabIndex={-1} ref={heading}>{titles[step-1]}</h1>
    {notice && <p role="status">{notice}</p>}
    {step === 1 && <ClientPicker onSelect={select} onCreate={sale ? () => setCreating(true) : undefined}/>}
    {sale && step === 2 && <>
      <label>Nome do produto<input value={item.name} maxLength={300} onChange={e => edit({ name: e.target.value })}/></label>
      <label>Código do produto · opcional<input aria-describedby="product-code-help" maxLength={100} value={item.code} onChange={e => edit({ code: e.target.value })}/></label>
      <small id="product-code-help">Se tiver o código, anota aqui. Se não tiver, pode deixar vazio.</small>
      {suggestions.length > 0 && <><h3>Produtos já vendidos</h3><div className="v3-chips">{suggestions.map(s => <button key={s.id} onClick={() => edit({ name: s.productName, code: s.productCode, price: decimal(cents(s.unitPrice)).replace('.', ',') })}><span>{s.productName}<small>{s.productCode && 'cód. ' + s.productCode + ' · '}{currency(cents(s.unitPrice))}</small></span></button>)}</div></>}
      {items.length > 1 && <button onClick={() => { setItems(items.filter((_,i) => i !== index)); setIndex(0); setStep(3); }}>Remover este produto</button>}
      {next(!item.name.trim())}
    </>}
    {sale && step === 3 && <>
      <h3>{item.name}</h3><div className="v3-row"><button aria-label="Diminuir quantidade" disabled={item.quantity <= 1} onClick={() => edit({quantity:item.quantity-1})}>−</button><label>Quantidade<input type="number" inputMode="numeric" min="1" max="10000" value={item.quantity || ''} onChange={e => edit({quantity:Number(e.target.value)})}/></label><button aria-label="Aumentar quantidade" disabled={item.quantity >= 10000} onClick={() => edit({quantity:item.quantity+1})}>+</button></div>
      <label>Valor unitário (R$)<input inputMode="decimal" value={item.price} onChange={e => edit({price:e.target.value})}/></label>
      {itemList}<button disabled={!itemTotal(item) || items.length >= 50} onClick={() => { setIndex(items.length); setItems([...items,blankItem()]); setStep(2); }}>＋ Adicionar outro produto</button>
      {item.price && !itemTotal(item) && <p role="status">Confira a quantidade e o preço. Use um valor maior que zero, com até dois centavos decimais.</p>}
      {total > MAX_CENTS && <p role="status">O total da venda ultrapassa o limite permitido.</p>}
      {next(items.some(i => !itemTotal(i) || !i.name.trim()) || total > MAX_CENTS)}
    </>}
    {step === last-1 && <>
      <div className={'v3-card v3-amount' + (!sale && balance <= 0 ? ' is-clear' : '')}>{sale ? 'Total da venda' : balance < 0 ? 'Crédito da cliente' : 'Saldo devedor'}<strong className="v3-total">{dataError ? 'Indisponível' : currency(sale ? total : Math.abs(balance))}</strong>{!sale && !balance && !dataError && <b>Tudo pago, nada devendo!</b>}</div>
      {sale && [
        { label: 'Pagou tudo', detail: 'Recebi o valor inteiro', Icon: CircleCheck },
        { label: 'Pagou uma parte', detail: 'Recebi uma entrada', Icon: Coins },
        { label: 'Ainda não pagou', detail: 'Vai pagar depois', Icon: Clock3 }
      ].map(({label, detail, Icon}) => <React.Fragment key={label}><button className="v3-option" aria-label={label} aria-pressed={paid === label} onClick={() => { setPaid(label); if (label === 'Pagou tudo') setDueDate(''); }}><Icon/><span>{label}<small>{detail}</small></span></button>{paid === label && <div className="v3-payment-fields">{paymentFields}</div>}</React.Fragment>)}
      {!sale && paymentFields}
      {sale && paid === 'Pagou uma parte' && received >= total && <p role="status">Para receber o total, toque em “Pagou tudo”.</p>}
      {next(!validPayment || !!dataError || !!dueDate && !validDate(dueDate))}
    </>}
    {step === last && <>
      {sale && itemList}
      {sale ? <div className="v3-card v3-review">
        <div className="v3-line"><span>Recebido agora</span><strong>{currency(received)}</strong></div>
        {methodText && <span className="v3-review-method">{methodText}</span>}
        <div className="v3-line"><span>{total === received ? 'Venda paga' : 'Fica devendo'}</span><strong>{currency(total-received)}</strong></div>
        {dueDate && paid !== 'Pagou tudo' && <span className="v3-review-date">🔔 Combinado de pagar: {dueLabel(dueDate)}</span>}
      </div> : <div className="v3-card v3-receipt"><p>{client?.fullName}</p><p className="v3-paid">Recebido: <b>{currency(received)}</b></p>{methodText && <p>{methodText}</p>}
        <p className={balance <= received ? 'v3-paid' : 'v3-due'}>{balance-received < 0 ? 'Crédito após recebimento' : 'Saldo restante'}: <b>{currency(Math.abs(balance-received))}</b></p>{balance === received && <b className="v3-income">Tudo pago, nada devendo!</b>}</div>}
      {sale && <section className="v3-order-note"><label htmlFor="sale-note">📝 Quer anotar alguma coisa?</label><p>Se deixar vazio, segue normal. Fica guardado na ficha dela.</p>
        <textarea id="sale-note" rows={2} onFocus={e => e.currentTarget.scrollIntoView({block:'center'})} disabled={saving || !!pending} maxLength={2000 - (methodText ? methodText.length+1 : 0)} value={note} onChange={e => setNote(e.target.value)} placeholder="Ex.: entregar na sexta"/>
        {observation.length > 2000 && <small>Encurte a observação para caber com a forma de pagamento.</small>}
      </section>}
      {error && <p role="alert">{error}</p>}
      <footer className="v3-footer"><button className="v3-primary" disabled={saving || !!dataError || observation.length > 2000} onClick={confirm}>{saving ? 'Registrando…' : pending ? 'Verificar confirmação' : sale ? 'Confirmar venda' : 'Confirmar recebimento'}</button>
      <button disabled={saving || !!pending} onClick={back}>Corrigir alguma coisa</button></footer>
    </>}
    {dataError && <p role="alert">{dataError} <button onClick={() => void refreshData().catch(() => {})}>Atualizar registros</button></p>}
  </>;
}
