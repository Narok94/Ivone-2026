import { CircleCheck, Tag } from 'lucide-react';
import { ClockIcon } from '../ui/Icons';
import type { View } from '../../types';
import { cents, currency } from '../../lib/finance';

interface Props {
    setActiveView: (view: View) => void;
    sold: number;
    received: number;
    pending: number;
}

export function HeaderSummary({ setActiveView, sold, received, pending }: Props) {
    const cards = [
        { label: 'Total vendido', icon: Tag, value: currency(cents(sold)), view: 'sales_view' },
        { label: 'Já recebido', icon: CircleCheck, value: currency(cents(received)), view: 'all_payments' },
        { label: 'A receber', icon: ClockIcon, value: currency(cents(pending)), view: 'pending_payments' },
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
