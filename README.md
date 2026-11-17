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
npm run lint
npm run build
```

## Estrutura

- `src/main`: ciclo de vida da aplicação, janela e handlers IPC.
- `src/preload`: ponte segura e tipada entre Electron e Renderer.
- `src/renderer`: interface React, estilos Tailwind e componentes.

O Renderer recebe somente métodos explicitamente expostos pela Preload. O acesso a Node.js fica desativado, com isolamento de contexto e sandbox habilitados.

O projeto está configurado para adicionar componentes shadcn/ui e ícones Lucide. Os dados e recursos de persistência serão implementados nas próximas demandas.
