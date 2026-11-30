# Agent Trace Web

Painel React para consultar a timeline, acompanhar agentes e editar quadros kanban.

```bash
cd web
bun install --frozen-lockfile
bun run typecheck
bun run build
```

Use `bun run dev` em `web/` e abra `http://127.0.0.1:5173` para desenvolver. O
Vite encaminha `/api` e `/ws` ao daemon do Agent Trace em
`http://127.0.0.1:4319`. Para usar os dados e editar quadros, execute uma
instância compatível do daemon. O build gera `web/dist/` e pode ser servido na
mesma origem que a API e o WebSocket.

## Qualidade

Na raiz do repositório, rode `bun test` para testar o front-end e o plugin
Codex. Em `web/`, rode `bun run format` para formatar os arquivos versionáveis
ou `bun run format:check` para verificar a formatação. O GitHub Actions roda
esses checks, a verificação de tipos e o build nos PRs para `master`.
