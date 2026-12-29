# Arquitetura do FocusFlow

## Visão geral

Aplicação web responsiva com suporte PWA. O frontend funciona primeiro com dados locais, inclusive sem rede após o primeiro carregamento. Um backend local opcional permite criar e restaurar um backup manual.

## Tecnologias

- Frontend: Next.js, React, TypeScript e CSS
- Persistência offline: LocalStorage
- Aplicação instalável/offline: Web App Manifest e Service Worker
- Backend: Node.js e Express
- Backup do backend: arquivo JSON local, substituível por banco de dados numa futura implantação

## Camadas

- Interface: painel, tarefas, filtros, notas, timer, histórico e preferências
- Lógica: validação, estado da aplicação, foco semanal e notificações do navegador
- Persistência local: tarefas, notas, foco diário, tema e preferências
- Backend local: `GET /api/health`, `GET /api/state` e `PUT /api/state`

## Execução local

- Frontend em `http://localhost:3000`
- Backend em `http://localhost:3001`
- A URL do backend no frontend é `NEXT_PUBLIC_BACKEND_URL` (exemplo em `FRONTEND/focusflow/.env.example`).
- O backend grava em `BACKEND/data/state.json` por padrão. `FOCUSFLOW_STATE_FILE` e `PORT` podem mudar o destino e a porta.
- O backup é manual: enviar grava o estado local no backend; restaurar substitui os dados locais após confirmação.

## Segurança e expansão

O backend é limitado a loopback e aceita origens de desenvolvimento locais. A API ainda não autentica usuários e não deve ser exposta publicamente. Login, sincronização multiusuário/cloud e compartilhamento exigem provedor de identidade, banco remoto, política de autorização e implantação protegida.
