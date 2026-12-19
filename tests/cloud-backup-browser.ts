import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {startSandbox} from '../server/local/start';

const server=await startSandbox({port:0});
const {pool}=await import('../server/local/database');
const address=server.address();
if (!address || typeof address==='string') throw Error('Porta ausente');
const browser=await chromium.launch({channel:'msedge'});
try {
  const page=await browser.newPage({viewport:{width:393,height:852},timezoneId:'America/Sao_Paulo'});
  const files=[
    {id:41,date:'2026-12-19T06:00:00Z',bytes:5120,name:'ivone-backup-2026-12-19.dump.gpg'},
    {id:40,date:'2026-12-18T06:00:00Z',bytes:4096,name:'ivone-backup-2026-12-18.dump.gpg'},
  ];
  let restore:null|{id:number;state:string}=null;
  let backup={id:1,state:'success'};
  await page.route('**/api/cloud-backup*',async route=>{
    const body=route.request().postDataJSON();
    let result:any={files,backup,restore};
    if (body?.action==='backup') {backup={id:3,state:'pending'};result={run:3};}
    if (body?.action==='prepare') result={file:files[0],challenge:'teste'};
    if (body?.action==='restore') {
      assert.deepEqual(body,{action:'restore',confirmation:'RECUPERAR',artifactId:41,challenge:'teste'});
      restore={id:2,state:'pending'};result={run:2};
    }
    await route.fulfill({json:result});
  });
  const dir='test-results/cloud-backup';
  mkdirSync(dir,{recursive:true});
  await page.goto('http://127.0.0.1:'+address.port);
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  await click('Relatórios');await click('Backups do Caderninho');
  await page.getByText(/Último backup: /).waitFor();
  await page.screenshot({path:dir+'/botoes.png'});
  await click('Fazer backup agora');await page.getByText('Backup iniciado.').waitFor();
  await click('Recuperar backup');
  await page.screenshot({path:dir+'/lista.png'});
  await page.getByRole('button',{name:/19\/12\/2026/}).click();
  assert.ok(await page.getByRole('button',{name:'Confirmar recuperação'}).isDisabled());
  await page.getByLabel('Digite RECUPERAR para confirmar').fill('RECUPERAR');
  await page.screenshot({path:dir+'/confirmacao.png'});
  await click('Confirmar recuperação');
  await page.getByText(/Recuperando backup, não feche/).waitFor();
  await page.screenshot({path:dir+'/status.png'});
  await page.reload();await page.getByText(/Recuperando backup, não feche/).waitFor();
  restore.state='success';await page.getByText('Backup recuperado.',{exact:true}).waitFor();
  await click('Fechar backups');
  await page.setViewportSize({width:1440,height:1000});
  await click('Configurações');await click('Backups do Caderninho');
  await page.getByText(/Último backup: /).waitFor();
  await page.screenshot({path:dir+'/desktop.png'});
} finally {
  await browser.close();await new Promise<void>(resolve=>server.close(()=>resolve()));await pool.end();
}
