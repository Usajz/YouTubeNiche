"use strict";

const { randomUUID, timingSafeEqual } = require("node:crypto");
const categories = require("./data.js");

const dailyPool = ["youtuber", "wczesny-youtube", "streamer", "seria", "viral", "drama", "cytat"];
const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit" });
const normalize = (value) => value.toLowerCase().replace(/ł/g, "l").normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]/gu, "");
const priorWeight = 200;


function practiceState(game) {
  const { id, day, edition, results } = game;
  const category = edition[results.length];
  return { id, day, results, total: results.reduce((sum, result) => sum + result.points, 0),
    rounds: edition.length, question: category?.question, category: category?.name };
}

async function startPractice(db, player, day) {
  const pool = categories.map((category) => category.id);
  const edition = await Promise.all(Array.from({ length: 5 }, () => {
    const [id] = pool.splice(Math.floor(Math.random() * pool.length), 1);
    return snapshotCategory(db, id, day);
  }));
  const game = { id: randomUUID(), day, edition, results: [] };
  await db.query("DELETE FROM practice_games WHERE expires_at < ?", Date.now());
  await db.query(
    "INSERT INTO practice_games (player, game_id, payload, expires_at) VALUES (?, ?, ?, ?) " +
    "ON CONFLICT(player) DO UPDATE SET game_id = excluded.game_id, payload = excluded.payload, expires_at = excluded.expires_at",
    player, game.id, JSON.stringify(game), Date.now() + 86400000
  );
  return practiceState(game);
}

async function playPractice(db, player, body) {
  return db.transaction(async (tx) => {
    const [saved] = await tx.query(
      "SELECT game_id, payload FROM practice_games WHERE player = ? AND expires_at >= ?" + tx.lock,
      player, Date.now()
    );
    if (!saved || body.id !== saved.game_id) fail(409, "Rozpocznij nową grę testową.");
    const game = JSON.parse(saved.payload);
    const { round, raw } = validateRound(body, game.edition.length);
    if (round > game.results.length) fail(409, "Najpierw ukończ bieżącą rundę.");
    if (round === game.results.length) {
      const { result } = evaluateRound(game.edition[round], raw);
      if (result.reportable) return { ...practiceState(game), rejected: { raw, reportable: false } };
      game.results.push(result);
      await tx.query("UPDATE practice_games SET payload = ? WHERE player = ?",
        JSON.stringify(game), player);
    }
    return practiceState(game);
  });
}

function rarityPoints(share) {
  return Math.max(1, Math.min(100, Math.round(100 - 38.5 * Math.log10(share / 0.001))));
}

async function snapshotCategory(db, id, day) {
  const category = categories.find((entry) => entry.id === id);
  const answers = category.answers.map((entry) => ({
    name: entry.answer,
    aliases: [entry.answer, ...entry.aliases].map(normalize),
    weight: 10 ** ((100 - entry.points) / 38.5)
  }));

  for (const addition of await db.query("SELECT alias, answer FROM additions WHERE category = ?", id)) {
    const existing = answers.find((entry) => entry.name === addition.answer);
    if (existing) existing.aliases.push(addition.alias);
    else answers.push({ name: addition.answer, aliases: [addition.alias, normalize(addition.answer)], weight: 11 });
  }

  const counts = new Map((await db.query(
    "SELECT answer, count(*) AS hits FROM attempts WHERE category = ? AND day < ? AND answer IS NOT NULL GROUP BY answer",
    id, day
  )).map(({ answer, hits }) => [answer, Number(hits)]));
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

async function getEdition(db, day) {
  let [edition] = await db.query("SELECT snapshot FROM editions WHERE day = ?", day);
  if (!edition) {
    const offset = Math.floor(Date.parse(day) / 86400000) % dailyPool.length;
    const ids = [...dailyPool.slice(offset), ...dailyPool.slice(0, offset)].slice(0, 5);
    const snapshot = JSON.stringify(await Promise.all(ids.map((id) => snapshotCategory(db, id, day))));
    await db.query("INSERT INTO editions VALUES (?, ?) ON CONFLICT(day) DO NOTHING", day, snapshot);
    [edition] = await db.query("SELECT snapshot FROM editions WHERE day = ?", day);
  }
  return JSON.parse(edition.snapshot);
}

async function getState(db, day, player, edition) {
  const results = (await db.query(
    "SELECT result FROM attempts WHERE day = ? AND player = ? ORDER BY round", day, player
  )).map(({ result }) => JSON.parse(result));
  return {
    day, results, total: results.reduce((sum, result) => sum + result.points, 0), rounds: edition.length,
    question: edition[results.length]?.question, category: edition[results.length]?.name
  };
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

async function bodyOf(request) {
  const body = await request.text();
  if (body.length > 4096) fail(413, "Za długie zgłoszenie.");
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

async function submit(db, day, player, edition, body) {
  if (body.day !== day) fail(409, "Rozpoczęła się nowa edycja. Otwórz Daily ponownie.");
  const { round, raw } = validateRound(body, edition.length);
  const state = await getState(db, day, player, edition);
  if (round < state.results.length) return state;
  if (round !== state.results.length) fail(409, "Najpierw ukończ bieżącą rundę.");
  const category = edition[round];
  const { match, result } = evaluateRound(category, raw);
  if (result.reportable) {
    await db.query(
      "INSERT INTO rejected_guesses VALUES (?, ?, ?, ?, ?) " +
      "ON CONFLICT(day, player, round) DO UPDATE SET raw = excluded.raw",
      day, player, round, category.id, raw
    );
    const latest = await getState(db, day, player, edition);
    return latest.results.length > round ? latest : { ...latest, rejected: { raw, reportable: true } };
  }
  await db.query("INSERT INTO attempts VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(day, player, round) DO NOTHING",
    day, player, round, category.id, match?.name ?? null, raw, JSON.stringify(result));
  return getState(db, day, player, edition);
}

async function report(db, player, body) {
  if (typeof body.day !== "string" || !Number.isInteger(body.round) ||
      typeof body.link !== "string" || body.link.length > 1000) fail(400, "Sprawdź zgłoszenie.");
  let evidence = "";
  if (body.link.trim()) {
    let url;
    try { url = new URL(body.link.trim()); } catch { fail(400, "Wpisz pełny adres linku."); }
    if (!["http:", "https:"].includes(url.protocol)) fail(400, "Link musi zaczynać się od http lub https.");
    evidence = url.href;
  }
  const [rejected] = await db.query(
    "SELECT category, raw FROM rejected_guesses WHERE day = ? AND player = ? AND round = ?",
    body.day, player, body.round
  );
  const [oldAttempt] = rejected ? [] : await db.query(
    "SELECT category, raw, answer FROM attempts WHERE day = ? AND player = ? AND round = ?",
    body.day, player, body.round
  );
  const attempt = rejected ?? oldAttempt;
  if (!attempt?.raw || attempt.answer) fail(404, "Brak odpowiedzi do zgłoszenia.");
  if (typeof body.raw === "string" && body.raw !== attempt.raw) fail(409, "Wpisz ponownie odpowiedź, którą chcesz zgłosić.");
  await db.query(
    "INSERT INTO reports(day, player, round, category, raw, link) VALUES (?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT(day, player, round) DO NOTHING",
    body.day, player, body.round, attempt.category, attempt.raw, evidence
  );
  const [saved] = await db.query("SELECT raw FROM reports WHERE day = ? AND player = ? AND round = ?",
    body.day, player, body.round);
  if (saved.raw !== attempt.raw) fail(409, "W tej rundzie zapisano już zgłoszenie innego wpisu.");
  return { ok: true };
}

async function moderate(db, body) {
  if (!Number.isInteger(body.id) || !["approve", "reject"].includes(body.action)) fail(400, "Sprawdź decyzję.");
  return db.transaction(async (tx) => {
    const [item] = await tx.query("SELECT * FROM reports WHERE id = ? AND decision IS NULL" + tx.lock, body.id);
    if (!item) fail(404, "Zgłoszenie zostało już rozpatrzone.");
    let decision = "Odrzucono";
    if (body.action === "approve") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!normalize(name) || name.length > 80) fail(400, "Wpisz kanoniczną nazwę.");
      const edition = await snapshotCategory(tx, item.category, dateFormat.format(new Date()));
      const matchingNames = edition.answers.filter((answer) => answer.aliases.includes(normalize(name)));
      const existing = edition.answers.find((answer) => answer.name === name);
      if (!existing && matchingNames.length) fail(409, "Wpisz dokładną nazwę istniejącej odpowiedzi.");
      const alias = normalize(item.raw);
      if (edition.answers.some((answer) => answer.name !== name && answer.aliases.includes(alias))) {
        fail(409, "Ten zapis jest już przypisany do innej odpowiedzi.");
      }
      await tx.query("INSERT INTO additions VALUES (?, ?, ?) ON CONFLICT(category, alias) DO NOTHING",
        item.category, alias, name);
      const [saved] = await tx.query("SELECT answer FROM additions WHERE category = ? AND alias = ?", item.category, alias);
      if (saved.answer !== name) fail(409, "Ten zapis jest już przypisany do innej odpowiedzi.");
      decision = "Zatwierdzono: " + name;
    }
    await tx.query("UPDATE reports SET decision = ? WHERE id = ?", decision, item.id);
    return { ok: true };
  });
}

function moderatorAuthorized(header, token) {
  if (!token || !header) return false;
  const supplied = Buffer.from(header);
  const expected = Buffer.from("Bearer " + token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

async function handleQuiz(request, db, { secure = true, moderatorToken } = {}) {
  const headers = { "Cache-Control": "no-store" };
  const send = (status, data) => Response.json(data, { status, headers });

  try {
    const path = new URL(request.url).pathname;
    if (path === "/api/moderation") {
      if (!moderatorAuthorized(request.headers.get("authorization"), moderatorToken)) {
        fail(401, "Sprawdź token moderacji.");
      }
      if (request.method === "GET") return send(200, await db.query(
        "SELECT id, day, category, raw, link FROM reports WHERE decision IS NULL ORDER BY id LIMIT 100"
      ));
      if (request.method === "POST") return send(200, await moderate(db, await bodyOf(request)));
    }
    const match = request.headers.get("cookie")?.match(/(?:^|;\s*)quiz_player=([a-f0-9-]{36})(?:;|$)/);
    const dailyStart = path === "/api/daily" && request.method === "GET";
    const practiceStart = path === "/api/practice" && request.method === "GET";
    if (dailyStart || practiceStart) {
      const player = match?.[1] ?? randomUUID();
      if (!match) headers["Set-Cookie"] =
        "quiz_player=" + player + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000" + (secure ? "; Secure" : "");
      const day = dateFormat.format(new Date());
      return send(200, practiceStart ? await startPractice(db, player, day) :
        await getState(db, day, player, await getEdition(db, day)));
    }
    if (request.method === "POST" && ["/api/daily", "/api/practice", "/api/report"].includes(path)) {
      if (!match) fail(401, "Rozpocznij grę przed wysłaniem odpowiedzi.");
      const body = await bodyOf(request);
      if (path === "/api/report") return send(200, await report(db, match[1], body));
      if (path === "/api/practice") return send(200, await playPractice(db, match[1], body));
      const day = dateFormat.format(new Date());
      return send(200, await submit(db, day, match[1], await getEdition(db, day), body));
    }
    fail(404, "Nie znaleziono strony.");
  } catch (error) {
    if (!error.status) console.error(error);
    return send(error.status || 500, error.status ? error.message : "Wystąpił błąd serwera.");
  }
}

module.exports = { handleQuiz };
