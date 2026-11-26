# GuiL

Gerenciador pessoal de tarefas, desenvolvido com Electron, React, TypeScript e Vite.

## Desenvolvimento

```bash
npm install
npm run dev
```

O Electron-Vite inicia os processos Main, Preload e Renderer. Alterações no Renderer são atualizadas pelo Vite durante o desenvolvimento.

## API local (base da versão 1.3.0)

O Electron inicia o Express no processo principal, antes da janela. O terminal
mostra `API local: http://127.0.0.1:<porta>`; `GET /health` responde
`{"status":"ok"}` após `$connect()` do Prisma. Configure a porta em `.env`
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

`src/config/api.ts` monta o caminho `app.getPath('userData')/api/guil.sqlite`,
em dev e produção. O banco nasce vazio; o schema ainda não possui modelos.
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
`$connect()`, criação de `api/guil.sqlite`, `/health`, CSP/CORS e liberação da
porta ao sair. O argumento `--packaged` carrega os arquivos do pacote em modo de
produção. Para verificar o executável, abra `dist/windows/win-unpacked/guil.exe`,
consulte `/health` no endereço anunciado pelo terminal e confirme o arquivo
`api/guil.sqlite` dentro do userData do aplicativo. Encerre por **Sair** na bandeja.

Validação neste ambiente: geração/validação do Prisma, TypeScript, lint dos arquivos
alterados e compilação Vite aprovados. Rebuild nativo e execução ficaram bloqueados
pela ausência do Visual Studio Build Tools; conexão, `/health` e pacote executável
com Prisma 7 ainda precisam ser confirmados após instalar a ferramenta.

### Pendente para a demanda 03

Criar modelos, CRUDs e migrations. O app empacotado executará `prisma migrate deploy`
incluindo a CLI Prisma no pacote, pela rota oficial, aceitando o aumento de tamanho.
Hoje `prisma` permanece em `devDependencies` e é excluído explicitamente do pacote
(junto de `@prisma/engines`, pois há um peer opcional no client). Não há migrations, execução de
migrations na inicialização nem CLI incluída no pacote. Os scripts de desenvolvimento
`prisma:migrate` e `prisma:deploy` ficam disponíveis para a próxima demanda;
no Prisma 7, rode `prisma:generate` explicitamente após alterações no schema.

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
em bancos SQLite separados; o primeiro perfil conserva o banco das versões anteriores.

A criação e a edição oferecem seis avatares locais em
`src/renderer/src/assets/imagens/`. Novos arquivos PNG nessa pasta passam a aparecer
nas escolhas ao recompilar o app. Também é possível importar uma foto pessoal.
Em **Gerenciar perfis → Editar perfil → Excluir perfil**, confirme a remoção do
cadastro, banco e cópias de recuperação daquele perfil. Os demais perfis e arquivos
de backup exportados são preservados. É possível excluir o último perfil e começar
novamente pela opção **Adicionar perfil**.

Os testes de `profiles.test.mjs` cobrem migração do banco existente, isolamento
entre perfis, pausa do cronômetro, edição e exclusão de perfis.
