# Avisos, observação e endereço no mobile

Capturas em 393 × 852 com clientes e lançamentos fictícios.

| Tela | Capturas |
| --- | --- |
| Início | [Com aviso de hoje e atrasado](aviso.png) · [Sem aviso](inicio.png) |
| Passo 4 da venda | [Pagamento parcial com data](venda-4.png) · [Pagamento integral](pago-integral.png) |
| Passo 5 da venda | [Confirmação com observação](venda-5.png) |
| Cadastro | [Endereço da cliente](cadastro-endereco.png) |
| Ficha | [Endereço e data combinada](ficha-endereco.png) · [Falta o endereço](ficha-sem-endereco.png) |

A migração [004_sale_due_date.sql](../../db/004_sale_due_date.sql) acrescenta a data opcional às vendas. Para publicar, após autorização do Henrique, execute o arquivo no SQL Editor da branch de produção do Neon antes de implantar o aplicativo. Vendas anteriores e backups sem esse campo recebem data nula.
