# GuiL

Gerenciador pessoal de tarefas, desenvolvido com Electron, React, TypeScript e Vite.

## Desenvolvimento

```bash
npm install
npm run dev
```

O Electron-Vite inicia os processos Main, Preload e Renderer. Alterações no Renderer são atualizadas pelo Vite durante o desenvolvimento.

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
