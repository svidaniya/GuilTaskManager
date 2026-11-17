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

A execução completa desse roteiro visual ainda precisa ser confirmada; a última
execução não foi autorizada no ambiente de desenvolvimento.
