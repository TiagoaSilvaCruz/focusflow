"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import FocusCompanion from "./components/FocusCompanion";

type Category = "Estudo" | "Trabalho" | "Pessoal";
type Task = {
  id: string;
  title: string;
  category: Category;
  completed: boolean;
  createdAt: string;
  completedAt?: string;
};
type Note = { id: string; text: string; createdAt: string };
type FocusByDay = Record<string, number>;
type Filter = "Todas" | Category | "Pendentes" | "Concluídas";
type Section = "Hoje" | "Tarefas" | "Anotações" | "Histórico";
type ServerState = { tasks: Task[]; notes: Note[]; focusByDay: FocusByDay };
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const TASK_KEY = "focusflow.tasks";
const NOTE_KEY = "focusflow.notes";
const FOCUS_KEY = "focusflow.focusByDay";
const THEME_KEY = "focusflow.nightMode";
const WEEKLY_KEY = "focusflow.weeklyFocus";
const NOTIFICATIONS_KEY = "focusflow.notifications";
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:3001";
const categories: Category[] = ["Estudo", "Trabalho", "Pessoal"];

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfWeekKey(date = new Date()) {
  const monday = new Date(date);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return localDateKey(monday);
}

function isTask(value: unknown): value is Task {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Task>;
  return typeof item.id === "string" && typeof item.title === "string" && Boolean(item.title.trim()) &&
    categories.includes(item.category as Category) && typeof item.completed === "boolean" &&
    typeof item.createdAt === "string" && !Number.isNaN(Date.parse(item.createdAt)) &&
    (item.completedAt === undefined || (typeof item.completedAt === "string" && !Number.isNaN(Date.parse(item.completedAt))));
}

function readTasks(): Task[] {
  const stored = localStorage.getItem(TASK_KEY);
  if (!stored) return [];
  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed)) throw new Error("A lista de tarefas salva está inválida.");
  return parsed.map((item) => {
    if (!item || typeof item !== "object") throw new Error("Uma tarefa salva está inválida.");
    const task = item as Partial<Task>;
    if (typeof task.id !== "string" || typeof task.title !== "string" || !task.title.trim() ||
        !categories.includes(task.category as Category) || typeof task.completed !== "boolean" ||
        (task.createdAt !== undefined && (typeof task.createdAt !== "string" || Number.isNaN(Date.parse(task.createdAt)))) ||
        (task.completedAt !== undefined && (typeof task.completedAt !== "string" || Number.isNaN(Date.parse(task.completedAt))))) {
      throw new Error("Uma tarefa salva está inválida.");
    }
    return {
      id: task.id,
      title: task.title,
      category: task.category as Category,
      completed: task.completed,
      createdAt: task.createdAt ?? new Date(0).toISOString(),
      ...(task.completedAt ? { completedAt: task.completedAt } : {}),
    };
  });
}

function readFocusByDay(): FocusByDay {
  const stored = localStorage.getItem(FOCUS_KEY);
  if (!stored) {
    const oldTotal = localStorage.getItem("focusflow.focusSeconds");
    if (!oldTotal) return {};
    const seconds = Number(oldTotal);
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error("O tempo de foco salvo está inválido.");
    return { [localDateKey()]: seconds };
  }
  const parsed: unknown = JSON.parse(stored);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
      !Object.entries(parsed).every(([day, seconds]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0)) {
    throw new Error("O histórico de foco salvo está inválido.");
  }
  return parsed as FocusByDay;
}

function readNotes(): Note[] {
  const stored = localStorage.getItem(NOTE_KEY);
  if (!stored) return [];
  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed)) throw new Error("A lista de anotações salva está inválida.");
  return parsed.map((item) => {
    if (!item || typeof item !== "object") throw new Error("Uma anotação salva está inválida.");
    const savedNote = item as Partial<Note>;
    if (typeof savedNote.id !== "string" || typeof savedNote.text !== "string" || !savedNote.text.trim() ||
        (savedNote.createdAt !== undefined && (typeof savedNote.createdAt !== "string" || Number.isNaN(Date.parse(savedNote.createdAt))))) {
      throw new Error("Uma anotação salva está inválida.");
    }
    return { id: savedNote.id, text: savedNote.text, createdAt: savedNote.createdAt ?? new Date(0).toISOString() };
  });
}

function notifyUser(title: string, body: string) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, { body, icon: "/icon.svg" });
  }
}

export default function Home() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [focusByDay, setFocusByDay] = useState<FocusByDay>({});
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("Estudo");
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState<Filter>("Todas");
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const timerValue = useRef(25 * 60);
  const [running, setRunning] = useState(false);
  const [nightMode, setNightMode] = useState(false);
  const [weeklyCategory, setWeeklyCategory] = useState<Category>("Estudo");
  const [weeklyCategorySaved, setWeeklyCategorySaved] = useState<Category>("Estudo");
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | "unsupported">("default");
  const [section, setSection] = useState<Section>("Hoje");
  const [todayKey, setTodayKey] = useState("");
  const [dataReady, setDataReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [syncMessage, setSyncMessage] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [installMessage, setInstallMessage] = useState("");

  useEffect(() => {
    try {
      // Hydrate browser-only data after the static server render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTasks(readTasks());
      setNotes(readNotes());
      setFocusByDay(readFocusByDay());
      setNightMode(localStorage.getItem(THEME_KEY) === "true");
      setNotificationsEnabled(localStorage.getItem(NOTIFICATIONS_KEY) === "true");
      const savedWeekly = localStorage.getItem(WEEKLY_KEY);
      if (savedWeekly) {
        const parsed: unknown = JSON.parse(savedWeekly);
        if (!parsed || typeof parsed !== "object" || !("week" in parsed) || !("category" in parsed) ||
            typeof (parsed as { week: unknown }).week !== "string" ||
            !categories.includes((parsed as { category: Category }).category)) {
          throw new Error("A configuração de foco semanal salva está inválida.");
        }
        if ((parsed as { week: unknown }).week === startOfWeekKey()) {
          setWeeklyCategory((parsed as { category: Category }).category);
          setWeeklyCategorySaved((parsed as { category: Category }).category);
        }
      }
      setTodayKey(localDateKey());
      setDataReady(true);
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : "Não foi possível ler os dados salvos neste navegador.");
    }
    if ("Notification" in window) setNotificationPermission(Notification.permission);
    else setNotificationPermission("unsupported");
    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js")
          .then(() => navigator.serviceWorker.ready)
          .then((registration) => {
            const urls = performance.getEntriesByType("resource")
              .map((entry) => new URL(entry.name))
              .filter((url) => url.origin === location.origin && url.pathname.startsWith("/_next/static/"))
              .map((url) => url.href);
            registration.active?.postMessage({ type: "CACHE_URLS", urls });
          })
          .catch((error: unknown) => {
            console.error("Falha ao registrar o suporte offline.", error);
          });
      } else {
        void navigator.serviceWorker.getRegistrations().then(async (registrations) => {
          const workerUrl = new URL("/sw.js", location.origin).href;
          await Promise.all(registrations
            .filter((registration) => [registration.active, registration.installing, registration.waiting]
              .some((worker) => worker?.scriptURL === workerUrl))
            .map((registration) => registration.unregister()));
          const cacheNames = await caches.keys();
          await Promise.all(cacheNames
            .filter((name) => name.startsWith("focusflow-shell-"))
            .map((name) => caches.delete(name)));
          if (navigator.serviceWorker.controller && sessionStorage.getItem("focusflow.dev-sw-cleaned") !== "true") {
            sessionStorage.setItem("focusflow.dev-sw-cleaned", "true");
            location.reload();
          } else if (!navigator.serviceWorker.controller) {
            sessionStorage.removeItem("focusflow.dev-sw-cleaned");
          }
        }).catch((error: unknown) => {
          console.error("Falha ao limpar o cache offline no modo de desenvolvimento.", error);
        });
      }
    }
    setIsInstalled(window.matchMedia("(display-mode: standalone)").matches);
    const handleInstallPrompt = (event: Event) => {
        event.preventDefault();
        setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
  }, []);

  useEffect(() => {
    if (!dataReady) return;
    try {
      localStorage.setItem(TASK_KEY, JSON.stringify(tasks));
      localStorage.setItem(NOTE_KEY, JSON.stringify(notes));
      localStorage.setItem(FOCUS_KEY, JSON.stringify(focusByDay));
      localStorage.setItem(THEME_KEY, String(nightMode));
      localStorage.setItem(NOTIFICATIONS_KEY, String(notificationsEnabled));
    } catch (error) {
      const message = error instanceof Error ? `Falha ao salvar no navegador: ${error.message}` : "Falha ao salvar os dados no navegador.";
      window.setTimeout(() => setStorageError(message), 0);
    }
  }, [dataReady, tasks, notes, focusByDay, nightMode, notificationsEnabled]);

  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => {
      timerValue.current -= 1;
      setSecondsLeft(timerValue.current);
      const currentDay = localDateKey();
      setTodayKey((previous) => previous === currentDay ? previous : currentDay);
      setFocusByDay((current) => ({ ...current, [currentDay]: (current[currentDay] ?? 0) + 1 }));
      if (timerValue.current <= 0) {
        window.clearInterval(interval);
        setRunning(false);
        timerValue.current = 25 * 60;
        setSecondsLeft(25 * 60);
        if (notificationsEnabled) notifyUser("Sessão concluída", "Bom trabalho! Faça uma pausa antes da próxima sessão.");
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [running, notificationsEnabled]);

  const todayTasks = useMemo(() => tasks.filter((task) => localDateKey(new Date(task.createdAt)) === todayKey), [tasks, todayKey]);
  const completed = useMemo(() => todayTasks.filter((task) => task.completed).length, [todayTasks]);
  const todayFocus = focusByDay[todayKey] ?? 0;
  const progress = todayTasks.length ? Math.round((completed / todayTasks.length) * 100) : 0;
  const visibleTasks = useMemo(() => tasks.filter((task) => {
    if (filter === "Pendentes") return !task.completed;
    if (filter === "Concluídas") return task.completed;
    if (categories.includes(filter as Category)) return task.category === filter;
    return true;
  }), [filter, tasks]);
  const weekDays = useMemo(() => {
    if (!todayKey) return [];
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(`${todayKey}T12:00:00`);
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - 6 + index);
      const key = localDateKey(day);
      return { key, label: new Intl.DateTimeFormat("pt-BR", { weekday: "short" }).format(day).replace(".", ""), seconds: focusByDay[key] ?? 0 };
    });
  }, [focusByDay, todayKey]);
  const maxFocus = Math.max(3600, ...weekDays.map((day) => day.seconds));
  const weekStart = todayKey ? startOfWeekKey(new Date(`${todayKey}T12:00:00`)) : "";
  const weeklyCompleted = tasks.filter((task) => {
    const completedDay = task.completedAt ? localDateKey(new Date(task.completedAt)) : "";
    return Boolean(completedDay && completedDay >= weekStart && completedDay <= todayKey);
  }).length;
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;

  function addTask() {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    setTasks((current) => [{ id: crypto.randomUUID(), title: cleanTitle, category, completed: false, createdAt: new Date().toISOString() }, ...current]);
    setTitle("");
  }

  function toggleTask(task: Task) {
    const completedAt = task.completed ? undefined : new Date().toISOString();
    setTasks((current) => current.map((item) => item.id === task.id ? { ...item, completed: !item.completed, completedAt } : item));
    if (!task.completed && notificationsEnabled) notifyUser("Tarefa concluída", task.title);
  }

  function addNote() {
    const cleanNote = note.trim();
    if (!cleanNote) return;
    setNotes((current) => [{ id: crypto.randomUUID(), text: cleanNote, createdAt: new Date().toISOString() }, ...current]);
    setNote("");
  }

  async function enableNotifications() {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      return;
    }
    if (!("Notification" in window)) {
      setNotificationPermission("unsupported");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);
      setNotificationsEnabled(permission === "granted");
    } catch (error) {
      setSyncMessage(error instanceof Error ? `Não foi possível ativar notificações: ${error.message}` : "Não foi possível ativar notificações.");
    }
  }

  async function installApp() {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") setIsInstalled(true);
    } catch (error) {
      setInstallMessage(error instanceof Error ? `Não foi possível iniciar a instalação: ${error.message}` : "Não foi possível iniciar a instalação.");
    } finally {
      setInstallPrompt(null);
    }
  }

  function saveWeeklyFocus(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      localStorage.setItem(WEEKLY_KEY, JSON.stringify({ week: startOfWeekKey(), category: weeklyCategory }));
      setWeeklyCategorySaved(weeklyCategory);
      setStorageError("");
    } catch (error) {
      setStorageError(error instanceof Error ? `Falha ao salvar o foco semanal: ${error.message}` : "Falha ao salvar o foco semanal.");
    }
  }

  async function syncWithBackend() {
    setSyncing(true);
    setSyncMessage("");
    try {
      const current: ServerState = { tasks, notes, focusByDay };
      const response = await fetch(`${BACKEND_URL}/api/state`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(current),
      });
      if (!response.ok) throw new Error(`Servidor respondeu com status ${response.status}.`);
      setSyncMessage("Dados enviados ao backend local.");
    } catch (error) {
      setSyncMessage(error instanceof Error ? `Não foi possível sincronizar: ${error.message}` : "Não foi possível sincronizar com o backend.");
    } finally {
      setSyncing(false);
    }
  }

  async function restoreFromBackend() {
    if (!window.confirm("Isso substituirá as tarefas, anotações e histórico local pelos dados do backend. Deseja continuar?")) return;
    setSyncing(true);
    setSyncMessage("");
    try {
      const response = await fetch(`${BACKEND_URL}/api/state`);
      if (!response.ok) throw new Error(`Servidor respondeu com status ${response.status}.`);
      const remote: unknown = await response.json();
      if (!remote || typeof remote !== "object" || !("tasks" in remote) || !Array.isArray(remote.tasks) ||
          !remote.tasks.every(isTask) || !("notes" in remote) || !Array.isArray(remote.notes) ||
          !remote.notes.every((item) => item && typeof item === "object" && typeof (item as Note).id === "string" &&
            typeof (item as Note).text === "string" && typeof (item as Note).createdAt === "string") ||
          !("focusByDay" in remote) || !remote.focusByDay || typeof remote.focusByDay !== "object" ||
          Array.isArray(remote.focusByDay) ||
          !Object.entries(remote.focusByDay).every(([day, value]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && typeof value === "number" && Number.isFinite(value) && value >= 0)) {
        throw new Error("O servidor retornou dados inválidos.");
      }
      setTasks(remote.tasks);
      setNotes(remote.notes);
      setFocusByDay(remote.focusByDay as FocusByDay);
      setDataReady(true);
      setStorageError("");
      setSyncMessage("Dados restaurados do backend local.");
    } catch (error) {
      setSyncMessage(error instanceof Error ? `Não foi possível restaurar: ${error.message}` : "Não foi possível restaurar os dados.");
    } finally {
      setSyncing(false);
    }
  }

  function recoverStorage() {
    try {
      localStorage.removeItem(TASK_KEY);
      localStorage.removeItem(NOTE_KEY);
      localStorage.removeItem(FOCUS_KEY);
      localStorage.removeItem(WEEKLY_KEY);
      setTasks([]);
      setNotes([]);
      setFocusByDay({});
      setStorageError("");
      setDataReady(true);
    } catch (error) {
      setStorageError(error instanceof Error ? `Não foi possível limpar os dados inválidos: ${error.message}` : "Não foi possível limpar os dados inválidos.");
    }
  }

  function navigateTo(target: Section) {
    setSection(target);
    const ids: Record<Section, string> = { Hoje: "today", Tarefas: "tasks", Anotações: "notes", Histórico: "history" };
    document.getElementById(ids[target])?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function showTasks() {
    navigateTo("Tarefas");
    window.setTimeout(() => document.getElementById("task-title")?.focus(), 350);
  }

  return (
    <main className={`app-shell${nightMode ? " night-mode" : ""}`}>
      <header className="topbar">
        <div className="brand"><span className="brand-mark">F</span> FocusFlow</div>
        <div className="header-actions">
          <div className="today">Meu dia</div>
          <button className="theme-toggle" type="button" aria-label={nightMode ? "Ativar modo claro" : "Ativar modo noturno"} aria-pressed={nightMode} onClick={() => setNightMode((enabled) => !enabled)}>
            <span aria-hidden="true">{nightMode ? "☀" : "☾"}</span>{nightMode ? "Modo claro" : "Modo noturno"}
          </button>
        </div>
      </header>

      <section className="dashboard">
        <aside className="sidebar">
          <div className="profile"><div className="avatar">TF</div><div><strong>Meu foco</strong><span>Organização diária</span></div></div>
          <nav className="menu" aria-label="Navegação principal">
            {(["Hoje", "Tarefas", "Anotações", "Histórico"] as Section[]).map((item) => (
              <button key={item} className={section === item ? "active" : ""} aria-current={section === item ? "location" : undefined} onClick={() => navigateTo(item)}>{item}</button>
            ))}
          </nav>
          <div className="focus-card"><span>Foco hoje</span><strong>{Math.floor(todayFocus / 60)} min</strong></div>
        </aside>

        <div className="content">
          {storageError && <div className="storage-warning" role="alert"><div><strong>Não foi possível carregar/salvar os dados locais.</strong><p>{storageError}</p><p>Se os dados estiverem corrompidos, você pode iniciar uma lista local vazia.</p></div><button onClick={recoverStorage}>Limpar dados inválidos</button></div>}
          <section className="hero" id="today">
            <div><p className="eyebrow">Painel diário</p><h1>Transforme intenção em progresso.</h1></div>
            <div className="progress-ring" aria-label={`Progresso de hoje: ${progress}%`} style={{ "--progress": `${progress * 3.6}deg` } as React.CSSProperties}><div><strong>{progress}%</strong><span>concluído</span></div></div>
          </section>

          <div className="stats-grid">
            <article><span>Tarefas de hoje</span><strong>{todayTasks.length}</strong></article>
            <article><span>Concluídas hoje</span><strong>{completed}</strong></article>
            <article><span>Pendentes</span><strong>{todayTasks.length - completed}</strong></article>
          </div>

          <div className="workspace-grid">
            <section className="panel tasks-panel" id="tasks">
              <div className="panel-title"><p>Planejamento</p><h2>Minhas tarefas</h2></div>
              <form className="task-form" onSubmit={(event) => { event.preventDefault(); addTask(); }}>
                <input id="task-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Adicionar nova tarefa" aria-label="Título da tarefa" />
                <select value={category} onChange={(event) => setCategory(event.target.value as Category)} aria-label="Categoria">{categories.map((item) => <option key={item}>{item}</option>)}</select>
                <button type="submit">Adicionar</button>
              </form>
              <div className="filter-row" aria-label="Filtrar tarefas">
                {(["Todas", "Pendentes", "Concluídas", ...categories] as Filter[]).map((item) => <button key={item} className={filter === item ? "selected" : ""} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item}</button>)}
              </div>
              <div className="task-list">
                {visibleTasks.length === 0 && <div className="empty">{tasks.length === 0 ? "Sua lista está pronta. Adicione a primeira tarefa." : "Nenhuma tarefa corresponde a este filtro."}</div>}
                {visibleTasks.map((task) => (
                  <article className={`task ${task.completed ? "completed" : ""}`} key={task.id}>
                    <button className="check" onClick={() => toggleTask(task)} aria-label={task.completed ? "Marcar tarefa como pendente" : "Marcar tarefa como concluída"} aria-pressed={task.completed}>{task.completed ? "✓" : ""}</button>
                    <div className="task-info"><strong>{task.title}</strong><span>{task.category}{task.completedAt ? ` · concluída ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(task.completedAt))}` : ""}</span></div>
                    <button className="remove" onClick={() => setTasks((current) => current.filter((item) => item.id !== task.id))} aria-label={`Remover tarefa ${task.title}`}>×</button>
                  </article>
                ))}
              </div>
            </section>

            <div className="right-column">
              <section className="panel timer-panel">
                <p>Pomodoro</p>
                <div className="timer" aria-live="polite">{String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}</div>
                <div className="timer-actions"><button className="primary" onClick={() => { if (!running) timerValue.current = secondsLeft; setRunning((value) => !value); }}>{running ? "Pausar" : "Começar"}</button><button onClick={() => { setRunning(false); timerValue.current = 25 * 60; setSecondsLeft(25 * 60); }}>Resetar</button></div>
                <p className="timer-help">O tempo é contabilizado enquanto o timer está ativo.</p>
              </section>

              <section className="panel weekly-panel">
                <div className="panel-title"><p>Foco da semana</p><h2>{weeklyCategorySaved}</h2></div>
                <form className="weekly-form" onSubmit={saveWeeklyFocus}>
                  <select value={weeklyCategory} onChange={(event) => setWeeklyCategory(event.target.value as Category)} aria-label="Categoria em foco nesta semana">{categories.map((item) => <option key={item}>{item}</option>)}</select>
                  <button type="submit">Salvar foco semanal</button>
                </form>
              </section>

              <section className="panel notifications-panel">
                <div className="panel-title"><p>Lembretes</p><h2>Notificações</h2></div>
                <p className="notification-status">{notificationPermission === "unsupported" ? "Este navegador não oferece notificações." : notificationPermission === "denied" ? "Notificações bloqueadas nas permissões do navegador." : notificationsEnabled ? "Avisos de conclusão ativados." : "Receba um aviso ao terminar tarefas e sessões."}</p>
                {notificationPermission !== "unsupported" && notificationPermission !== "denied" && <button className="secondary-button" onClick={enableNotifications}>{notificationsEnabled ? "Desativar notificações" : "Ativar notificações"}</button>}
              </section>

              <section className="panel backend-panel">
                <div className="panel-title"><p>Dados</p><h2>Backup local</h2></div>
                <p className="notification-status">Envie uma cópia para o backend local ou restaure uma cópia existente.</p>
                <div className="backend-actions">
                  <button className="sync-button" onClick={syncWithBackend} disabled={syncing || !dataReady}>{syncing ? "Sincronizando..." : "Enviar backup"}</button>
                  <button className="sync-button secondary-sync" onClick={restoreFromBackend} disabled={syncing}>{syncing ? "Aguarde..." : "Restaurar backup"}</button>
                </div>
                {syncMessage && <p className="sync-message" role="status">{syncMessage}</p>}
              </section>
            </div>
          </div>

          <section className="panel notes-panel full-panel" id="notes">
            <div className="panel-title"><p>Ideias</p><h2>Anotações</h2></div>
            <form onSubmit={(event) => { event.preventDefault(); addNote(); }}>
              <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Capture uma ideia rápida..." aria-label="Nova anotação" />
              <button type="submit">Salvar anotação</button>
            </form>
            <div className="notes-list">{notes.map((item) => <article key={item.id}><p>{item.text}</p><time dateTime={item.createdAt}>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}</time><button onClick={() => setNotes((current) => current.filter((existing) => existing.id !== item.id))} aria-label="Remover anotação">Remover</button></article>)}</div>
          </section>

          <section className="panel history-panel" id="history">
            <div className="panel-title"><p>Últimos 7 dias</p><h2>Histórico de produtividade</h2></div>
            <div className="history-summary"><strong>{Math.floor(weekDays.reduce((sum, day) => sum + day.seconds, 0) / 60)} min</strong><span>de foco · {weeklyCompleted} tarefas concluídas nesta semana</span></div>
            <div className="history-chart" aria-label="Minutos de foco por dia nos últimos sete dias">
              {weekDays.map((day) => <div className="history-day" key={day.key} title={`${day.key}: ${Math.floor(day.seconds / 60)} min`}><div className="bar-track"><div className="bar-fill" style={{ height: `${Math.max(day.seconds ? 6 : 0, (day.seconds / maxFocus) * 100)}%` }} /></div><strong>{Math.floor(day.seconds / 60)}m</strong><span>{day.label}</span></div>)}
            </div>
          </section>

          <footer className="app-footer">
            <span>FocusFlow salva seus dados neste navegador e funciona offline após a primeira visita.</span>
            {isInstalled ? <span>Aplicativo instalado</span> : installPrompt ? <button className="install-button" onClick={installApp}>Instalar FocusFlow</button> : <span>Para instalar, use o menu do navegador e escolha “Instalar app” ou “Adicionar à tela inicial”.</span>}
            {installMessage && <span role="status">{installMessage}</span>}
          </footer>
        </div>
      </section>
      {dataReady && !storageError && (
        <FocusCompanion
          pendingTasks={todayTasks.length - completed}
          completedTasks={completed}
          focusMinutes={Math.floor(todayFocus / 60)}
          onShowTasks={showTasks}
        />
      )}
    </main>
  );
}
