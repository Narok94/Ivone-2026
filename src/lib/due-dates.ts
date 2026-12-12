import type { Payment, Sale } from '../types';
import { cents } from './finance';

export function dueLabel(day: string) {
  return new Intl.DateTimeFormat('pt-BR', {weekday:'long', day:'numeric', month:'long', timeZone:'UTC'})
    .format(new Date(day + 'T12:00:00Z')).replace('-feira', '');
}

export function afterDays(day: string, offset: number) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0,10);
}

export function dueAccounts(sales: Sale[], payments: Payment[]) {
  const balances = new Map<string, number>();
  const nearest = new Map<string, Sale>();
  for (const sale of sales) {
    balances.set(sale.clientId, (balances.get(sale.clientId) ?? 0) + cents(sale.total));
    const current = nearest.get(sale.clientId);
    if (sale.dueDate && (!current || sale.dueDate < current.dueDate!)) nearest.set(sale.clientId, sale);
  }
  for (const payment of payments) balances.set(payment.clientId, (balances.get(payment.clientId) ?? 0) - cents(payment.amount));
  const scheduled = [...nearest.values()].filter(s => balances.get(s.clientId)! > 0)
    .sort((a,b) => a.dueDate!.localeCompare(b.dueDate!) || (a.clientName ?? '').localeCompare(b.clientName ?? '', 'pt-BR'));
  return { balances, scheduled };
}
