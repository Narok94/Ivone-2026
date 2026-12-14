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
    const tabs: Record<string, string> = { inicio:'Início', aviso:'Início', clientes:'Clientes', chat:'Conversar', relatorios:'Relatórios' };
    const nav = page.getByRole('navigation', {name:'Navegação principal'});
    if (tabs[name]) {
      assert.equal(await nav.locator('button[aria-current="page"]').innerText(), tabs[name]);
      assert.equal(await nav.getByRole('button').count(), 4);
    } else assert.equal(await nav.count(), 0);
    if (name === 'inicio') {
      const bar = await nav.boundingBox();
      await surface.evaluate(el => el.scrollTo(0, el.scrollHeight));
      assert.deepEqual(await nav.boundingBox(), bar);
      assert.ok((await page.locator('.moves').boundingBox())!.y + (await page.locator('.moves').boundingBox())!.height <= bar!.y);
      await surface.evaluate(el => el.scrollTo(0,0));
    }
    await page.screenshot({path:'test-results/guided/' + name + '.png'});
  };
  await capture('inicio');
  await page.locator('.brand').getByRole('button', {name:'Sair', exact:true}).click();
  const logoutDialog = page.getByRole('dialog', {name:'Quer sair do Caderninho?'});
  await logoutDialog.getByRole('button', {name:'Não, ficar'}).click();
  await logoutDialog.waitFor({state:'hidden'});
  await click('Nova venda'); await page.getByRole('button',{name:/Maria/}).waitFor(); await capture('venda-1'); await click('Cliente nova');
  await fill('Nome completo','Ana Martins'); await fill('Telefone (opcional)','11912345678');
  const cpfLabel = 'CPF (opcional)';
  await fill(cpfLabel,'123');
  await click('Revisar cadastro');
  await page.getByRole('alert').filter({hasText:'11 dígitos'}).waitFor();
  assert.equal(await page.getByLabel('Nome completo').inputValue(),'Ana Martins');
  await fill(cpfLabel,'00000000000');
  assert.equal(await page.getByLabel(cpfLabel).inputValue(),'000.000.000-00');
  await fill('Rua','Rua das Flores'); await fill('Número','123'); await fill('Bairro','Centro'); await fill('Referência (se quiser)','Perto da praça');
  await page.locator('main').evaluate(el => el.scrollTo(0,el.scrollHeight));
  const reference = (await page.getByLabel('Referência (se quiser)').boundingBox())!;
  const saveBar = (await page.locator('.v3-footer').boundingBox())!;
  assert.ok(saveBar.y - reference.y - reference.height >= 20);
  await capture('cadastro-endereco'); await click('Revisar cadastro'); await click('Confirmar cadastro');
  const codeLabel = 'Código do produto · opcional';
  await fill('Nome do produto','Perfume');
  await fill(codeLabel,'FL-017');
  await fill('Nome do produto','Perfume floral');
  assert.equal(await page.getByLabel(codeLabel).inputValue(),'FL-017'); await capture('venda-2'); await next();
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
  for (const pattern of [/50,02/, /40,02/, /3,34/, /3,33/, /Perfume floral/, /cód. FL-017/, /Creme de mãos/]) assert.match(review,pattern);
  await click('Corrigir alguma coisa'); await next(); await noOverflow();
  await page.getByPlaceholder('Ex.: entregar na sexta').fill('Entregar depois das 18h.'); await capture('venda-5');
  await page.getByRole('button',{name:'Confirmar venda'}).dblclick();
  await page.getByRole('status').filter({hasText:'Venda registrada'}).waitFor();
  const client = (await pool.query("SELECT * FROM clientes WHERE full_name='Ana Martins'")).rows[0];
  assert.equal(client.cpf,'00000000000');
  const products = (await pool.query('SELECT product_name, product_code FROM vendas WHERE client_id=$1 ORDER BY product_name',[client.id])).rows;
  assert.deepEqual(products,[{product_name:'Creme de mãos', product_code:''},{product_name:'Perfume floral', product_code:'FL-017'}]);
  const ledger = async () => (await pool.query('SELECT (SELECT COUNT(*)::int FROM vendas WHERE client_id=$1) AS vendas,(SELECT COUNT(*)::int FROM pagamentos WHERE client_id=$1) AS pagamentos,(SELECT SUM(amount)::text FROM pagamentos WHERE client_id=$1) AS recebido',[client.id])).rows[0];
  assert.deepEqual(await ledger(), { vendas:2,pagamentos:1,recebido:'10.00' });
  await page.locator('.notice .row-line').first().waitFor();

  await click('Recebimento'); await page.getByRole('button',{name:/Maria/}).waitFor(); await capture('recebimento-1'); await click('‹ Voltar');
  const maria = (await pool.query("SELECT id FROM clientes WHERE full_name='Maria'")).rows[0].id;
  const late = afterDays(today(),-1);
  await executeFinancial(pool,'fixture',{kind:'sale',operationId:crypto.randomUUID(),confirmed:true,clientId:maria,date:late,dueDate:late,
    items:[{productName:'Hidratante',quantity:1,unitCents:8000}]});
  const receive = (amountCents:number) => executeFinancial(pool,'fixture',{kind:'payment',operationId:crypto.randomUUID(),confirmed:true,clientId:maria,date:today(),amountCents});
  await receive(1000);
  await page.reload(); await page.locator('.notice .row-line').nth(1).waitFor();
  const reminders = page.locator('.notice .row-line');
  assert.match(await reminders.nth(0).innerText(),/Maria[\s\S]*Atrasado[\s\S]*70,00/i);
  assert.match(await reminders.nth(1).innerText(),/Ana Martins[\s\S]*40,02/);
  await capture('aviso');
  await receive(7000); await page.reload(); await reminders.first().waitFor();
  assert.equal(await reminders.count(),1);
  await reminders.click();
  await page.getByRole('button', {name:'Copiar endereço'}).waitFor();
  await page.getByText('000.000.000-00',{exact:true}).waitFor();
  await capture('ficha-endereco');
  await click('Copiar CPF'); await page.getByText('CPF copiado.').waitFor();
  await click('Copiar endereço'); await page.getByText('Endereço copiado.').waitFor();
  await click('Alterar data'); await fill('Nova data',afterDays(today(),-2)); await click('Salvar data');
  await page.getByText('Data atualizada.').waitFor();
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM vendas WHERE due_date=$1',[afterDays(today(),-2)])).rows[0].n,2);
  await click('‹ Voltar'); await click('Início'); await page.getByText(/Atrasado · era dia/i).waitFor();
  await page.locator('.notice .row-line').click(); await click('Alterar data'); await click('Remover data'); await page.getByText('Data removida.').waitFor();
  await click('‹ Voltar'); await click('Clientes'); await page.getByRole('button',{name:/Maria/}).click(); await capture('ficha-sem-endereco');
  await click('‹ Voltar'); await click('Início'); assert.equal(await page.locator('.notice').count(),0);
  await click('Conversar'); await page.getByLabel('Mensagem', {exact:true}).waitFor(); await capture('chat');
  await click('Relatórios'); await page.getByRole('heading',{name:'Relatórios'}).waitFor(); await capture('relatorios');
  await click('Clientes'); await page.getByRole('button',{name:/Maria/}).waitFor(); await capture('clientes'); await fill('Buscar pelo nome','Martins'); await page.getByRole('button',{name:/Ana Martins/}).click();
  assert.equal(await page.getByText('Entregar depois das 18h.', {exact:true}).count(),2);
  assert.match(await page.locator('.v3-recent').innerText(),/cód. FL-017/);
  await capture('ficha'); await click('Editar cadastro'); await fill('Nome completo','Ana Ferreira');
  await pool.query("UPDATE clientes SET cpf='12345678900',street='Rua de teste',phone='11987654321',city='São Paulo',cep='01000000',email='ana@example.test' WHERE id=$1",[client.id]);
  const before = (await pool.query('SELECT * FROM clientes WHERE id=$1',[client.id])).rows[0];
  await fill('Bairro','Centro Novo');
  await click('Revisar cadastro'); await click('Confirmar cadastro'); await page.getByText('Cadastro atualizado.').waitFor();
  assert.deepEqual((await pool.query('SELECT * FROM clientes WHERE id=$1',[client.id])).rows[0],{...before,full_name:'Ana Ferreira',neighborhood:'Centro Novo'});
  await click('Editar cadastro');
  assert.equal(await page.getByLabel(cpfLabel).inputValue(),'123.456.789-00');
  await fill(cpfLabel,'11111111111'); await click('Revisar cadastro'); await click('Confirmar cadastro');
  await page.getByText('111.111.111-11',{exact:true}).waitFor();
  await click('Editar cadastro'); await fill(cpfLabel,''); await click('Revisar cadastro'); await click('Confirmar cadastro');
  await page.getByRole('heading',{name:'Ana Ferreira'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Copiar CPF'}).count(),0);
  assert.deepEqual((await pool.query('SELECT * FROM clientes WHERE id=$1',[client.id])).rows[0],{...before,full_name:'Ana Ferreira',neighborhood:'Centro Novo',cpf:''});
  await click('Recebimento'); await page.getByRole('button',{name:/Pagou tudo/}).click(); await click('Cartão'); await click('3x'); await capture('recebimento-2'); await next(); await capture('recebimento-3');
  assert.match(await page.locator('main').innerText(),/Saldo restante:.*0,00/);
  await click('Confirmar recebimento'); await page.getByRole('status').filter({hasText:'Recebimento registrado'}).waitFor();
  assert.deepEqual(await ledger(),{vendas:2,pagamentos:2,recebido:'50.02'});
  await click('Nova venda'); await fill('Buscar pelo nome','Ferreira'); await page.getByRole('button',{name:/Ana Ferreira/}).click();
  await page.getByRole('button',{name:/Perfume floral.*cód\. FL-017.*15,01/}).click();
  assert.equal(await page.getByLabel(codeLabel).inputValue(),'FL-017'); await next(); assert.equal(await page.getByLabel('Valor unitário (R$)').inputValue(),'15,01');
  await next(); await click('Ainda não pagou'); await click('Amanhã'); await click('Pagou tudo'); await click('Pix'); assert.equal(await page.locator('.v3-due-picker').count(),0); await capture('pago-integral'); await next(); await click('Confirmar venda');
  await page.getByRole('status').filter({hasText:'Venda registrada'}).waitFor();
  await page.locator('.moves').getByText(/cód. FL-017/).waitFor();
  assert.deepEqual(await ledger(),{vendas:3,pagamentos:3,recebido:'65.03'});
  await click('Clientes'); await fill('Buscar pelo nome','Ferreira'); await page.getByRole('button',{name:/Ana Ferreira/}).click();
  await click('Extrato de pagamentos');
  assert.equal(await page.locator('article').count(),6);
  assert.equal(await page.locator('article').filter({hasText:'cód. FL-017'}).count(),2);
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
