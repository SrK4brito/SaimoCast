# SaimoCast

Sala privada para até **quatro pessoas** assistirem juntas à distância, cada uma na sua casa.
Vídeo sincronizado, compartilhamento de tela, escolha de link, chat, fila e histórico — sem instalar
nada e sem cadastro obrigatório.

## O que tem

- **Sala privada** com convite numérico de 10 dígitos que expira em 12 horas. Limite de **4 pessoas**
  (1 anfitrião + até 3 convidados).
- **Vídeo sincronizado** com YouTube (IFrame Player API), Vimeo (SDK oficial) e mídia direta
  (`<video>`/`<audio>`): play, pausa, avanço e fim em sincronia para todos.
- **Compartilhar tela** por WebRTC, com áudio da tela e microfone opcionais.
- **Escolher link**: links suportados tocam no player sincronizado; os demais viram um cartão
  “Abrir link” para cada pessoa abrir no próprio navegador.
- **Fila de vídeos**, votação para pular, chat da sala e histórico do que passou.
- **Sessão anônima** (Supabase Auth) — ninguém cria conta. A mídia não passa pelo servidor.

## Stack

- Vite + React + TypeScript
- Supabase (Postgres, Auth anônimo, Realtime com canais privados)
- WebRTC (STUN público; TURN opcional por variável de ambiente)
- `lucide-react` para ícones

## Rodar localmente

```bash
npm install
npm run dev
```

Copie `.env.example` para `.env.local` e preencha:

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Sim | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Sim | Chave pública (anon ou publishable). Nunca use `service_role` |
| `VITE_BASE_PATH` | Não | Caminho base do Vite (padrão `./`) |
| `VITE_TURN_URLS`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` | Não | Servidor TURN para redes restritas |
| `VITE_STUN_URLS` | Não | Lista de STUN, separada por vírgula |

## Configurar o Supabase

1. Crie um projeto no Supabase.
2. Abra **SQL Editor**, cole todo o conteúdo de `supabase/schema.sql` e execute.
3. Ative **Authentication → Sign In / Providers → Anonymous Sign-Ins**.
4. Opcional: desative “Allow public access to channels” em Realtime Settings.
5. Coloque a URL e a chave pública em `.env.local`.

O `schema.sql` já aplica o limite de **4 membros** por sala na função `join_room`. Se o seu projeto
já tinha o schema antigo, execute o arquivo de novo: as funções usam `create or replace` e
`join_room` passa a aceitar até 4 pessoas.

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Typecheck + build de produção em `dist/` |
| `npm run preview` | Pré-visualiza o build |
| `npm test` | Testes unitários (Vitest) |
| `npm run typecheck` | Só a checagem de tipos |

## Deploy

O build é estático e usa caminhos relativos (`base: './'`), então funciona em GitHub Pages,
Netlify, Vercel ou qualquer hospedagem estática. O workflow em `.github/workflows/deploy.yml` publica
o `dist/` no GitHub Pages; configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nos Secrets do
repositório.

## Limites conhecidos

- Compartilhamento de tela e voz usam uma conexão WebRTC direta por participante. Em salas com mais
  de duas pessoas, a transmissão ao vivo é negociada com o primeiro outro participante presente.
- Vídeo sincronizado, escolher link, chat, fila e histórico funcionam para todos na sala (até 4).
- O app não raspa sites, não contorna DRM, paywall ou bloqueio de incorporação e não hospeda conteúdo.
