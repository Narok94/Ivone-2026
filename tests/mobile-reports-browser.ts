import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium, devices, webkit } from 'playwright';
import { startSandbox } from '../server/local/start';
import { executeFinancial } from '../server/lib/financial';
import { today } from '../src/lib/finance';
import { afterDays } from '../src/lib/due-dates';

const server = await startSandbox({port:0});
const {pool} = await import('../server/local/database');
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Porta indisponível');
const browser = process.env.WEBKIT ? await webkit.launch() : await chromium.launch({channel:'msedge'});
try {
  const day = today();
  for (const [i,name] of ['Maria Silva','Ana Costa','Carla de Oliveira Monteiro da Silva','Vera Lima'].entries()) {
    const clientId = (await pool.query('INSERT INTO clientes (full_name) VALUES ($1) RETURNING id',[name])).rows[0].id;
    await executeFinancial(pool,'fixture',{kind:'sale',operationId:crypto.randomUUID(),confirmed:true,clientId,date:day,
      dueDate:i===0 ? afterDays(day,-1) : i===1 ? day : null,items:[
        {productName:['Perfume floral','Creme corporal','Óleo de banho','Sabonete líquido'][i],quantity:4-i,unitCents:6500-i*1000},
        {productName:'Kit presenteável',quantity:1,unitCents:2000}]});
    if (i%2===0) await executeFinancial(pool,'fixture',{kind:'payment',operationId:crypto.randomUUID(),confirmed:true,clientId,date:day,amountCents:5000});
  }
  const context = await browser.newContext({...devices['iPhone 13'],viewport:{width:393,height:852},deviceScaleFactor:1,timezoneId:'America/Sao_Paulo'});
  const page = await context.newPage();
  await page.route('https://fonts.googleapis.com/**',r=>r.abort());
  await page.clock.install();
  const base = 'http://127.0.0.1:'+address.port;
  const errors:string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);
  const notice = page.locator('section.notice');
  const nav = page.getByRole('navigation',{name:'Navegação principal'});
  const click = (name:string) => page.getByRole('button',{name,exact:true}).click();
  const output = process.env.WEBKIT ? 'test-results/mobile-reports-webkit' : 'test-results/mobile-reports';
  mkdirSync(output,{recursive:true});
  async function capture(name:string) {
    const surface = page.locator('.report-surface');
    assert.ok(await surface.evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.equal(await nav.locator('[aria-current=page]').innerText(), ['sair','inicio','inicio-com-aviso','inicio-compacto'].includes(name) ? 'Início' : 'Relatórios');
    if (name !== 'sair') {
      assert.ok(await nav.locator('button').evaluateAll(buttons => buttons.every(button => {
        const r = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })), 'As quatro abas devem receber toques na área visível');
    }
    assert.ok(await surface.locator('.move').evaluateAll(rows => rows.every(row => {
      const who = row.querySelector('.who');
      const amount = row.querySelector('.val');
      if (!who || !amount) return false;
      const range = document.createRange();
      range.selectNodeContents(who);
      return [...range.getClientRects()].every(line => line.right <= amount.getBoundingClientRect().left - 1);
    })), 'O texto de cada nome deve terminar antes do valor');
    const rect = await nav.boundingBox();
    await surface.evaluate(el=>el.scrollTo(0,el.scrollHeight));
    assert.deepEqual(await nav.boundingBox(),rect);
    assert.ok(await page.locator('.content').evaluate((el,y)=>el.getBoundingClientRect().bottom<=y+1,rect!.y));
    await surface.evaluate(el=>el.scrollTo(0,0));
    await page.screenshot({path:output+'/'+name+'.png'});
  }
  await notice.getByText('PAGA HOJE').waitFor();
  await page.locator('.summary .total').filter({hasText:'R$'}).waitFor();
  assert.equal(await notice.locator('.row-line').count(),2);
  await capture('inicio-com-aviso');
  await click('Fechar aviso do dia'); await page.clock.runFor(500); await notice.waitFor({state:'detached'});
  await page.reload(); await page.locator('.moves .move').first().waitFor();
  assert.equal(await notice.count(),0); await capture('inicio');
  await page.setViewportSize({width:320,height:568}); await capture('inicio-compacto');
  await page.setViewportSize({width:393,height:852});
  await click('Sair'); await capture('sair'); await click('Não, ficar');
  await click('Ver todas'); await page.getByRole('heading',{name:'Extrato de movimentações'}).waitFor();
  assert.equal(await page.locator('.moves .move').count(),6);
  await capture('extrato'); await click('‹ Relatórios'); await capture('relatorios');
  await page.getByRole('button',{name:/Quem está devendo/}).click(); await page.getByText('PAGA HOJE').waitFor();
  await capture('devedoras'); await page.getByLabel('Buscar pelo nome').fill('Carla');
  await page.waitForFunction(()=>document.querySelectorAll('.listcard .move').length===1);
  await page.locator('.listcard .move').click(); await page.getByRole('button',{name:'Editar cadastro'}).waitFor();
  assert.equal(await nav.count(),0); await click('‹ Voltar'); await click('‹ Relatórios');
  for (const [title,file] of [['Produtos mais vendidos','produtos'],['Clientes que mais compraram','compradoras']]) {
    await page.getByRole('button',{name:new RegExp(title)}).click();
    if(file==='compradoras') assert.equal(await page.getByText('1 compra no mês',{exact:true}).count(),4);
    await capture(file); await click('‹ Relatórios');
  }
  await page.goto(base+'/#extratos'); await page.getByRole('heading',{name:'Relatórios',exact:true}).waitFor();
  await click('Início');
  await page.clock.fastForward(86400000); await notice.waitFor();
  await page.clock.runFor(15500); await notice.waitFor({state:'detached'});
  await page.reload(); await page.locator('.moves .move').first().waitFor(); assert.equal(await notice.count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS oito telas, navegação, busca, compras com vários itens, aviso diário e fechamento automático.');
} finally {
  await browser.close(); await new Promise<void>(resolve=>server.close(()=>resolve())); await pool.end();
}
