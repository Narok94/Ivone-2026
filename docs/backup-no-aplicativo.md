# Backups pelo Caderninho

No computador, abra **Configurações → Backups do Caderninho**. No celular, a opção fica no fim de **Relatórios**. **Fazer backup agora** inicia uma cópia no repositório privado. Consulte a última execução nessa tela. A lista mostra os arquivos criptografados disponíveis por 30 dias, com data e hora de São Paulo.

Para recuperar, toque em **Recuperar backup**, escolha o arquivo pela data e leia o aviso. Digite **RECUPERAR** e toque em **Confirmar recuperação**. Novas vendas, pagamentos e alterações de cadastro ficam bloqueados pelo servidor durante a operação. Acompanhe o resultado na mesma tela. Se o aplicativo for reaberto, ele consulta a execução. Após concluir, feche o aviso para recarregar os dados. O arquivo **Antes da recuperação** permite voltar ao estado anterior pelo mesmo procedimento.

O backup agendado continua independente do app. A exportação e a importação manual de JSON ficam entre as opções avançadas.

## Ativação

1. No GitHub de Henrique, crie um personal access token **fine-grained** limitado ao repositório privado **Narok94/Ivone-2026-backups**, com **Actions → Read and write** e a permissão básica de leitura de metadados. Anote a expiração para renovar.
2. Na Vercel, em **ivone-2026 → Settings → Environment Variables**, adicione o token como **GITHUB_BACKUP_TOKEN**, somente em **Production**. Faça redeploy de produção após cadastrar ou trocar a variável. O navegador recebe somente metadados e estado das execuções.
3. Nos **Actions secrets** do repositório privado, mantenha **IVONE_DATABASE_URL** (leitura) e **BACKUP_PASSPHRASE**. Adicione **IVONE_RESTORE_DATABASE_URL** apontando para o mesmo banco Neon. Essa credencial precisa ler o controle de operações, criar tabelas temporárias e escrever os registros das tabelas da aplicação. Use os painéis para cadastrar os valores.
4. Abra a tela de backups, confira a lista e teste **Fazer backup agora**. Para ensaiar a recuperação, execute **Backup diário → Executar somente a restauração fictícia** no repositório privado.

## Operação

A recuperação cria e envia primeiro uma cópia criptografada com retenção de 30 dias. O runner verifica o artifact escolhido, sua origem e sua integridade. Valida o dump e carrega as tabelas permitidas em um PostgreSQL descartável em memória. Em produção, uma única transação substitui clientes, vendas e pagamentos, mescla os recibos de operações e confere as contagens antes do commit. O resumo da execução contém apenas contagens. Usuários e sessões são preservados.

O servidor aplica a autenticação e o CSRF do Caderninho, vincula a confirmação à sessão e ao arquivo por cinco minutos e serializa solicitações concorrentes. O bloqueio de recuperação usa a tabela existente de operações e a mesma trava dos lançamentos. Se a conexão com o GitHub falhar durante uma recuperação, o servidor aguarda confirmação do resultado para liberar novas gravações. No GitHub, o workflow real exige a confirmação correspondente do aplicativo. Uma tentativa nova exige nova confirmação.
