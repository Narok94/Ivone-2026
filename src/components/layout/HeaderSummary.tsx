import { Tag } from 'lucide-react';
import { ClockIcon, UsersIcon, WalletIcon } from '../ui/Icons';
import type { View } from '../../types';
import { cents, currency } from '../../lib/finance';

interface Props {
    setActiveView: (view: View) => void;
    clients: number;
    sold: number;
    received: number;
    pending: number;
}

export function HeaderSummary({ setActiveView, clients, sold, received, pending }: Props) {
    const cards = [
        { label: 'Clientes', icon: UsersIcon, value: clients, view: 'clients' },
        { label: 'Total Vendido', icon: Tag, value: currency(cents(sold)), view: 'sales_view' },
        { label: 'Recebido', icon: WalletIcon, value: currency(cents(received)), view: 'all_payments' },
        { label: 'A Receber', icon: ClockIcon, value: currency(cents(pending)), view: 'pending_payments' },
    ] as const;
    return <section className="iv-metrics" aria-label="Indicadores financeiros">
        {cards.map(({ label, icon: Icon, value, view }) => (
            <button key={view} onClick={() => setActiveView(view)}>
                <span className="iv-symbol"><Icon /></span>
                <span>{label}<strong>{value}</strong></span>
            </button>
        ))}
    </section>;
}
