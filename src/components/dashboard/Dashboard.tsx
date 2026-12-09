import { ChevronRight, Coins, UserRound, Trophy } from 'lucide-react';
import { useData } from '../../contexto/DataContext';
import { cents, currency, dateLabel, sumMoney } from '../../lib/finance';
import type { View } from '../../types';
import { HeaderSummary } from '../layout/HeaderSummary';
import { BarChartIcon, ClockIcon, CreditCardIcon, ShoppingCartIcon, UsersIcon } from '../ui/Icons';

type Rank = { key: string; name: string; value: number };

function addToRank(entries: Map<string, Rank>, key: string, name: string, increment: number) {
    const row = entries.get(key);
    if (row) row.value += increment;
    else entries.set(key, { key, name, value: increment });
}

function Ranking({ entries, products }: { entries: Map<string, Rank>; products?: boolean }) {
    const sorted = [...entries.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'pt-BR')).slice(0, 3);
    const Icon = products ? Trophy : UsersIcon;
    return <section className="iv-panel">
        <h2><Icon />{products ? 'Top 3 produtos mais vendidos' : 'Top 3 maiores compradores'}</h2>
        {sorted.length ? <ol>{sorted.map(({ key, name, value }, i) => (
            <li key={key}><span className="iv-medal" aria-label={`${i + 1}º lugar`}>{i + 1}</span>
                <span>{name}</span><strong>{products ? `${value} ${value === 1 ? 'unidade' : 'unidades'}` : currency(value)}</strong>
            </li>
        ))}</ol> : <p className="iv-empty">O ranking aparecerá aqui quando houver vendas.</p>}
    </section>;
}

export function Dashboard({ onNavigate }: { onNavigate: (view: View) => void }) {
    const { sales, payments, clientBalances, clients, dataError, refreshData } = useData();
    if (dataError) return <div role="alert">{dataError} <button onClick={() => void refreshData().catch(() => {})}>Tentar novamente</button></div>;

    const sold = sumMoney(sales.map(s => s.total));
    const received = sumMoney(payments.map(p => p.amount));
    const pending = sumMoney([...clientBalances.values()].filter(balance => balance > 0));
    const names = new Map(clients.map(c => [c.id, c.fullName]));
    const buyers = new Map<string, Rank>();
    const products = new Map<string, Rank>();
    for (const sale of sales) {
        const name = sale.productName.trim();
        const key = sale.productCode?.trim() ? 'code:' + sale.productCode.trim() : 'name:' + name.toLocaleLowerCase('pt-BR');
        addToRank(products, key, name, sale.quantity);
        addToRank(buyers, sale.clientId, names.get(sale.clientId) || sale.clientName || 'Nome indisponível', cents(sale.total));
    }
    const recent = [...sales].sort((a, b) => b.saleDate.localeCompare(a.saleDate)).slice(0, 3);
    const shortcuts = [
        { view: 'clients', label: 'Meus clientes', icon: UsersIcon },
        { view: 'pending_payments', label: 'Quem está devendo', icon: Coins },
        { view: 'reports', label: 'Relatórios', icon: BarChartIcon },
    ] as const;
    return <div className="iv-overview">
        <HeaderSummary setActiveView={onNavigate} sold={sold} received={received} pending={pending} />
        <section aria-label="Atalhos principais" className="iv-shortcuts">
            {shortcuts.map(({ view, label, icon: Icon }) => <button key={view} onClick={() => onNavigate(view)}>
                <Icon />{label}<ChevronRight />
            </button>)}
        </section>
        <div>
            <div className="iv-period"><span>Histórico completo</span></div>
            <div className="iv-panels">
                <section className="iv-panel">
                    <header><h2><ClockIcon />Últimas vendas</h2><button onClick={() => onNavigate('sales_view')}>Ver todas →</button></header>
                    {recent.length ? <ul>{recent.map(s => <li key={s.id}>
                        <span className="iv-person"><UserRound /></span><span>{names.get(s.clientId) || s.clientName || 'Nome indisponível'}<small>{dateLabel(s.saleDate.split('T')[0])}</small></span>
                        <strong>{currency(cents(s.total))}</strong>
                    </li>)}</ul> : <p className="iv-empty">Sua próxima venda aparecerá aqui.</p>}
                </section>
                <Ranking entries={products} products />
                <Ranking entries={buyers} />
            </div>
        </div>
        <div className="iv-secondary">
            <button onClick={() => onNavigate('add_sale')}><ShoppingCartIcon />Nova Venda</button>
            <button onClick={() => onNavigate('add_payment')}><CreditCardIcon />Receber Pagamento</button>
        </div>
    </div>;
}
