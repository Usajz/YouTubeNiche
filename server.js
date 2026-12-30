"use strict";

const http = require("node:http");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const { DatabaseSync } = require("node:sqlite");

const categories = runInNewContext(readFileSync(join(__dirname, "data.js"), "utf8") + "\nCATEGORIES");
const db = new DatabaseSync(process.env.QUIZ_DB || join(__dirname, "quiz.sqlite"));
db.exec(
  "PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;" +
  "CREATE TABLE IF NOT EXISTS editions (day TEXT PRIMARY KEY, snapshot TEXT NOT NULL);" +
  "CREATE TABLE IF NOT EXISTS attempts (day TEXT, player TEXT, round INTEGER, category TEXT, answer TEXT, raw TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(day, player, round));" +
  "CREATE TABLE IF NOT EXISTS rejected_guesses (day TEXT, player TEXT, round INTEGER, category TEXT, raw TEXT, PRIMARY KEY(day, player, round));" +
  "CREATE INDEX IF NOT EXISTS rarity ON attempts(category, day, answer) WHERE answer IS NOT NULL;" +
  "CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, day TEXT, player TEXT, round INTEGER, category TEXT, raw TEXT, link TEXT, decision TEXT, UNIQUE(day, player, round));" +
  "CREATE TABLE IF NOT EXISTS additions (category TEXT, alias TEXT, answer TEXT, PRIMARY KEY(category, alias));"
);

const dailyPool = ["youtuber", "wczesny-youtube", "streamer", "seria", "viral", "drama", "cytat"];
const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });
const normalize = (value) => value.toLowerCase().replace(/ł/g, "l").normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]/gu, "");
const priorWeight = 200;
const practiceGames = new Map();

function practiceState(game) {
  const { id, day, edition, results } = game;
  const category = edition[results.length];
  return { id, day, results, total: results.reduce((sum, result) => sum + result.points, 0),
    rounds: edition.length, question: category?.question, category: category?.name };
}

function startPractice(player, day) {
  const pool = categories.map((category) => category.id);
  const edition = Array.from({ length: 5 }, () => {
    const [id] = pool.splice(Math.floor(Math.random() * pool.length), 1);
    return snapshotCategory(id, day);
  });
  const game = { id: randomUUID(), day, edition, results: [] };
  practiceGames.delete(player);
  if (practiceGames.size >= 1000) practiceGames.delete(practiceGames.keys().next().value);
  practiceGames.set(player, game);
  return practiceState(game);
}

function playPractice(player, body) {
  const game = practiceGames.get(player);
  if (!game || body.id !== game.id) fail(409, "Rozpocznij nową grę testową.");
  const { round, raw } = validateRound(body, game.edition.length);
  if (round > game.results.length) fail(409, "Najpierw ukończ bieżącą rundę.");
  if (round === game.results.length) {
    const { result } = evaluateRound(game.edition[round], raw);
    if (result.reportable) return { ...practiceState(game), rejected: { raw, reportable: false } };
    game.results.push(result);
  }
  return practiceState(game);
}

function rarityPoints(share) {
  return Math.max(1, Math.min(100, Math.round(100 - 38.5 * Math.log10(share / 0.001))));
}

function snapshotCategory(id, day) {
  const category = categories.find((entry) => entry.id === id);
  const answers = category.answers.map((entry) => ({
    name: entry.answer,
    aliases: [entry.answer, ...entry.aliases].map(normalize),
    weight: 10 ** ((100 - entry.points) / 38.5)
  }));

  for (const addition of db.prepare("SELECT alias, answer FROM additions WHERE category = ?").all(id)) {
    const existing = answers.find((entry) => entry.name === addition.answer);
    if (existing) existing.aliases.push(addition.alias);
    else answers.push({ name: addition.answer, aliases: [addition.alias, normalize(addition.answer)], weight: 11 });
  }

  const counts = new Map(db.prepare(
    "SELECT answer, count(*) AS hits FROM attempts WHERE category = ? AND day < ? AND answer IS NOT NULL GROUP BY answer"
  ).all(id, day).map(({ answer, hits }) => [answer, hits]));
  const total = [...counts.values()].reduce((sum, hits) => sum + hits, 0);
  const totalWeight = answers.reduce((sum, answer) => sum + answer.weight, 0);
  return {
    id, name: category.name, question: category.question,
    answers: answers.map(({ name, aliases, weight }) => {
      const share = ((counts.get(name) || 0) + priorWeight * weight / totalWeight) / (total + priorWeight);
      return { name, aliases, share, points: rarityPoints(share) };
    })
  };
}

function getEdition(day) {
  let edition = db.prepare("SELECT snapshot FROM editions WHERE day = ?").get(day);
  if (!edition) {
    const offset = Math.floor(Date.parse(day) / 86400000) % dailyPool.length;
    const ids = [...dailyPool.slice(offset), ...dailyPool.slice(0, offset)].slice(0, 5);
    const snapshot = JSON.stringify(ids.map((id) => snapshotCategory(id, day)));
    db.prepare("INSERT OR IGNORE INTO editions VALUES (?, ?)").run(day, snapshot);
    edition = db.prepare("SELECT snapshot FROM editions WHERE day = ?").get(day);
  }
  return JSON.parse(edition.snapshot);
}

function getState(day, player, edition) {
  const results = db.prepare("SELECT result FROM attempts WHERE day = ? AND player = ? ORDER BY round")
    .all(day, player).map(({ result }) => JSON.parse(result));
  return {
    day, results, total: results.reduce((sum, result) => sum + result.points, 0), rounds: edition.length,
    question: edition[results.length]?.question, category: edition[results.length]?.name
  };
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

async function bodyOf(request) {
  request.setEncoding('utf8');
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4096) fail(413, "Za długie zgłoszenie.");
  }
  let parsed;
  try { parsed = JSON.parse(body); } catch { fail(400, "Nieprawidłowe dane."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail(400, "Nieprawidłowe dane.");
  return parsed;
}

function validateRound(body, rounds) {
  const { round, raw } = body;
  if (!Number.isInteger(round) || round < 0 || round >= rounds ||
      typeof raw !== "string" || raw.length > 80 || (raw !== "" && !normalize(raw))) {
    fail(400, "Sprawdź wpisaną odpowiedź.");
  }
  return { round, raw };
}

function evaluateRound(category, raw) {
  const key = normalize(raw);
  const matches = category.answers.filter((answer) => answer.aliases.includes(key));
  const match = matches.length === 1 ? matches[0] : null;
  const result = {
    raw, category: category.name, points: match?.points ?? 0, name: match?.name,
    share: match?.share, reportable: !match && Boolean(raw)
  };
  return { match, result };
}

function submit(day, player, edition, body) {
  if (body.day !== day) fail(409, "Rozpoczęła się nowa edycja. Otwórz Daily ponownie.");
  const { round, raw } = validateRound(body, edition.length);
  const state = getState(day, player, edition);
  if (round < state.results.length) return state;
  if (round !== state.results.length) fail(409, "Najpierw ukończ bieżącą rundę.");
  const category = edition[round];
  const { match, result } = evaluateRound(category, raw);
  if (result.reportable) {
    db.prepare("INSERT OR REPLACE INTO rejected_guesses VALUES (?, ?, ?, ?, ?)")
      .run(day, player, round, category.id, raw);
    return { ...state, rejected: { raw, reportable: true } };
  }
  db.prepare("INSERT OR IGNORE INTO attempts VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(day, player, round, category.id, match?.name ?? null, raw, JSON.stringify(result));
  return getState(day, player, edition);
}

function report(player, body) {
  if (typeof body.day !== "string" || !Number.isInteger(body.round) ||
      typeof body.link !== "string" || body.link.length > 1000) fail(400, "Sprawdź zgłoszenie.");
  let evidence = "";
  if (body.link.trim()) {
    let url;
    try { url = new URL(body.link.trim()); } catch { fail(400, "Wpisz pełny adres linku."); }
    if (!["http:", "https:"].includes(url.protocol)) fail(400, "Link musi zaczynać się od http lub https.");
    evidence = url.href;
  }
  const rejected = db.prepare("SELECT category, raw FROM rejected_guesses WHERE day = ? AND player = ? AND round = ?")
    .get(body.day, player, body.round);
  const oldAttempt = db.prepare("SELECT category, raw, answer FROM attempts WHERE day = ? AND player = ? AND round = ?")
    .get(body.day, player, body.round);
  const attempt = rejected ?? oldAttempt;
  if (!attempt?.raw || attempt.answer) fail(404, "Brak odpowiedzi do zgłoszenia.");
  if (typeof body.raw === "string" && body.raw !== attempt.raw) fail(409, "Wpisz ponownie odpowiedź, którą chcesz zgłosić.");
  db.prepare("INSERT INTO reports(day, player, round, category, raw, link) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(day, player, round) DO NOTHING")
    .run(body.day, player, body.round, attempt.category, attempt.raw, evidence);
  return { ok: true };
}

function moderate(body) {
  if (!Number.isInteger(body.id) || !["approve", "reject"].includes(body.action)) fail(400, "Sprawdź decyzję.");
  db.exec("BEGIN IMMEDIATE");
  try {
    const item = db.prepare("SELECT * FROM reports WHERE id = ? AND decision IS NULL").get(body.id);
    if (!item) fail(404, "Zgłoszenie zostało już rozpatrzone.");
    let decision = "Odrzucono";
    if (body.action === "approve") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!normalize(name) || name.length > 80) fail(400, "Wpisz kanoniczną nazwę.");
      const edition = snapshotCategory(item.category, dateFormat.format(new Date()));
      const matchingNames = edition.answers.filter((answer) => answer.aliases.includes(normalize(name)));
      const existing = edition.answers.find((answer) => answer.name === name);
      if (!existing && matchingNames.length) fail(409, "Wpisz dokładną nazwę istniejącej odpowiedzi.");
      const alias = normalize(item.raw);
      if (edition.answers.some((answer) => answer.name !== name && answer.aliases.includes(alias))) {
        fail(409, "Ten zapis jest już przypisany do innej odpowiedzi.");
      }
      db.prepare("INSERT OR IGNORE INTO additions VALUES (?, ?, ?)").run(item.category, alias, name);
      decision = "Zatwierdzono: " + name;
    }
    db.prepare("UPDATE reports SET decision = ? WHERE id = ?").run(decision, item.id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return { ok: true };
}

const files = {
  "/": ["index.html", "text/html"],
  "/index.html": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/daily.js": ["daily.js", "text/javascript"],
  "/data.js": ["data.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"]
};

const server = http.createServer(async (request, response) => {
  const send = (status, data) => {
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(JSON.stringify(data));
  };

  try {
    const path = new URL(request.url, "http://localhost").pathname;
    const file = Object.hasOwn(files, path) && files[path];
    if (request.method === "GET" && file) {
      response.writeHead(200, { "Content-Type": file[1] + "; charset=utf-8", "Cache-Control": "no-cache" });
      response.end(readFileSync(join(__dirname, file[0])));
      return;
    }
    if (path === "/api/moderation") {
      const secret = process.env.QUIZ_MODERATOR_TOKEN;
      if (!secret || request.headers.authorization !== "Bearer " + secret) fail(401, "Sprawdź token moderacji.");
      if (request.method === "GET") return send(200, db.prepare(
        "SELECT id, day, category, raw, link FROM reports WHERE decision IS NULL ORDER BY id LIMIT 100"
      ).all());
      if (request.method === "POST") return send(200, moderate(await bodyOf(request)));
    }
    const match = request.headers.cookie?.match(/(?:^|;\s*)quiz_player=([a-f0-9-]{36})(?:;|$)/);
    const dailyStart = path === "/api/daily" && request.method === "GET";
    const practiceStart = path === "/api/practice" && request.method === "GET";
    if (dailyStart || practiceStart) {
      const player = match?.[1] ?? randomUUID();
      const secure = process.env.QUIZ_SECURE_COOKIES === "1" ? "; Secure" : "";
      if (!match) response.setHeader("Set-Cookie",
        "quiz_player=" + player + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000" + secure);
      const day = dateFormat.format(new Date());
      return send(200, practiceStart ? startPractice(player, day) : getState(day, player, getEdition(day)));
    }
    if (request.method === "POST" && ["/api/daily", "/api/practice", "/api/report"].includes(path)) {
      if (!match) fail(401, "Otwórz Daily, aby rozpocząć grę.");
      const body = await bodyOf(request);
      if (path === "/api/report") return send(200, report(match[1], body));
      if (path === "/api/practice") return send(200, playPractice(match[1], body));
      const day = dateFormat.format(new Date());
      return send(200, submit(day, match[1], getEdition(day), body));
    }
    fail(404, "Nie znaleziono strony.");
  } catch (error) {
    if (!error.status) console.error(error);
    send(error.status || 500, error.status ? error.message : "Wystąpił błąd serwera.");
  }
});

server.listen(Number(process.env.PORT ?? 3000), process.env.HOST || "127.0.0.1", () => {
  console.log("Internetowy Iceberg: http://localhost:" + server.address().port);
});
