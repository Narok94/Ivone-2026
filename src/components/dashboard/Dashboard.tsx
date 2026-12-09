import { ArrowRight, Check, List } from 'lucide-react';
import { useData } from '../../contexto/DataContext';
import { cents, currency, dateLabel, sumMoney } from '../../lib/finance';
import type { View } from '../../types';
import { HeaderSummary } from '../layout/HeaderSummary';
import { BarChartIcon, CreditCardIcon, ShoppingCartIcon } from '../ui/Icons';

const money = (value: number) => currency(cents(value));
const percent = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';

export function Dashboard({ onNavigate }: { onNavigate: (view: View) => void }) {
    const { clients, sales, payments, clientBalances, getClientById, dataError, refreshData } = useData();
    if (dataError) return <div role="alert">{dataError} <button onClick={() => void refreshData().catch(() => {})}>Tentar novamente</button></div>;

    const sold = sumMoney(sales.map(s => s.total));
    const received = sumMoney(payments.map(p => p.amount));
    const pending = sumMoney([...clientBalances.values()].filter(balance => balance > 0));
    const total = received + pending;
    const share = total ? received / total * 100 : 0;
    const recent = [
        ...sales.map(s => ({ id: s.id, clientId: s.clientId, name: s.clientName, date: s.saleDate, amount: s.total, payment: false })),
        ...payments.map(p => ({ id: p.id, clientId: p.clientId, name: p.clientName, date: p.paymentDate, amount: p.amount, payment: true })),
    ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);

    return <div className="iv-overview">
        <HeaderSummary setActiveView={onNavigate} clients={clients.length} sold={sold} received={received} pending={pending} />
        <section className="iv-actions" aria-label="Ações rápidas">
            <button onClick={() => onNavigate('add_sale')}><ShoppingCartIcon />Nova Venda</button>
            <button onClick={() => onNavigate('add_payment')}><CreditCardIcon />Receber Pagamento</button>
        </section>
        <div className="iv-panels">
            <section className="iv-panel">
                <header><h2><List />Movimentações Recentes</h2><button onClick={() => onNavigate('history')}>Ver todas <ArrowRight /></button></header>
                {recent.length ? <ul>{recent.map(tx => {
                    const name = getClientById(tx.clientId)?.fullName || tx.name;
                    return <li key={String(tx.payment) + tx.id} className={tx.payment ? 'iv-receipt' : ''}>
                        <span className="iv-symbol">{tx.payment ? <Check /> : <ShoppingCartIcon />}</span>
                        <span>{tx.payment ? 'Recebimento' : 'Venda'}{name && ' — ' + name}<small>{dateLabel(tx.date.split('T')[0])}</small></span>
                        <strong>{money(tx.amount)}</strong>
                    </li>;
                })}</ul> : <p className="iv-empty">Nenhuma venda ou recebimento registrado.</p>}
            </section>
            <section className="iv-panel">
                <header><h2><BarChartIcon />Resumo Financeiro</h2></header>
                <div className="iv-breakdown">
                    <div className="iv-ring" aria-hidden="true" style={{ background: total ? `conic-gradient(#32b766 0 ${share}%, #f58ca9 ${share}% 100%)` : undefined }}>
                        <div><strong>{total ? percent(share) : '—'}</strong>Recebido</div>
                    </div>
                    <dl>{[{ label: 'Recebido', amount: received, portion: share }, { label: 'A Receber', amount: pending, portion: 100 - share }].map(item => (
                        <div key={item.label}><dt>{item.label}</dt><dd><b>{money(item.amount)}</b><span>{total ? percent(item.portion) : '—'}</span></dd></div>
                    ))}</dl>
                </div>
            </section>
        </div>
    </div>;
}
