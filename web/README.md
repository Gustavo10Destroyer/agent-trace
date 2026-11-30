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
