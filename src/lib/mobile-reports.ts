import type { Sale, Payment } from '../types';
import { cents } from './finance';

export function movementList(sales: Sale[], payments: Payment[]) {
  const purchases = new Map<string, { id: string; clientId: string; name: string; date: string; time?: string; code?: string; value: number; payment: boolean }>();
  for (const sale of sales) {
    const id = ['sale', sale.receiptId ?? sale.id, sale.clientId, sale.saleDate].join(':');
    const existing = purchases.get(id);
    if (existing) {
      existing.value += cents(sale.total);
      existing.code = undefined;
    }
    else purchases.set(id, { id, clientId: sale.clientId, name: sale.clientName || 'Cliente', date: sale.saleDate,
      code: sale.productCode, time: sale.recordedAt, value: cents(sale.total), payment: false });
  }
  return [...purchases.values(), ...payments.map(p => ({ id: 'pay:' + p.id, clientId: p.clientId,
    name: p.clientName || 'Cliente', date: p.paymentDate, time: p.recordedAt, value: cents(p.amount), payment: true }))]
    .sort((a,b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '') || Number(b.payment) - Number(a.payment) || a.id.localeCompare(b.id));
}

export function monthlyRankings(sales: Sale[], month: string) {
  type Row = { id: string; name: string; count: number; value: number };
  const products = new Map<string, Row>();
  const clients = new Map<string, Row>();
  const receipts = new Set<string>();
  function add(map: Map<string, Row>, id: string, name: string, count: number, value: number) {
    const row = map.get(id) ?? { id, name, count: 0, value: 0 };
    row.count += count;
    row.value += value;
    map.set(id, row);
  }
  for (const sale of sales) {
    if (!sale.saleDate.startsWith(month + '-')) continue;
    const value = cents(sale.total);
    const product = sale.productCode.trim() || sale.productName.trim().toLocaleLowerCase('pt-BR');
    add(products, product, sale.productName, sale.quantity, value);
    const receipt = sale.clientId + ':' + (sale.receiptId ?? sale.id);
    add(clients, sale.clientId, sale.clientName || 'Cliente', receipts.has(receipt) ? 0 : 1, value);
    receipts.add(receipt);
  }
  const byValue = (a: Row, b: Row) => b.value - a.value || a.name.localeCompare(b.name, 'pt-BR');
  return { products: [...products.values()].sort((a,b) => b.count - a.count || byValue(a,b)).slice(0,10),
    buyers: [...clients.values()].sort(byValue).slice(0,10) };
}
