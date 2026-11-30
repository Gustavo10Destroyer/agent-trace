# Agent Trace para Codex

Plugin local para registrar notas, acompanhar status, consultar a timeline e
editar quadros kanban no Agent Trace. A integração usa o MCP de uma instância
do daemon em `http://127.0.0.1:4319` por padrão.

Com Bun e Codex no `PATH`, execute na raiz do checkout:

```bash
codex plugin marketplace add ./codex-marketplace
codex plugin add agent-trace@agent-trace-local
```

Abra uma sessão nova e revise os hooks em `/hooks` para atribuir ações à
conversa, recuperar o contexto após compactação e registrar contagens de
tokens. Se precisar de outro endereço ou autenticação, defina
`AGENT_TRACE_URL` e `AGENT_TRACE_TOKEN` no ambiente do Codex.

O cache e a fila ficam em `~/.cache/agent-trace/codex.db` por padrão e
respeitam `XDG_CACHE_HOME`. `AGENT_TRACE_CODEX_DB` muda o caminho e aceita
`off` para desativar o armazenamento local.
