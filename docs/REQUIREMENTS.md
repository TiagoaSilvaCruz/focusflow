# Requisitos do FocusFlow

## Requisitos funcionais

- RF01: Criar e visualizar tarefas com título obrigatório e categoria
- RF02: Concluir, reabrir, filtrar e remover tarefas
- RF03: Criar, visualizar e remover anotações
- RF04: Usar timer Pomodoro e contabilizar tempo somente quando ativo
- RF05: Ver progresso diário, conclusões semanais e minutos de foco dos últimos sete dias
- RF06: Definir categoria de foco da semana
- RF07: Ativar notificações de conclusão se o navegador permitir
- RF08: Manter dados localmente, operar offline após o primeiro acesso e oferecer backup manual com backend local
- RF09: Alternar tema claro/noturno e preservar a preferência

## Requisitos não funcionais

- Navegadores modernos com JavaScript, LocalStorage, Service Worker e notificações quando suportados
- Layout responsivo para celular, tablet e desktop
- Validação de formato e migração de dados anteriores no LocalStorage
- API local limitada a loopback; backup protegido contra JSON inválido, campos excessivos e origens externas
- Não expor a API sem autenticação e autorização adequadas

## Regras de negócio

- Tarefa requer título não vazio, estado concluída/pendente e uma categoria conhecida
- Tempo de foco só acumula enquanto o Pomodoro está ativo
- Notificações dependem de permissão explícita do usuário
- Restaurar o backup substitui os dados locais somente após confirmação
