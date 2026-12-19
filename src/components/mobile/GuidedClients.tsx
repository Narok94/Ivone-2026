import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, Search, UserRoundPlus } from 'lucide-react';
import type { Client } from '../../types';
import { useData } from '../../contexto/DataContext';
import { clientBalance, currency } from '../../lib/finance';
import { apiFetch } from '../../lib/api';
import { maskedInput } from '../client-mask';
import { fieldValue, formatCpf, formatPhone, formatCep } from '../../lib/client-fields';

export function ClientPicker({ onSelect, onCreate }: { onSelect: (person: Client) => void; onCreate?: () => void }) {
  const { sales, payments, dataError } = useData();
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<{ clients: Client[]; hasMore: boolean } | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setPage(null); setError('');
    const name = query.trim();
    if (name.length === 1) return;
    const timer = setTimeout(async () => {
      try {
        const filter = name ? 'q=' + encodeURIComponent(name) : 'mode=list';
        const result = await (await apiFetch('/api/clients?' + filter + '&offset=' + offset, { signal: abort.signal })).json();
        if (!abort.signal.aborted) setPage(result);
      } catch (e) { if (!abort.signal.aborted) setError((e as Error).message); }
    }, name ? 180 : 0);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query, offset, retry]);
  return <>
    <label className="v3-search"><Search size={20}/><input aria-label="Buscar pelo nome" type="search" placeholder="Buscar pelo nome…" maxLength={300} value={query} onChange={e => { setQuery(e.target.value); setOffset(0); }}/></label>
    {onCreate && <button onClick={onCreate}><UserRoundPlus/> Cliente nova</button>}
    {error ? <p role="alert">{error} <button onClick={() => setRetry(n => n + 1)}>Tentar novamente</button></p> :
      query.trim().length === 1 ? <p>Digite mais uma letra para buscar.</p> : !page ? <p role="status">Buscando clientes…</p> : !page.clients.length && <p>Nenhuma cliente encontrada.</p>}
    {page?.clients.map(person => {
      const balance = clientBalance(sales, payments, person.id);
      return <button key={person.id} onClick={() => onSelect(person)}><span className="v3-avatar">{person.fullName.slice(0,1)}</span><span>{person.fullName}{person.phone && <small>{person.phone}</small>}</span>{!dataError && <small className={balance > 0 ? "v3-client-due" : "v3-client-clear"}>{balance > 0 ? currency(balance) : balance === 0 ? "Tudo pago" : "Crédito"}</small>}<ChevronRight size={16}/></button>;
    })}
    <div className="v3-row">{offset > 0 && <button onClick={() => setOffset(offset - 8)}>Anterior</button>}{page?.hasMore && <button onClick={() => setOffset(offset + 8)}>Mais clientes</button>}</div>
  </>;
}

export function ClientEditor({ person, onBack, onSaved }: { person?: Client; onBack: () => void; onSaved: (person: Client) => void }) {
  const [name, setName] = useState(person?.fullName ?? '');
  const [phone, setPhone] = useState(person?.phone ?? '');
  const [cpf, setCpf] = useState(person?.cpf ?? '');
  const [cep, setCep] = useState(person?.cep ?? '');
  const [address, setAddress] = useState({ street:person?.street ?? '', number:person?.number ?? '', neighborhood:person?.neighborhood ?? '', complement:person?.complement ?? '' });
  const addressKeys = ['street','number','neighborhood','complement'] as const;
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState('');
  const changes: Partial<Pick<Client, 'fullName' | 'phone' | 'cpf' | 'cep' | keyof typeof address>> = {};
  if (name.trim() !== person?.fullName) changes.fullName = name.trim();
  if (formatPhone(phone) !== formatPhone(person?.phone ?? '')) changes.phone = phone.trim();
  if (formatCep(cep) !== formatCep(person?.cep ?? '')) changes.cep = cep;
  if (formatCpf(cpf) !== formatCpf(person?.cpf ?? '')) changes.cpf = cpf.replace(/\D/g, '');
  for (const key of addressKeys) if (address[key].trim() !== (person?.[key] ?? '')) changes[key] = address[key].trim();
  function addressField(key: keyof typeof address, label:string) {
    return <label>{label}<input maxLength={1000} value={address[key]} onChange={e => setAddress({...address,[key]:e.target.value})}/></label>;
  }
  function check() {
    try {
      if (changes.fullName !== undefined) fieldValue('fullName', changes.fullName);
      fieldValue('cpf',cpf);
      fieldValue('cep',cep);
      if (changes.phone !== undefined) fieldValue('phone', changes.phone);
      for (const key of addressKeys) fieldValue(key, address[key]);
      setError(''); setReview(true);
    } catch (e) { setError((e as Error).message); }
  }
  async function save() {
    if (busy.current) return;
    busy.current = true; setSaving(true); setError('');
    try {
      const body = person ? { changes, expected: Object.fromEntries(Object.keys(changes).map(key => [key, person[key as keyof Client]])), confirmed: true }
        : { fullName: name.trim(), phone: phone.trim(), cep, cpf: cpf.replace(/\D/g, ''), ...Object.fromEntries(addressKeys.map(key => [key, address[key].trim()])), conversational: true, confirmed: true };
      const saved = await (await apiFetch('/api/clients' + (person ? '?id=' + person.id : ''), { method: person ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
      onSaved(saved);
    } catch (e) { setError((e as Error).message); }
    finally { busy.current = false; setSaving(false); }
  }
  return <>
    <button className="v3-back" disabled={saving} onClick={() => review ? setReview(false) : onBack()}>‹ Voltar</button>
    <h1>{review ? 'Confira o cadastro' : person ? 'Editar cliente' : 'Nova cliente'}</h1>
    {review ? <div className="v3-card"><strong>{name}</strong><p>{formatPhone(phone) || 'Sem telefone informado'}</p>{cpf && <p>CPF · {formatCpf(cpf)}</p>}{cep && <p>CEP · {formatCep(cep)}</p>}<p>{addressKeys.map(key => address[key]).filter(Boolean).join(' · ')}</p></div> : <>
      <p>Preencha com calma. O endereço ajuda na cobrança. 🌸</p>
      <label>Nome completo<input autoComplete="name" value={name} maxLength={300} onChange={e => setName(e.target.value)}/></label>
      <label>Telefone (opcional)<input type="tel" autoComplete="tel" {...maskedInput('phone',phone,setPhone)}/></label>
      <label>CPF (opcional)<input aria-describedby="cpf-help" {...maskedInput('cpf',cpf,value=>{setCpf(value);setError('');})}/></label>
      <small id="cpf-help">Ajuda na cobrança, se ela quiser passar.</small>
      <div className="v3-street">{addressField('street','Rua')}{addressField('number','Número')}</div>
      {addressField('neighborhood','Bairro')}{addressField('complement','Referência (se quiser)')}
      <label>CEP (opcional)<input autoComplete="postal-code" {...maskedInput('cep',cep,value=>{setCep(value);setError('');})}/></label>
    </>}
    {error && <p role="alert">{error}</p>}
    <footer className="v3-footer"><button className="v3-primary" disabled={saving || !name.trim() || !Object.keys(changes).length} onClick={review ? save : check}>{saving ? 'Salvando…' : review ? 'Confirmar cadastro' : 'Revisar cadastro'}</button>{!name.trim() && <small>Digite o nome para continuar</small>}</footer>
  </>;
}
