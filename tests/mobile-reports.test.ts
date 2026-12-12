import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Sale} from '../src/types';
import {monthlyRankings, movementList} from '../src/lib/mobile-reports';
import {today} from '../src/lib/finance';

test('rankings agrupam itens por compra, usam centavos, desempate por valor e top 10 do mês de São Paulo',()=>{
  const day = today(new Date('2027-01-01T02:59:00Z'));
  assert.equal(day,'2026-12-31');
  const sales:Sale[] = Array.from({length:12},(_,i)=>({
    saleDate:day, clientId:String(i), clientName:'Cliente '+i, id:String(i), productName:'Produto '+i,
    productCode:'', quantity:1, unitPrice:i+0.10, total:i+0.10, observation:'',
  }));
  sales.push({...sales[0],receiptId:'compra',id:'a',quantity:2,total:0.20},
    {...sales[1],clientId:'0',clientName:'Cliente 0',receiptId:'compra',id:'b',quantity:2,total:2.20},
    {...sales[0],id:'antiga',quantity:999,total:999,saleDate:'2026-11-30'});
  const {products,buyers} = monthlyRankings(sales,day.slice(0,7));
  assert.equal(products.length,10); assert.equal(buyers.length,10);
  assert.deepEqual(products.slice(0,2).map(row=>[row.id,row.count,row.value]),[['produto 1',3,330],['produto 0',3,30]]);
  assert.equal(buyers[0].id,'11');
  const client = monthlyRankings(sales.filter(s=>s.clientId==='0'),'2026-12').buyers[0];
  assert.equal(client.count,2); assert.equal(client.value,250);
  assert.equal(movementList(sales,[]).find(m=>m.id.includes('compra'))?.value,240);
});
