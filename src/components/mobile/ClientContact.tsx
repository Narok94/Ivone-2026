import React, { useState } from 'react';
import type { Client, Sale } from '../../types';
import { ApiError, apiFetch } from '../../lib/api';
import { formatCpf } from '../../lib/client-fields';
import { dueLabel } from '../../lib/due-dates';
import { validDate } from '../../lib/finance';

export function ClientContact({ person, due, edit, refresh }: {
  person:Client; due?:Sale; edit:() => void; refresh:() => Promise<unknown>;
}) {
  const [message,setMessage] = useState('');
  const [editing,setEditing] = useState(false);
  const [value,setValue] = useState('');
  const [busy,setBusy] = useState(false);
  const cpf = formatCpf(person.cpf);
  const phone = person.phone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
  const address = [[person.street,person.number].filter(Boolean).join(', '),
    [person.neighborhood,person.complement].filter(Boolean).join(' · '),
    [person.city,person.state,person.cep].filter(Boolean).join(' · ')].filter(Boolean).join('\n');

  async function copy(text:string, success:string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(success);
    } catch { setMessage('Selecione o texto para copiar.'); }
  }

  async function update(date:string|null) {
    if (!due || busy) return;
    setBusy(true); setMessage('');
    try {
      await apiFetch('/api/sales?id='+encodeURIComponent(due.id),{method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({clientId:person.id,expectedDate:due.dueDate,dueDate:date})});
      await refresh(); setEditing(false); setMessage(date ? 'Data atualizada.' : 'Data removida.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setEditing(false);
        await refresh().catch(() => {});
      }
      setMessage((error as Error).message);
    }
    finally { setBusy(false); }
  }

  return <>
    <div className="v3-profile"><span aria-hidden="true">{person.fullName[0]}</span><h1>{person.fullName}</h1></div>
    <div className="v3-card v3-contact">
      {person.phone && <div><span aria-hidden="true">📱</span><section><small>Telefone / WhatsApp</small><b>{phone}</b></section>
        <button aria-label="Copiar telefone" onClick={() => void copy(phone,'Telefone copiado.')}>Copiar</button></div>}
      {cpf && <div><span aria-hidden="true">🪪</span><section><small>CPF</small><b>{cpf}</b></section>
        <button aria-label="Copiar CPF" onClick={() => void copy(cpf,'CPF copiado.')}>Copiar</button></div>}
      {address && <div><span aria-hidden="true">🏠</span><section><small>Endereço</small><b>{address}</b></section>
        <button aria-label="Copiar endereço" onClick={() => void copy(address,'Endereço copiado.')}>Copiar</button></div>}
      {!person.street && <button className="v3-address-warning" onClick={edit}>⚠️ Falta o endereço dela ›</button>}
      {due?.dueDate && <div><span aria-hidden="true">🔔</span><section><small>Combinou pagar</small><b>{dueLabel(due.dueDate)}</b>
        {editing ? <><label>Nova data<input type="date" value={value} onChange={e => setValue(e.target.value)}/></label>
          <div className="v3-chips"><button disabled={busy || !validDate(value)} onClick={() => void update(value)}>Salvar data</button><button disabled={busy} onClick={() => void update(null)}>Remover data</button><button disabled={busy} onClick={() => setEditing(false)}>Cancelar</button></div></> :
          <button onClick={() => { setEditing(true); setValue(due.dueDate!); }}>Alterar data</button>}</section></div>}
    </div>
    {message && <p role="status">{message}</p>}
  </>;
}
