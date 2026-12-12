import React, { useEffect, useRef, useState } from 'react';
import { BookHeart, Delete, Flower2 } from 'lucide-react';
import { useData } from '../../contexto/DataContext';
import './mobile-pin-login.css';

const retryKey = 'ivone_login_retry_at';

export function MobilePinLogin() {
  const { login } = useData();
  const [pin, setPin] = useState('');
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState('');
  const [wrong, setWrong] = useState(false);
  const [deadline, setDeadline] = useState(() => Number(sessionStorage.getItem(retryKey)) || 0);
  const [now, setNow] = useState(Date.now);
  const minutes = Math.max(0, Math.ceil((deadline - now) / 60000));

  useEffect(() => {
    if (!deadline) return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (time >= deadline) {
        sessionStorage.removeItem(retryKey);
        setDeadline(0);
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [deadline]);

  async function press(key: string) {
    if (submitting.current || minutes) return;
    setError('');
    setWrong(false);
    const next = key === 'apagar' ? pin.slice(0, -1) : pin + key;
    setPin(next);
    if (next.length !== 4) return;
    submitting.current = true;
    setPending(true);
    try {
      const result = await login(next);
      if (result.success) return;
      setPin('');
      if (result.status === 429 && result.retryAfter && /^\d+$/.test(result.retryAfter)) {
        const time = Date.now();
        const until = time + Number(result.retryAfter) * 1000;
        sessionStorage.setItem(retryKey, String(until));
        setNow(time);
        setDeadline(until);
      } else if (result.status === 401) {
        setWrong(true);
        setError('PIN errado. Tente de novo, sem pressa.');
      } else {
        setError(result.status === 429 ? 'Muitas tentativas. Aguarde um pouco para tentar de novo.' :
          result.status === 403 ? 'Atualize a página e tente de novo.' :
          'Não consegui entrar agora. Tente novamente em instantes.');
      }
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return <main className="pin-login">
    <div className="pin-login-content">
      <header className="pin-welcome">
        <div className="pin-brand"><span>Passione Beleza</span><span><BookHeart size={16}/> Caderninho</span></div>
        <div className="pin-divider" aria-hidden="true"><Flower2 size={18}/></div>
        <h1>Olá, Ivone! <span aria-hidden="true">🌸</span></h1>
        <p>Que bom te ver por aqui.</p>
      </header>
      <section className="pin-panel" aria-labelledby="pin-title">
        <h2 id="pin-title">Digite seu PIN para entrar</h2>
        <div className="pin-dots" data-wrong={wrong || undefined} role="img" aria-label={pin.length + ' de 4 números digitados'}>
          {[0,1,2,3].map(i => <span key={i} data-filled={i < pin.length || undefined}/>)}
        </div>
        <div className="pin-feedback" role="status" aria-live="polite">
          {minutes > 0 ? <p className="pin-lockout">Muitas tentativas. Espere {minutes} {minutes === 1 ? 'minuto' : 'minutos'} e tente de novo. 🌸</p> :
            <p className={error ? 'pin-error' : undefined}>{error || (pending ? 'Conferindo seu PIN…' : 'Toque nos números do seu PIN')}</p>}
        </div>
        <fieldset className="pin-pad" disabled={pending || minutes > 0} aria-label="Teclado do PIN" aria-busy={pending}>
          {['1','2','3','4','5','6','7','8','9','0','apagar'].map(key =>
            <button key={key} type="button" aria-label={key === 'apagar' ? 'Apagar último número' : key}
              onClick={() => void press(key)}>{key === 'apagar' ? <Delete size={27}/> : key}</button>)}
        </fieldset>
      </section>
      <footer>Passione Beleza · Caderninho</footer>
    </div>
  </main>;
}
