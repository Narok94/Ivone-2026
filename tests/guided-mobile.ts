import { today } from '../src/lib/finance';
import { afterDays } from '../src/lib/due-dates';
import { executeFinancial } from '../server/lib/financial';
import assert from 'node:assert/strict';
import { chromium, devices, webkit } from 'playwright';
import { mkdirSync } from 'node:fs';
import { startSandbox } from '../server/local/start.js';

const server = await startSandbox({ port: 0 });
const { pool } = await import('../server/local/database.js');
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Porta indisponível');
const engine = process.env.WEBKIT ? webkit : chromium;
const browser = await engine.launch(process.env.WEBKIT ? {} : { channel: 'msedge' });
try {
  const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width:393, height:852 }, deviceScaleFactor:1, timezoneId:'America/Sao_Paulo' });
  const page = await context.newPage();
  await page.route('https://fonts.googleapis.com/**', route => route.abort());
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const click = (name: string) => page.getByRole('button', {name, exact:true}).click();
  const next = () => click('Continuar ›');
  const fill = (label: string, value: string) => page.getByLabel(label, {exact:true}).fill(value);
  const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.goto('http://127.0.0.1:' + address.port);
  await page.getByRole('heading', { name: /Olá, Ivone/ }).waitFor();
  assert.equal(await page.getByRole('button',{name:/Voltar/}).count(),0);
  await page.setViewportSize({width:320,height:568});
  await noOverflow();
  mkdirSync('test-results/guided', {recursive:true});
  await page.setViewportSize({width:393,height:852});
  const capture = async (name: string) => {
    await noOverflow();
    const surface = page.locator('main, .chat-phone').last();
    assert.ok(await surface.evaluate(el => el.scrollWidth <= el.clientWidth));
    const footer = page.locator('.v3-footer');
    if (await footer.count()) {
      const rect = (await footer.boundingBox())!;
      assert.ok(rect.y >= 0 && rect.y + rect.height <= 853);
      if (name === 'venda-5') {
        const field = (await page.locator('#sale-note').boundingBox())!;
        assert.ok(field.y >= 0 && field.y + field.height <= rect.y + 1);
      }
    }
    const tabs: Record<string, string> = { inicio:'Início', aviso:'Início', clientes:'Clientes', chat:'Conversar', extratos:'Extratos' };
    const nav = page.getByRole('navigation', {name:'Navegação principal'});
    if (tabs[name]) {
      assert.equal(await nav.locator('button[aria-current="page"]').innerText(), tabs[name]);
      assert.equal(await nav.getByRole('button').count(), 4);
    } else assert.equal(await nav.count(), 0);
    if (name === 'inicio') {
      assert.ok(await surface.evaluate(el => el.scrollHeight === el.clientHeight));
      const hero = page.locator('.v3-hero');
      const summary = page.locator('.v3-overview');
      const card = (await summary.boundingBox())!;
      const header = (await hero.boundingBox())!;
      assert.ok(card.y > header.y + header.height);
      for (const delta of [500, -500]) {
        await page.evaluate(distance => {
          window.scrollBy(0, distance);
          document.querySelector('.v3-home')!.scrollBy(0, distance);
          document.querySelector('.v3-home-content')!.scrollBy(0, distance);
        }, delta);
        assert.deepEqual(await hero.boundingBox(), header);
        assert.deepEqual(await summary.boundingBox(), card);
      }
      const actions = (await page.locator('.v3-actions').boundingBox())!;
      assert.ok(actions.y + actions.height <= (await nav.boundingBox())!.y);
    }
    await page.screenshot({path:'test-results/guided/' + name + '.png'});
  };
  await capture('inicio');
  await page.locator('.v3-brand').getByRole('button', {name:'Sair', exact:true}).click();
  const logoutDialog = page.getByRole('dialog', {name:'Quer sair do Caderninho?'});
  await logoutDialog.getByRole('button', {name:'Não, ficar'}).click();
  await logoutDialog.waitFor({state:'hidden'});
  await click('Nova venda'); await page.getByRole('button',{name:/Maria/}).waitFor(); await capture('venda-1'); await click('Cliente nova');
  await fill('Nome completo','Ana Martins'); await fill('Telefone (opcional)','11912345678');
  await fill('Rua','Rua das Flores'); await fill('Número','123'); await fill('Bairro','Centro'); await fill('Referência (se quiser)','Perto da praça');
  await capture('cadastro-endereco'); await click('Revisar cadastro'); await click('Confirmar cadastro');
  await fill('Nome do produto','Perfume floral'); await capture('venda-2'); await next();
  await click('Aumentar quantidade'); await fill('Valor unitário (R$)','15,01'); await capture('venda-3');
  const keyboardLayout = await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, 'height', { configurable:true, value:420 });
    try {
      viewport.dispatchEvent(new Event('resize'));
      const field = document.activeElement!.getBoundingClientRect();
      const footer = document.querySelector('.v3-footer')!.getBoundingClientRect();
      return field.top >= 0 && field.bottom <= footer.top && footer.bottom <= 421;
    } finally {
      Reflect.deleteProperty(viewport, 'height');
      viewport.dispatchEvent(new Event('resize'));
    }
  });
  assert.ok(keyboardLayout, 'O teclado deve deixar o valor e o botão visíveis.');
  await click('＋ Adicionar outro produto'); await fill('Nome do produto','Creme de mãos'); await next();
  await fill('Valor unitário (R$)','20'); await next();
  await click('Pagou uma parte'); await fill('Valor recebido (R$)','10'); await click('Cartão'); await click('3x'); await click('Hoje'); await capture('venda-4'); await next();
  const review = await page.locator('main').innerText();
  for (const pattern of [/50,02/, /40,02/, /3,34/, /3,33/, /Perfume floral/, /Creme de mãos/]) assert.match(review,pattern);
  await click('Corrigir alguma coisa'); await next(); await noOverflow();
  await page.getByPlaceholder('Ex.: entregar na sexta').fill('Entregar depois das 18h.'); await capture('venda-5');
  await page.getByRole('button',{name:'Confirmar venda'}).dblclick();
  await page.getByRole('status').filter({hasText:'Venda registrada'}).waitFor();
  const client = (await pool.query("SELECT * FROM clientes WHERE full_name='Ana Martins'")).rows[0];
  const ledger = async () => (await pool.query('SELECT (SELECT COUNT(*)::int FROM vendas WHERE client_id=$1) AS vendas,(SELECT COUNT(*)::int FROM pagamentos WHERE client_id=$1) AS pagamentos,(SELECT SUM(amount)::text FROM pagamentos WHERE client_id=$1) AS recebido',[client.id])).rows[0];
  assert.deepEqual(await ledger(), { vendas:2,pagamentos:1,recebido:'10.00' });
  await page.getByText('1 cliente ›').waitFor();

  await click('Recebimento'); await page.getByRole('button',{name:/Maria/}).waitFor(); await capture('recebimento-1'); await click('‹ Voltar');
  const maria = (await pool.query("SELECT id FROM clientes WHERE full_name='Maria'")).rows[0].id;
  const late = afterDays(today(),-1);
  await executeFinancial(pool,'fixture',{kind:'sale',operationId:crypto.randomUUID(),confirmed:true,clientId:maria,date:late,dueDate:late,
    items:[{productName:'Hidratante',quantity:1,unitCents:8000}]});
  const receive = (amountCents:number) => executeFinancial(pool,'fixture',{kind:'payment',operationId:crypto.randomUUID(),confirmed:true,clientId:maria,date:today(),amountCents});
  await receive(1000);
  await page.reload(); await page.getByText('2 clientes ›').waitFor();
  const reminders = page.locator('.v3-reminders button');
  assert.match(await reminders.nth(0).innerText(),/Atrasado[\s\S]*Maria[\s\S]*70,00/i);
  assert.match(await reminders.nth(1).innerText(),/Ana Martins[\s\S]*40,02/);
  await capture('aviso');
  await receive(7000); await page.reload(); await page.getByText('1 cliente ›').waitFor();
  assert.equal(await reminders.count(),1);
  await reminders.click();
  await page.getByRole('button', {name:'Copiar endereço'}).waitFor();
  await capture('ficha-endereco');
  await click('Copiar endereço'); await page.getByText('Endereço copiado.').waitFor();
  await click('Alterar data'); await fill('Nova data',afterDays(today(),-2)); await click('Salvar data');
  await page.getByText('Data atualizada.').waitFor();
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM vendas WHERE due_date=$1',[afterDays(today(),-2)])).rows[0].n,2);
  await click('‹ Voltar'); await click('Início'); await page.getByText(/Atrasado · era dia/).waitFor();
  await page.locator('.v3-reminders button').click(); await click('Alterar data'); await click('Remover data'); await page.getByText('Data removida.').waitFor();
  await click('‹ Voltar'); await page.getByRole('button',{name:/Maria/}).click(); await capture('ficha-sem-endereco');
  await click('‹ Voltar'); await click('Início'); assert.equal(await page.locator('.v3-reminders').count(),0);
  await click('Conversar'); await page.getByLabel('Mensagem', {exact:true}).waitFor(); await capture('chat');
  await click('Extratos'); await page.getByRole('button',{name:/Maria/}).waitFor(); await capture('extratos');
  await click('Clientes'); await page.getByRole('button',{name:/Maria/}).waitFor(); await capture('clientes'); await fill('Buscar pelo nome','Martins'); await page.getByRole('button',{name:/Ana Martins/}).click();
  assert.equal(await page.getByText('Entregar depois das 18h.', {exact:true}).count(),2);
  await capture('ficha'); await click('Editar cadastro'); await fill('Nome completo','Ana Ferreira');
  await pool.query("UPDATE clientes SET cpf='12345678900',street='Rua de teste',phone='11987654321',city='São Paulo' WHERE id=$1",[client.id]);
  const before = (await pool.query('SELECT * FROM clientes WHERE id=$1',[client.id])).rows[0];
  await fill('Bairro','Centro Novo');
  await click('Revisar cadastro'); await click('Confirmar cadastro'); await page.getByText('Cadastro atualizado.').waitFor();
  assert.deepEqual((await pool.query('SELECT * FROM clientes WHERE id=$1',[client.id])).rows[0],{...before,full_name:'Ana Ferreira',neighborhood:'Centro Novo'});
  await click('Recebimento'); await page.getByRole('button',{name:/Pagou tudo/}).click(); await click('Cartão'); await click('3x'); await capture('recebimento-2'); await next(); await capture('recebimento-3');
  assert.match(await page.locator('main').innerText(),/Saldo restante:.*0,00/);
  await click('Confirmar recebimento'); await page.getByRole('status').filter({hasText:'Recebimento registrado'}).waitFor();
  assert.deepEqual(await ledger(),{vendas:2,pagamentos:2,recebido:'50.02'});
  await click('Nova venda'); await fill('Buscar pelo nome','Ferreira'); await page.getByRole('button',{name:/Ana Ferreira/}).click();
  await click('Perfume floral'); await next(); assert.equal(await page.getByLabel('Valor unitário (R$)').inputValue(),'15,01');
  await next(); await click('Ainda não pagou'); await click('Amanhã'); await click('Pagou tudo'); await click('Pix'); assert.equal(await page.locator('.v3-due-picker').count(),0); await capture('pago-integral'); await next(); await click('Confirmar venda');
  await page.getByRole('status').filter({hasText:'Venda registrada'}).waitFor();
  assert.deepEqual(await ledger(),{vendas:3,pagamentos:3,recebido:'65.03'});
  await click('Extratos'); await fill('Buscar pelo nome','Ferreira'); await page.getByRole('button',{name:/Ana Ferreira/}).click();
  assert.equal(await page.locator('article').count(),6);
  assert.equal(await page.locator('article:not(.payment)').getByText('Entregar depois das 18h.', {exact:true}).count(),2);
  assert.doesNotMatch(await page.locator('article:not(.payment)').allTextContents().then(rows => rows.join(' ')), /Pix|Cartão|Dinheiro/);
  assert.match(await page.locator('article.payment').allTextContents().then(rows => rows.join(' ')), /Cartão em 3x/);
  await page.getByText('Tudo pago, nada devendo!', {exact:true}).waitFor();
  await capture('extrato'); assert.deepEqual(errors,[]);
  console.log('PASS venda múltipla, integral e parcial, cartão, recebimento, centavos, cadastro, edição concorrente e extrato.');
} finally {
  await browser.close();
  await new Promise<void>(resolve => server.close(() => resolve()));
  await pool.end();
}
