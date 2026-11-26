# GuiL

Gerenciador pessoal de tarefas, desenvolvido com Electron, React, TypeScript e Vite.

## Desenvolvimento

```bash
npm install
npm run dev
```

O Electron-Vite inicia os processos Main, Preload e Renderer. Alterações no Renderer são atualizadas pelo Vite durante o desenvolvimento.

## Notificações

Importe `notify` de `src/services/notifications.ts` no backend ou de
`src/renderer/src/services/notifications.ts` no front, usando o caminho relativo
ao arquivo chamador. A chamada é igual nos dois lados:

```ts
await notify({
  title: 'Tarefa disponível',
  description: 'Clique para abrir os detalhes.',
  sound: 'generic',
  volume: 60,
  icon: 'C:/meus-icones/tarefa.png',
  target: { section: 'home', taskId: tarefa.id },
  onlyWhenMinimized: true
})
```

Somente `title` e `description` são obrigatórios. As opções adicionais são:

| Opção | Comportamento |
| --- | --- |
| `sound` | `generic` (padrão), `pomodoro`, `attention` ou `none`. |
| `volume` | De 0 a 100. Se omitido, usa o volume configurado no app. |
| `icon` | Caminho absoluto de um arquivo local ou URL `data:image/...`. Se omitido, usa o ícone do app. |
| `target` | Abre uma tela ao clicar: `home`, `routines`, `pomodoro`, `appearance` ou `ai`. Em `home`, pode incluir `taskId` para abrir os detalhes. |
| `soundOnly` | `true` toca apenas o som, sem notificação visual. O padrão é `false`. |
| `onlyWhenMinimized` | `true` emite som e notificação somente com a janela minimizada ou oculta na bandeja. O padrão é `false`. |

Exemplo de áudio sem aviso visual: `await notify({ title: '', description: '', soundOnly: true })`.
No backend, o envio depende da janela do Electron e a Promise confirma o
encaminhamento ao front. No front, ela aguarda a exibição e o início do áudio.
Trate rejeições com `try/catch` ou `.catch()`. O clique funciona enquanto o app está em execução.
O suporte visual a ícones depende do sistema operacional, conforme a
[documentação do Electron](https://www.electronjs.org/docs/latest/api/notification).

## API local (demandas 02 a 04 da versão 1.3.0)

O Electron inicia o Express no processo principal, antes da janela. O terminal
mostra `API local: http://127.0.0.1:<porta>`; `GET /health` responde
`{"data":{"status":"ok"}}` após `$connect()` do Prisma e aplicação das migrations. Configure a porta em `.env`
(copie `.env.example`) ou nas variáveis do processo: `GUIL_API_PORT=0` escolhe uma
porta livre. O servidor escuta somente em loopback e encerra junto com o app.
No Windows, use **Sair** na bandeja; fechar a janela apenas a oculta.

A estrutura segue `routes → controllers → services → models → Prisma`, com o
servidor em `src/server.ts`. O cliente HTTP do renderer continua centralizado
em `src/renderer/src/api/client.ts`; CORS e CSP permitem o acesso local.

## Prisma no Electron

O projeto usa Prisma 7 com o adapter oficial `@prisma/adapter-better-sqlite3`
e `better-sqlite3`. As consultas não usam o query engine nativo do Prisma 6.
O main continua CommonJS; `src/prisma/schema.prisma` usa `prisma-client`, output
explícito em `src/prisma/generated/` e `moduleFormat = "cjs"`. O código gerado
é ignorado pelo Git e compilado pelo Vite. `src/prisma/client.ts` é o único
arquivo que instancia o client e seu adapter; os models reutilizam essa instância.

`src/config/api.ts` monta os caminhos dentro de `app.getPath('userData')/api`,
em dev e produção. Cada perfil usa `profiles/<id>.sqlite`; `profiles.json` guarda
seu cadastro e `selected-profile.json` guarda a seleção. `guil.sqlite` é o banco
de inicialização, sem dados dos perfis. Cada banco nasce do zero: a migration
inicial cria as dez entidades e o app inicializa os status padrão.
A troca de perfil encerra o cronômetro, desconecta o client e abre o próximo
banco. Há somente um Prisma Client ativo, criado pelo mesmo arquivo único.
`prisma.config.ts` configura schema, diretório de migrations e datasource da CLI.
Em dev, a CLI usa o diretório de configuração do usuário com o nome `guil`.
Para um userData personalizado, indique `GUIL_API_USER_DATA_PATH` absoluto no
ambiente da CLI. O app sempre usa o userData fornecido pelo Electron.

```powershell
npm ci
npm run prisma:generate
npm run prisma:validate
npm run dev
```

`better-sqlite3` precisa ser recompilado para o ABI do Electron instalado.
`npm run native:rebuild` executa `electron-builder install-app-deps`; instalação,
dev e build já incluem esse passo e a geração do client. O empacotador também
recompila dependências nativas (`npmRebuild: true`) e deixa `better-sqlite3` fora
do asar. Use Node.js 22.13+ ou 24 LTS para os comandos de desenvolvimento.
Se não houver binário pré-compilado, no Windows instale Python 3 e Visual Studio
Build Tools com **Desktop development with C++**, MSVC e Windows SDK.
Se o Python não estiver no PATH, defina `NODE_GYP_FORCE_PYTHON` com o caminho do
`python.exe` antes do rebuild. Veja os [pré-requisitos do node-gyp](https://github.com/nodejs/node-gyp#on-windows).

```powershell
npm run native:rebuild
npm run test:api
npm run build:win:unpack
$env:ELECTRON_RUN_AS_NODE = $null
.\node_modules\electron\dist\electron.exe tests/local-api.electron.cjs
.\node_modules\electron\dist\electron.exe tests/local-api.electron.cjs --packaged=dist/windows/win-unpacked/resources/app.asar
```

`npm test` e `npm run test:api` usam o Electron em modo Node para corresponder ao
ABI do módulo recompilado. O teste de integração usa userData temporário e valida
`$connect()`, criação dos bancos, CRUD e isolamento dos perfis, `/health`, CSP/CORS e liberação da
porta ao sair. O argumento `--packaged` carrega os arquivos do pacote em modo de
produção. Para verificar o executável, abra `dist/windows/win-unpacked/guil.exe`,
consulte `/health` no endereço anunciado pelo terminal e confirme o arquivo
`api/guil.sqlite` dentro do userData do aplicativo. Encerre por **Sair** na bandeja.

A inicialização abre o arquivo novo via Prisma, aplica `prisma migrate deploy`
e só então libera a API. `models/migrations.ts` executa a CLI em um processo
encerrado antes da abertura da janela. A CLI Prisma está em `dependencies` e o
pacote inclui schema, migrations e o schema-engine necessário ao Migrate; as
consultas continuam usando o adapter, sem query engine Rust. Caminhos e ambiente
ficam em `config/api.ts` e `config/prisma-runtime.config.cjs`. Não há conversão
ou leitura do banco legado. Feche o app antes de gerar migrations novas:

```powershell
npm run prisma:migrate -- --name minha_alteracao
npm run prisma:generate
```

## Modelos e CRUD da demanda 03

Cada linha abaixo tem `models/<nome>.model.ts`, `services/<nome>.service.ts`,
`controllers/<nome>.controller.ts` e `routes/<nome>.routes.ts`.

| Tabela de origem (referência) | Modelo / nome base | Coleção HTTP | Identificador / filtros GET |
| --- | --- | --- | --- |
| app_settings | AppSetting / appSetting | `/settings` | chave; `key` |
| task_statuses | TaskStatus / taskStatus | `/task-statuses` | nome; `name` |
| tasks | Task / task | `/tasks` | UUID; `statusName`, `parentTaskId`, `priority` |
| tags | Tag / tag | `/tags` | UUID; `name` |
| task_tags | TaskTag / taskTag | `/task-tags` | `taskId/tagId`; ambos como filtro |
| time_entries | TimeEntry / timeEntry | `/time-entries` | UUID; `taskId` |
| time_adjustments | TimeAdjustment / timeAdjustment | `/time-adjustments` | UUID; `taskId` |
| task_templates | TaskTemplate / taskTemplate | `/task-templates` | UUID; `name` |
| task_routines | TaskRoutine / taskRoutine | `/task-routines` | UUID; `name` |
| routine_executions | RoutineExecution / routineExecution | `/routine-executions` | `itemId/occurrenceAt`; `itemId`, `taskId` |

Os nomes físicos novos são os nomes dos modelos, com campos camelCase, sem aliases
para estruturas antigas. A tabela técnica `schema_migrations` do legado não é uma
entidade: o Prisma mantém seu próprio histórico `_prisma_migrations`. Perfis, que
hoje são arquivos JSON, não ganham uma tabela nesta demanda.

Templates mantêm `tagIds` e `subtasks` em JSON; rotinas expõem os campos existentes
em colunas e mantêm `items` e `pausedItemStates` em JSON. Não foi criada uma tabela
especulativa de itens. Por isso, `RoutineExecution.itemId` é validado pelos services
contra os itens das rotinas, enquanto `taskId` possui chave estrangeira. A exclusão
de uma rotina ou de seus itens limpa as execuções correspondentes.

Todas as coleções oferecem `GET /colecao`, `POST /colecao`, e `GET`, `PUT`, `DELETE`
em `/colecao/:id`. Para as duas chaves compostas, use os dois segmentos indicados
na tabela; codifique `occurrenceAt` em URL. `PUT` aceita os campos editáveis enviados,
preservando os omitidos. `POST` retorna 201; os demais retornam 200, inclusive DELETE
com o registro removido. O corpo de sucesso sempre é `{ "data": ... }`, inclusive
em `/health`. Erros são `{ "error": { "code": "...", "message": "..." } }`:
400 para entrada inválida, 404 para registro ausente e 409 para conflitos.

Exemplo de criação: `POST /tasks` com `{ "title": "Estudar" }`. O status inicial é
selecionado pelo service; o nome da relação no contrato novo é `statusName`.
`GET /tasks/pending`, `PATCH /tasks/:id/done` e `PATCH /tasks/:id/pending` usam os
papéis dos status, sem depender dos nomes padrão. A conclusão preenche `completedAt`,
pausa o cronômetro e pode concluir o pai configurado para conclusão por subtarefas.
Use `parentTaskId=null` na query para listar apenas tarefas principais.

Status e configurações usam suas chaves naturais, sem um ID artificial. Para remover
um status em uso, informe `?replacement=<nome>`; status com função especial e o mínimo
de status são protegidos. Tags respeitam os limites existentes e seus nomes são
comparados sem diferenciar maiúsculas. `POST /task-tags` recebe `{ "taskId": "...",
"tagId": "..." }`. A exclusão de tags limpa também referências em templates e rotinas.

`POST /time-entries` recebe `taskId`, `startedAt` opcional e `endedAt` opcional/nulo;
sem término, inicia uma sessão. Encerre com PUT e uma data ISO de término. Só existe
uma sessão ativa, mesmo com pedidos concorrentes. Ajustes de tempo precisam de
`seconds` diferente de zero. Datas devem ser ISO com fuso; datas invertidas,
identificadores inválidos, campos desconhecidos e referências ausentes são rejeitados.
`models/database.ts` mantém as operações de vários models na mesma transação, sem
passar Prisma aos services. A demanda 04 também leva a geração automática das rotinas e as operações das
telas para esses services, usando as mesmas transações e models.

Para validar as dez entidades contra um banco temporário novo, execute
`npm run test:api`. O roteiro de Electron acima também verifica criação, consulta,
conclusão e exclusão de uma tarefa pelo client HTTP, em dev ou no pacote indicado.

Validação da demanda 03: migration inicial, CRUD das dez entidades, concorrência
de sessões e testes de Electron com `app.asar` aprovados; build, TypeScript e lint
da API também aprovados. Os testes legados de persistência foram substituídos por fluxos HTTP na demanda 04.
A suíte geral ainda apresenta três falhas anteriores no carregador dos testes de
notificações (`require is not defined`), fora da persistência.

## Migração dos fluxos para HTTP (demanda 04)

`src/renderer/src/api/data.ts` reúne os métodos usados pelas telas e utiliza o
único transporte HTTP, `api/client.ts`. As telas não acessam dados por IPC nem
por localStorage. O preload mantém somente URL da API, versão e integrações
nativas de janela, arquivos, inicialização e notificações.

O renderer envia `X-Profile-Id` nas operações de dados. A API rejeita com 409
(`PROFILE_CHANGED`) pedidos de um perfil que já foi trocado. Controllers,
trocas de banco e processamento periódico compartilham a mesma fila; uma
requisição iniciada antes da troca termina no banco correto.

Além dos CRUDs, as operações das telas usam:

| Operação | Rotas |
| --- | --- |
| Cadastro e seleção de perfis | `/profiles`, `/profiles/selected`, `/profiles/:id/activate`, `/profiles/leave` |
| Tarefas com tags, subtarefas e progresso | `/workspace/tasks` |
| Cronômetro e totais | `/tracker`, `/tracker/:id/start`, `/tracker/:id/pause`, `/tracker/:id` |
| Preferências | `PUT /settings/:id/value` |
| Restaurar status | `POST /task-statuses/reset` |
| Duplicar template / gerar tarefa | `POST /task-templates/:id/duplicate`, `POST /task-templates/instantiate` |
| Salvar / pausar rotina | `POST /task-routines/save`, `PATCH /task-routines/:id/paused` |

O processamento das rotinas fica nos services: executa ao salvar e ativar o
perfil, e a cada minuto enquanto ele estiver ativo. Criação da tarefa e registro
da ocorrência são transacionais; ocorrências concluídas não são repetidas e
falhas podem ser tentadas novamente. O main recebe apenas os resultados para
mostrar as notificações nativas. Sair do perfil pausa suas sessões de tempo.

`src/main/database.ts`, `src/main/profiles.ts` e seus canais IPC de dados foram
removidos. O driver antigo era `node:sqlite`, embutido no Node; nenhuma dependência
precisou ser removida ou adicionada. O schema e as migrations não mudaram.

`npm test` inclui `tests/migration-flows.test.mjs`, que exercita os métodos HTTP
reais do renderer, módulo por módulo, com bancos temporários novos: perfis,
preferências/Pomodoro, status/tags, tarefas/subtarefas, cronômetro, templates e
rotinas. Os testes Electron descritos acima verificam a interface e o pacote.

Validação da demanda 04: build e TypeScript aprovados; fluxos HTTP aprovados;
interface real do Electron aprovada; pacote Windows gerado em
`dist/demanda04-check/win-unpacked/` e testado com `/health`, CRUD, isolamento de
perfis e liberação da porta. A suíte geral ficou com 43 testes aprovados e as
três falhas anteriores de notificações descritas acima. O lint das camadas da
API, client HTTP, preload e testes da migração passou.

Para repetir o teste do pacote gerado nesta validação:

```powershell
$env:ELECTRON_RUN_AS_NODE = $null
.\node_modules\electron\dist\electron.exe tests/local-api.electron.cjs --packaged=dist/demanda04-check/win-unpacked/resources/app.asar
```

## Como criar uma nova entidade

Defina primeiro os campos e relações no schema, gere a migration com a CLI e rode
`prisma:generate`. O SQL da migration é gerado pelo Prisma; não escreva SQL manual.
Depois siga as quatro camadas, usando o mesmo nome base:

1. **Model:** crie `models/exemplo.model.ts` com `create`, `findAll`, `findById`,
   `update` e `remove`, usando `database()` de `models/database.ts`. Todo acesso ao
   Prisma fica aqui; auxiliares precisam atender a um uso real.
2. **Service:** crie `services/exemplo.service.ts` com regras de negócio. Chame os
   models e, quando houver alterações relacionadas, coordene-as com `atomic()`.
   Não receba `req`/`res` nem importe o client gerado.
3. **Controller:** crie `controllers/exemplo.controller.ts`, valide parâmetros,
   query e corpo com os helpers de `controllers/validation.ts`, chame o service e
   devolva `{ data }`. Use `ApiError` para erros previstos.
4. **Routes:** crie `routes/exemplo.routes.ts`, mapeie verbos/caminhos aos controllers
   e registre o router em `routes/index.ts`, já montado pelo servidor. Envolva os
   handlers com `serialize()` para validar o perfil e serializar acesso ao banco.

Inclua testes HTTP para CRUD, validações, relações e regras da entidade em um banco
novo, usando um perfil ativo e o cabeçalho `X-Profile-Id`.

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
do aplicativo instalado; não leva os dados dentro do executável.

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
permanecem no SQLite local, acessível pelo Renderer somente pela API HTTP.

## Preferências da interface

Em Configurações, é possível escolher o tema claro ou escuro, a densidade das tarefas,
a visualização inicial e a redução de animações. A preferência de movimento reduzido
do sistema operacional também é respeitada. As mudanças são salvas automaticamente
no SQLite do perfil, usando a API local. Não há leitura nem conversão de
preferências ou bancos de versões anteriores.

Os nomes e as cores dos quatro níveis de prioridade podem ser editados. Use
**Salvar prioridades** para aplicar; **Restaurar padrões** carrega os valores
originais no formulário antes de salvar. A personalização preserva os valores
internos, a ordem de urgência e os dados das tarefas. As cores do texto são ajustadas
para manter contraste nos dois temas. As configurações existentes de status e tags
permanecem disponíveis na mesma página.

`npm test` valida a persistência após reabrir o banco, a preservação de tarefas e
sessões de tempo, a rejeição de preferências inválidas e o contraste das cores.
Os testes usam um banco temporário isolado e exigem Node.js 22.13 ou superior
e o rebuild de `better-sqlite3` para o Electron concluído.

O roteiro automatizado `tests/preferences.electron.cjs` exercita a interface e a API HTTP
reais com outro perfil temporário e gera capturas em `tests/artifacts/` (ignorado
pelo Git). Execute após `npm run build`. Em PowerShell:

```powershell
$env:ELECTRON_RUN_AS_NODE = $null
.\node_modules\electron\dist\electron.exe tests/preferences.electron.cjs
```

Para executar somente a verificação da demanda 01, acrescente
`--legacy-features-only` ao comando do Electron acima.

O roteiro também verifica criação e seleção de perfis, os avisos das funções
indisponíveis, preservação das preferências e retorno à seleção ao recarregar.

## Funções indisponíveis

A importação e exportação de backup e o chat com IA foram removidos na demanda 01
da versão 1.3.0. Os botões de backup, a aba **Assistente GuiL** e o acesso ao
assistente nas configurações exibem **Funcionalidade indisponível** pelo componente
compartilhado `FeatureUnavailable`. Não há canais IPC ou API no preload para essas
funções. Nenhuma dependência era exclusiva delas; o `package.json` foi preservado.

## Perfis locais

Ao abrir o GuiL, selecione um perfil ou use **Adicionar perfil**. Cada perfil possui
nome e foto opcional (PNG, JPEG ou WebP de até 2 MB), sem login. **Gerenciar perfis**
permite alterar nome e foto. O botão no rodapé da barra lateral retorna à seleção
e pausa o cronômetro em execução. Tarefas, status, tags, tempo e preferências ficam
em bancos SQLite separados, criados pelo Prisma, sem aproveitar bancos antigos.

A criação e a edição oferecem seis avatares locais em
`src/renderer/src/assets/imagens/`. Novos arquivos PNG nessa pasta passam a aparecer
nas escolhas ao recompilar o app. Também é possível importar uma foto pessoal.
Em **Gerenciar perfis → Editar perfil → Excluir perfil**, confirme a remoção do
cadastro e banco daquele perfil. Os demais perfis são preservados. É possível excluir o último perfil e começar
novamente pela opção **Adicionar perfil**.

Os testes de `profiles.test.mjs` cobrem bancos novos, isolamento entre perfis,
pausa do cronômetro, reabertura, edição e exclusão de perfis.
