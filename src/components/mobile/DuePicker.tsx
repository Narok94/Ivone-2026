import React, { useState } from 'react';
import { afterDays, dueLabel } from '../../lib/due-dates';
import { today, validDate } from '../../lib/finance';

export function DuePicker({ partial, value, onChange }: {partial:boolean; value:string; onChange:(value:string) => void}) {
  const day = today();
  const [custom, setCustom] = useState(() => !!value && ![0,1,7].some(offset => afterDays(day,offset) === value));
  return <section className="v3-due-picker">
    <h3>🔔 Quando ela combinou de pagar{partial ? ' o resto' : ''}?</h3>
    <p>Assim o Caderninho te avisa no dia certo.</p>
    {validDate(value) && <small>{dueLabel(value)}</small>}
    <div className="v3-chips">{['Hoje','Amanhã','Daqui a 7 dias'].map((label, i) => {
      const date = afterDays(day,[0,1,7][i]);
      return <button key={label} aria-pressed={!custom && value === date} onClick={() => { setCustom(false); onChange(value === date && !custom ? '' : date); }}>{label}</button>;
    })}
    <button aria-pressed={custom} onClick={() => setCustom(true)}>Outra data</button></div>
    {custom && <label>Data combinada<input type="date" value={value} min="1900-01-01" max="2100-12-31" onChange={e => onChange(e.target.value)}/></label>}
  </section>;
}
