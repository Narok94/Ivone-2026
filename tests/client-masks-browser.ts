import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {startSandbox} from '../server/local/start';
const server=await startSandbox({port:0});
const {pool}=await import('../server/local/database');
const address=server.address();
if(!address || typeof address==='string') throw Error('Porta ausente');
const browser=await chromium.launch({channel:'msedge'});
try {
  for(const mobile of [true,false]) {
    const context=await browser.newContext({viewport:mobile?{width:393,height:852}:{width:1440,height:1050},permissions:['clipboard-read','clipboard-write']});
    const page=await context.newPage();
    await page.route('https://viacep.com.br/**',r=>r.fulfill({json:{logradouro:'Rua das Flores',bairro:'Centro'}}));
    await page.goto('http://127.0.0.1:'+address.port);
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
    await click('Clientes');await click(mobile?'Cliente nova':'Adicionar Cliente');
    await page.getByLabel(mobile?'Nome completo':'Nome Completo',{exact:true}).fill(mobile?'Ana Flores':'Maria Flores');
    for(const [label,digits,formatted] of [
      ['Telefone','11998765432','(11) 99876-5432'],['CPF','00000000000','000.000.000-00'],['CEP','01001000','01001-000']
    ]) {
      const field=page.getByLabel(label+(mobile?' (opcional)':''),{exact:true});
      assert.equal(await field.getAttribute('inputmode'),'numeric');
      await field.pressSequentially(digits);
      assert.equal(await field.inputValue(),formatted);
      await field.evaluate((el:HTMLInputElement)=>{const split=el.value.indexOf('-')+1;el.setSelectionRange(split,split);});
      await field.press('Backspace');
      assert.equal((await field.inputValue()).replace(/\D/g,'').length,digits.length-1);
      await field.press('End');
      for(let i=0;i<digits.length;i++) await field.press('Backspace');
      assert.equal(await field.inputValue(),'');
      if(label==='Telefone'){
        await field.pressSequentially('1132345678');
        assert.equal(await field.inputValue(),'(11) 3234-5678');
      }
      for(const clipboard of [formatted,digits]){
        await page.evaluate(v=>navigator.clipboard.writeText(v),clipboard);
        await field.press('Control+a');await field.press('Control+v');
        assert.equal(await field.inputValue(),formatted);
      }
    }
    const save=mobile?'Revisar cadastro':'Cadastrar Cliente';
    const cep=page.getByLabel(mobile?'CEP (opcional)':'CEP',{exact:true});
    await cep.fill('123');await cep.blur();await click(save);await page.getByRole('alert').filter({hasText:/oito números/}).waitFor();
    await cep.fill('01001000');
    const cpf=page.getByLabel(mobile?'CPF (opcional)':'CPF',{exact:true});
    await cpf.fill('123');await cpf.blur();await click(save);await page.getByRole('alert').filter({hasText:/11 dígitos/}).waitFor();
    await cpf.fill('00000000000');
    await page.getByLabel(mobile?'Rua':'Rua / Logradouro',{exact:true}).fill('Rua das Flores');
    await page.getByLabel('Número',{exact:true}).fill('12');
    await page.getByLabel('Bairro',{exact:true}).fill('Centro');
    mkdirSync('test-results/client-masks',{recursive:true});
    if(mobile) await page.locator('.v3-mobile').evaluate(el=>el.scrollTo(0,el.scrollHeight));
    await page.screenshot({path:'test-results/client-masks/'+(mobile?'mobile':'desktop')+'.png'});
    await click(save);
    if(mobile) {await click('Confirmar cadastro');await page.getByRole('button',{name:'Copiar CPF'}).waitFor();}
    else await page.getByRole('heading',{name:/Gerenciar Clientes/}).waitFor();
    const {rows}=await pool.query('SELECT phone,cpf,cep FROM clientes WHERE full_name=$1',[mobile?'Ana Flores':'Maria Flores']);
    assert.deepEqual(rows,[{phone:'(11) 99876-5432',cpf:'00000000000',cep:'01001-000'}]);
    await context.close();
  }
} finally {await browser.close();await new Promise<void>(r=>server.close(()=>r()));await pool.end();}
