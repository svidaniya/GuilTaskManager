# GuiL

Gerenciador pessoal de tarefas, desenvolvido com Electron, React, TypeScript e Vite.

## Desenvolvimento

```bash
npm install
npm run dev
```

O Electron-Vite inicia os processos Main, Preload e Renderer. Alterações no Renderer são atualizadas pelo Vite durante o desenvolvimento.

## Compilar para Windows

Use Windows 10/11 de 64 bits, Node.js 22.13 ou superior (Node.js 24 recomendado)
e npm. Abra o PowerShell na pasta `GuiL`, onde está o `package.json`:

```powershell
npm ci
npm run build:win
```

O comando verifica o TypeScript, compila a aplicação e gera o executável portátil
`dist/windows/GuiL-1.0.0-windows-x64-portable.exe`, que dispensa instalação. O número acompanha
a versão do `package.json`. O comando `npm run build:win:portable` é um atalho para
essa mesma operação. A versão portátil usa o mesmo armazenamento local de perfis
do aplicativo instalado; não leva os dados dentro do executável. Use a exportação
de backup para transferir os dados.

Para gerar um instalador:

```powershell
npm run build:win:installer
```

Resultado: `dist/windows/GuiL-1.0.0-windows-x64-setup.exe`. O instalador está em português,
permite escolher a pasta e cria atalhos na área de trabalho e no menu Iniciar.
A instalação padrão é por usuário; a desinstalação preserva os perfis e os dados.

Para gerar apenas a pasta do aplicativo, use `npm run build:win:unpack` e execute
`dist/windows/win-unpacked/guil.exe` (mantenha os demais arquivos dessa pasta juntos).

A primeira compilação precisa de internet para baixar as ferramentas e o Electron.
O aplicativo gerado funciona offline, e os comandos não publicam arquivos.
Os executáveis são gerados sem assinatura digital. O ícone do Windows fica em
`build/icon.ico`; a configuração de empacotamento está em `electron-builder.yml`.
As pastas `out/` e `dist/` são geradas automaticamente; altere o código em `src/`.

Se a criação do instalador falhar com `spawn UNKNOWN`, confira o histórico do
Controle de Aplicativos do Windows: o NSIS executa um auxiliar local para gerar o
desinstalador. Neste ambiente, esse auxiliar foi bloqueado pela política do Windows.
Nesse caso, gere a versão portátil ou a pasta executável; para gerar o instalador,
use um ambiente de compilação cuja política permita o auxiliar do NSIS.

## Verificações

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## Estrutura

- `src/main`: ciclo de vida da aplicação, janela e handlers IPC.
- `src/preload`: ponte segura e tipada entre Electron e Renderer.
- `src/renderer`: interface React, estilos Tailwind e componentes.

O Renderer recebe somente métodos explicitamente expostos pela Preload. O acesso a Node.js fica desativado, com isolamento de contexto e sandbox habilitados.

O projeto utiliza componentes compartilhados e ícones Lucide. Dados e preferências
permanecem no SQLite local, acessível pelo Renderer somente por IPC.

## Preferências da interface

Em Configurações, é possível escolher o tema claro ou escuro, a densidade das tarefas,
a visualização inicial e a redução de animações. A preferência de movimento reduzido
do sistema operacional também é respeitada. As mudanças são salvas automaticamente
no SQLite local, usando a ponte IPC existente. O tema salvo em versões anteriores
é preservado na primeira leitura.

Os nomes e as cores dos quatro níveis de prioridade podem ser editados. Use
**Salvar prioridades** para aplicar; **Restaurar padrões** carrega os valores
originais no formulário antes de salvar. A personalização preserva os valores
internos, a ordem de urgência e os dados das tarefas. As cores do texto são ajustadas
para manter contraste nos dois temas. As configurações existentes de status e tags
permanecem disponíveis na mesma página.

`npm test` valida a persistência após reabrir o banco, a preservação de tarefas e
sessões de tempo, a rejeição de preferências inválidas e o contraste das cores.
Os testes usam um banco temporário isolado e exigem Node.js 22.13 ou superior
com `node:sqlite` disponível.

O roteiro automatizado `tests/preferences.electron.cjs` exercita a interface e o IPC
reais com outro perfil temporário e gera capturas em `tests/artifacts/` (ignorado
pelo Git). Execute após `npm run build`. Em PowerShell:

```powershell
$env:ELECTRON_RUN_AS_NODE = $null
.\node_modules\electron\dist\electron.exe tests/preferences.electron.cjs
```

O roteiro também verifica criação e seleção de perfis, exportação de JSON,
cancelamento e confirmação de restauração, preservação das preferências e retorno
à seleção ao recarregar a aplicação. As caixas de escolha de arquivos são
substituídas por caminhos temporários durante esse teste automatizado.

## IA experimental

Em **Configurações → Assistente GuiL · Experimental**, informe uma API key
da OpenAI, escolha o modelo (padrão: `gpt-4.1-mini`) e clique em
**Ativar assistente GuiL**. A chave e a conexão são validadas antes da ativação.
Se a validação falhar, nenhuma alteração é salva. Crie uma chave em
[OpenAI API keys](https://platform.openai.com/api-keys). O uso da API pode consumir
créditos da conta; o restante do aplicativo continua disponível offline.

A aba **Assistente GuiL** aparece apenas nos perfis com a integração ativada.
**Desativar assistente** oculta a aba e mantém a chave salva; ao reativar, a conexão
é validada novamente. **Remover chave** desativa a integração e apaga a credencial.
Configurações antigas sem validação precisam ser reativadas uma vez.

Na página **Assistente GuiL**, pergunte “atividades pra hoje”, “o que tenho para amanhã?”
ou peça “amanhã tenho que fazer uma atividade da escola, com prazo até segunda”.
O agente consulta as tarefas reais do perfil aberto e pode criar tarefas com título,
descrição, início, prazo e prioridade. Também edita nome, descrição, status, tags,
início e prazo (com horários), prioridade, estimativa de tempo e conclusão automática
por subtarefas. Pode associar/desassociar tags e criar tags solicitadas que ainda
não existem, respeitando os limites do app. A exclusão fica exclusivamente com o
usuário na interface; nenhuma ferramenta de exclusão é disponibilizada ao modelo.
Antes de editar, o agente consulta a tarefa atual e preserva os campos não pedidos.
Status e demais propriedades são salvos juntos, com validação e transação.
Exemplos: “marque a tarefa de matemática como concluída”, “troque o prazo da
atividade para segunda” e “adicione a tag Escola e altere a descrição”.
As criações aparecem no chat com os dados efetivamente gravados e nas visualizações
do aplicativo ao abri-las. Confira as datas, pois a IA pode interpretar pedidos errado.

O assistente se limita a consultas, cadastros e edições de tarefas. Perguntas gerais, como
“como fazer um for em Python?”, recebem um redirecionamento para as funções do
aplicativo. Pedidos como “crie uma tarefa para estudar Python amanhã” continuam
permitidos. As respostas de redirecionamento e esclarecimento são textos fixos do app.

Também é permitido pedir conteúdo de planejamento na descrição. Por exemplo,
“cria uma atividade de estudar Python, com alguns assuntos na descrição” cadastra
“Estudar Python” com tópicos sugeridos, sem exigir datas ou prioridade. Uma atividade
identificável já é suficiente para criar a tarefa; campos opcionais ficam vazios.

A integração usa a [Responses API e ferramentas](https://developers.openai.com/api/docs/guides/function-calling)
da OpenAI. Mensagens e tarefas consultadas são enviadas somente ao usar o chat.
As datas relativas usam o calendário e o fuso local do computador. Sem horário
informado, um prazo termina no fim do dia. **Interromper** cancela a solicitação;
cadastros e edições já concluídos permanecem salvos e são indicados no chat.

A chave é criptografada com o `safeStorage` do Electron e armazenada por perfil em
`userData/data/credentials/`, fora do SQLite e dos backups JSON. Não é devolvida à
interface após salvar. Sem armazenamento seguro, a chave não é salva nem utilizada.
A exclusão do perfil também remove sua credencial. O histórico do chat fica apenas
na memória durante a sessão; **Nova conversa** limpa esse histórico sem apagar tarefas.
Os pedidos usam `store: false`; isso não altera as políticas de retenção da OpenAI.

## Perfis locais e backup

Ao abrir o GuiL, selecione um perfil ou use **Adicionar perfil**. Cada perfil possui
nome e foto opcional (PNG, JPEG ou WebP de até 2 MB), sem login. **Gerenciar perfis**
permite alterar nome e foto. O botão no rodapé da barra lateral retorna à seleção
e pausa o cronômetro em execução. Tarefas, status, tags, tempo e preferências ficam
em bancos SQLite separados; o primeiro perfil conserva o banco das versões anteriores.

A criação e a edição oferecem seis avatares locais em
`src/renderer/src/assets/imagens/`. Novos arquivos PNG nessa pasta passam a aparecer
nas escolhas ao recompilar o app. Também é possível importar uma foto pessoal.
Em **Gerenciar perfis → Editar perfil → Excluir perfil**, confirme a remoção do
cadastro, banco e cópias de recuperação daquele perfil. Os demais perfis e arquivos
de backup exportados são preservados. É possível excluir o último perfil e começar
novamente pela opção **Adicionar perfil**.

Em **Configurações → Backup e recuperação**, exporte e importe arquivos JSON do
perfil selecionado. O arquivo contém tarefas e subtarefas, associações com tags,
status personalizados, sessões e ajustes de tempo e configurações persistidas.
O cadastro dos perfis (nomes e fotos) permanece separado do backup de tarefas.

A importação aceita o formato GuiL versão 1, até 50 MB. Antes de solicitar
confirmação, verifica estrutura, tipos, checksum SHA-256, referências, duplicidades,
datas e preferências em um banco temporário. A restauração substitui os dados do
perfil atual em uma transação, sem mesclar registros; importar novamente o mesmo
backup não duplica tarefas. Os demais perfis são preservados. Os cronômetros do
backup ficam pausados, mantendo o tempo acumulado até a exportação.

Antes da substituição, uma cópia JSON dos dados atuais é gravada em
`userData/data/recovery/<id-do-perfil>/`. O caminho completo aparece ao concluir.
Para desfazer uma restauração, importe essa cópia pelo mesmo fluxo. Se a cópia
de segurança ou a transação falhar, a substituição não é concluída. Mantenha também
uma cópia exportada fora da pasta do aplicativo para recuperação após perda do disco.

Os testes de `backup-profiles.test.mjs` cobrem migração do banco existente,
isolamento entre perfis, pausa do cronômetro, restauração completa, cópia anterior,
reimportação sem duplicatas e rejeição de arquivos inválidos sem alterar os dados.
