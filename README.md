# FocusFlow

Projeto separado em duas partes:

- `FRONTEND/focusflow` — interface Next.js
- `BACKEND` — serviço local Node.js/Express para backup manual
- `docs` — arquitetura, MVP, requisitos e roadmap

## Iniciar pela Área de Trabalho

Execute o atalho **FocusFlow** na Área de Trabalho. Ele inicia os serviços que ainda não estiverem rodando e abre o app no Chrome (ou no navegador padrão disponível).

O script de inicialização fica em `scripts/start-focusflow.sh`; os logs ficam em `~/.local/state/focusflow/logs/`.

## Executar frontend

```bash
cd FRONTEND
npm run dev
```

Acesse http://localhost:3000.

Se o backend estiver em outra porta, copie `FRONTEND/focusflow/.env.example` para `.env.local`, altere `NEXT_PUBLIC_BACKEND_URL` e reinicie o frontend.

## Executar backend

```bash
cd BACKEND
npm run dev
```

A API fica disponível em http://localhost:3001/api/health.

Mantenha esse terminal aberto enquanto usa o backend. Inicie o serviço uma vez; outra instância não consegue reutilizar a mesma porta. Os dados ficam em `BACKEND/data/state.json` e não devem ser publicados.

Endpoints:

- `GET /api/health` — estado do serviço
- `GET /api/state` — obter backup local
- `PUT /api/state` — gravar backup local

O frontend usa LocalStorage como fonte principal. No painel, a seção **Backup local** envia ou restaura os dados manualmente. Login e sincronização pela internet ainda não estão habilitados.
