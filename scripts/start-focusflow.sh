#!/usr/bin/env bash
set -u

PROJECT_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
FRONTEND_DIR="$PROJECT_ROOT/FRONTEND/focusflow"
BACKEND_DIR="$PROJECT_ROOT/BACKEND"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/focusflow"
LOG_DIR="$STATE_DIR/logs"
mkdir -p "$LOG_DIR"

if ! command -v npm >/dev/null 2>&1; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  if [[ -s "$NVM_DIR/nvm.sh" ]]; then
    # Load Node installed through nvm for desktop launches without a shell profile.
    . "$NVM_DIR/nvm.sh"
  fi
fi

notify() {
  if command -v notify-send >/dev/null 2>&1; then
    notify-send "FocusFlow" "$1"
  else
    printf 'FocusFlow: %s\n' "$1"
  fi
}

port_is_open() {
  (echo >"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1
}

backend_works_on() {
  local port="$1"
  curl --silent --fail --max-time 2 "http://127.0.0.1:$port/api/health" |
    grep -q '"service":"FocusFlow backend"' &&
    curl --silent --fail --max-time 2 "http://127.0.0.1:$port/api/state" >/dev/null
}

frontend_works_on() {
  curl --silent --fail --max-time 2 "http://127.0.0.1:$1/" | grep -q 'FocusFlow'
}

BACKEND_PORT=""
for port in $(seq 3001 3010); do
  if backend_works_on "$port"; then
    BACKEND_PORT="$port"
    break
  fi
done

if [[ -z "$BACKEND_PORT" ]]; then
  for port in $(seq 3001 3010); do
    if ! port_is_open "$port"; then
      BACKEND_PORT="$port"
      (
        cd "$BACKEND_DIR"
        exec env PORT="$BACKEND_PORT" nohup npm run dev
      ) >>"$LOG_DIR/backend.log" 2>&1 </dev/null &
      echo "$!" >"$STATE_DIR/backend.pid"
      break
    fi
  done
fi

if [[ -z "$BACKEND_PORT" ]]; then
  notify "Não encontrei uma porta livre para o backend (3001–3010). Veja $LOG_DIR/backend.log."
  exit 1
fi

FRONTEND_PORT=""
if [[ "$BACKEND_PORT" == "3001" ]] && frontend_works_on 3000; then
  FRONTEND_PORT=3000
else
  for port in $(seq 3000 3010) 3011 3012 3013 3014 3015; do
    if [[ "$port" != "$BACKEND_PORT" ]] && ! port_is_open "$port"; then
      FRONTEND_PORT="$port"
      (
        cd "$FRONTEND_DIR"
        exec env NEXT_PUBLIC_BACKEND_URL="http://localhost:$BACKEND_PORT" nohup npm run dev -- --port "$FRONTEND_PORT"
      ) >>"$LOG_DIR/frontend.log" 2>&1 </dev/null &
      echo "$!" >"$STATE_DIR/frontend.pid"
      break
    fi
  done
fi

if [[ -z "$FRONTEND_PORT" ]]; then
  notify "Não encontrei uma porta livre para o frontend. Veja $LOG_DIR/frontend.log."
  exit 1
fi

FRONTEND_URL="http://localhost:$FRONTEND_PORT"
BACKEND_READY=0
FRONTEND_READY=0

for _attempt in $(seq 1 40); do
  if [[ "$BACKEND_READY" -eq 0 ]] && backend_works_on "$BACKEND_PORT"; then
    BACKEND_READY=1
  fi
  if [[ "$FRONTEND_READY" -eq 0 ]] && frontend_works_on "$FRONTEND_PORT"; then
    FRONTEND_READY=1
  fi
  if [[ "$BACKEND_READY" -eq 1 && "$FRONTEND_READY" -eq 1 ]]; then
    break
  fi
  sleep 1
done

if [[ "$BACKEND_READY" -ne 1 || "$FRONTEND_READY" -ne 1 ]]; then
  notify "Não foi possível iniciar os dois serviços. Consulte os logs em $LOG_DIR."
  exit 1
fi

if command -v google-chrome >/dev/null 2>&1; then
  google-chrome --new-window "$FRONTEND_URL" >/dev/null 2>&1 &
elif command -v google-chrome-stable >/dev/null 2>&1; then
  google-chrome-stable --new-window "$FRONTEND_URL" >/dev/null 2>&1 &
elif command -v chromium >/dev/null 2>&1; then
  chromium --new-window "$FRONTEND_URL" >/dev/null 2>&1 &
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$FRONTEND_URL" >/dev/null 2>&1 &
else
  notify "FocusFlow iniciou em $FRONTEND_URL, mas não encontrei um navegador para abri-lo."
  exit 1
fi

notify "FocusFlow está aberto em $FRONTEND_URL."
