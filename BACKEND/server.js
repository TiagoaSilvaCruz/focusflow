import cors from "cors";
import express from "express";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const port = Number(process.env.PORT ?? 3001);
const dataFile = path.resolve(process.env.FOCUSFLOW_STATE_FILE ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "state.json"));
const dataDirectory = path.dirname(dataFile);
const allowedOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const categories = new Set(["Estudo", "Trabalho", "Pessoal"]);
const emptyState = () => ({ tasks: [], notes: [], focusByDay: {} });

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigin.test(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error("Origem não permitida."));
  },
  methods: ["GET", "PUT", "OPTIONS"],
  allowedHeaders: ["Content-Type"],
}));
app.use(express.json({ limit: "1mb" }));

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validDate(value) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function validateState(value) {
  if (!isRecord(value) || !Array.isArray(value.tasks) || !Array.isArray(value.notes) || !isRecord(value.focusByDay)) {
    return "O estado deve conter listas de tarefas/anotações e um histórico diário de foco.";
  }
  if (value.tasks.length > 5000 || value.notes.length > 5000) return "Limite de tarefas ou anotações excedido.";

  const taskIds = new Set();
  for (const task of value.tasks) {
    if (!isRecord(task) || typeof task.id !== "string" || task.id.length > 100 || taskIds.has(task.id) ||
        typeof task.title !== "string" || task.title.trim().length === 0 || task.title.length > 500 ||
        !categories.has(task.category) || typeof task.completed !== "boolean" || !validDate(task.createdAt) ||
        (task.completedAt !== undefined && !validDate(task.completedAt))) {
      return "Uma tarefa está inválida.";
    }
    taskIds.add(task.id);
  }

  const noteIds = new Set();
  for (const note of value.notes) {
    if (!isRecord(note) || typeof note.id !== "string" || note.id.length > 100 || noteIds.has(note.id) ||
        typeof note.text !== "string" || note.text.trim().length === 0 || note.text.length > 10000 ||
        !validDate(note.createdAt)) {
      return "Uma anotação está inválida.";
    }
    noteIds.add(note.id);
  }

  for (const [day, seconds] of Object.entries(value.focusByDay)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || typeof seconds !== "number" ||
        !Number.isSafeInteger(seconds) || seconds < 0) {
      return "O histórico diário de foco está inválido.";
    }
  }
  return null;
}

async function loadState() {
  try {
    const stored = JSON.parse(await readFile(dataFile, "utf8"));
    const problem = validateState(stored);
    if (problem) throw new Error(problem);
    return stored;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return emptyState();
    throw error;
  }
}

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok", service: "FocusFlow backend" });
});

app.get("/api/state", async (_request, response, next) => {
  try {
    response.json(await loadState());
  } catch (error) {
    next(error);
  }
});

app.put("/api/state", async (request, response, next) => {
  const problem = validateState(request.body);
  if (problem) {
    response.status(400).json({ error: problem });
    return;
  }

  try {
    await mkdir(dataDirectory, { recursive: true });
    const temporaryFile = `${dataFile}.${process.pid}.${randomUUID()}.tmp`;
    await writeFile(temporaryFile, `${JSON.stringify(request.body, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    await rename(temporaryFile, dataFile);
    response.json({ status: "saved" });
  } catch (error) {
    next(error);
  }
});

app.use((error, _request, response, _next) => {
  console.error("Backend request failed:", error);
  if (response.headersSent) return;
  if (error instanceof SyntaxError && "body" in error) {
    response.status(400).json({ error: "O corpo da requisição não contém JSON válido." });
    return;
  }
  if (error instanceof Error && error.message === "Origem não permitida.") {
    response.status(403).json({ error: error.message });
    return;
  }
  if (error && typeof error === "object" && "type" in error && error.type === "entity.too.large") {
    response.status(413).json({ error: "O backup excede o limite de 1 MB." });
    return;
  }
  response.status(500).json({ error: "Falha interna ao processar a requisição." });
});

app.listen(port, "127.0.0.1", () => {
  console.log(`FocusFlow backend running at http://127.0.0.1:${port}`);
});
