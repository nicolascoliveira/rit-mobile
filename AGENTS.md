# Memória Persistente do RIT no Obsidian (Protocolo Obrigatório)

Este projeto mantém sua memória arquitetural, fluxos críticos, decisões e armadilhas resolvidas no Obsidian Vault em:
`C:\Users\user\Documents\Obsidian Vault\Projetos\RIT\`

> **Atenção:** `CLAUDE.md` ainda reflete a base legada (*openGym*). Para entender o ecossistema **RIT** (multi-tenant B2B, `portal/`, SQLite WAL, OTP Email+WhatsApp, Evolution API, Mercado Pago PIX, Oracle VPS 2, Android unificado), **consulte sempre o Obsidian primeiro**.

## Regras para Economizar Tokens em Toda Sessão

1. **Consulte o índice antes de explorar o repositório:**
   - No início de tarefas de arquitetura, bugs, deploy ou novas features no RIT, leia primeiro `Projetos/RIT/00-INDEX.md` (via MCP `obsidian-memory` → `obsidian_read_note`, ou leitura direta do arquivo).
   - Abra **apenas** a(s) nota(s) relevantes ao assunto da tarefa — nunca leia o vault inteiro nem a pasta `99-Arquivo/`.
   - Use `obsidian_search` (que retorna apenas trechos curtos) quando procurar um detalhe específico (ex.: `@lid`, `OCI`, `LGPD`, `PIX`).
2. **Verifique o frescor (`last_verified_commit`) antes de confiar cegamente:**
   - Use `obsidian_check_freshness` (ou compare `last_verified_commit` com `git log -n 1 --oneline`) quando uma nota tratar de arquivos que podem ter mudado recentemente.
   - **O código-fonte continua sendo a verdade final:** antes de editar qualquer função, leia o arquivo-fonte exato apontado pela nota.
3. **Atualize a memória apenas com o que realmente importa:**
   - Ao concluir mudanças estruturais (nova tabela SQLite, nova rota importante, mudança de fluxo de auth/WhatsApp/PIX/deploy, nova decisão ou bug difícil resolvido), ative a skill `rit-memory` (`.agents/skills/rit-memory/SKILL.md`) para atualizar a nota correspondente e o `last_verified_commit`.
   - **Nunca** escreva logs verbosos de sessão nas notas principais nem salve senhas, tokens, `.env` ou chaves SSH no Obsidian.

## Mapa de Código e Raio de Impacto (CodeGraph MCP)

O repositório mantém um índice AST/grafo local em `.codegraph/` (ignorado no Git) servido pelo MCP `codegraph` (`codegraph_explore`):

1. **Use o CodeGraph antes de varrer arquivos grandes:**
   - Em arquivos extensos (`api/saas-routes.js`, `api/server.js`, `portal/src/views/GymPanel.jsx`) ou ao rastrear dependências entre módulos, consulte `codegraph_explore` (ou CLI `codegraph callers` / `codegraph impact` / `codegraph affected`) para localizar símbolos, chamadores e o raio de impacto antes de editar.
2. **Controle de contexto (evite inflar a conversa):**
   - Faça consultas curtas e específicas por símbolo/área — não despeje áreas amplas sem necessidade.
   - Depois de localizar o trecho pelo grafo, leia apenas as linhas exatas do arquivo-fonte antes de editar.
3. **Ordem de uso recomendada:**
   - **Obsidian (`obsidian-memory`)** → contexto arquitetural, infra, regras de negócio e armadilhas.
   - **CodeGraph (`codegraph`)** → navegação precisa no código, chamadores e impacto de alterações.
   - **Arquivo-fonte + testes** → verdade final antes de editar e validação após editar (`codegraph sync` se o índice ficar defasado após grandes refatorações).
