"use strict";

/* ============================================================
   Ustawienia
   ============================================================ */

const ROUND_SECONDS = 30;
const MAX_POINTS = 100;

// Progi muszą się zgadzać z gradientem .gauge-rail w style.css.
const TIERS = [
  { min: 75, level: 4, name: "Głęboki internet", emoji: "🟪" },
  { min: 56, level: 3, name: "Nisza", emoji: "🟨" },
  { min: 25, level: 2, name: "Kojarzone", emoji: "🟩" },
  { min: 1, level: 1, name: "Mainstream", emoji: "🟦" },
  { min: 0, level: 0, name: "Bez odpowiedzi", emoji: "⬛" }
];

// min = minimalny procent maksymalnego wyniku
const RANKS = [
  { min: 0, name: "Niedzielny scrollujący", text: "Internet kończy Ci się na pierwszej stronie Google. Następnym razem omijaj pierwszą odpowiedź, która przychodzi do głowy." },
  { min: 15, name: "Bywalec Kwejka", text: "Klasyki masz opanowane. Teraz pora zajrzeć na dalsze strony." },
  { min: 30, name: "Mieszkaniec Wykopu", text: "Wiesz, kto z kim i o co. Do prawdziwej głębi brakuje Ci kilku nieprzespanych nocy." },
  { min: 45, name: "Weteran Gadu-Gadu", text: "Pamiętasz opisy, łańcuszki i dźwięk nowej wiadomości. To się ceni." },
  { min: 60, name: "Archeolog Elektrody", text: "Wykopujesz wątki, które wszyscy dawno zamknęli. Temat był, a Ty go pamiętasz." },
  { min: 75, name: "Król polskiego lore'u", text: "Niżej już nic nie ma. To o Tobie powinni pisać pasty." }
];

// Słowa, które nie zmieniają sensu odpowiedzi („pasta o kocie” = „kot”).
const FILLER = new Set([
  "pasta", "pasty", "mem", "memy", "afera", "drama", "dramy", "gra", "serial", "seria", "strona", "forum",
  "serwis", "portal", "kanal", "youtuber", "youtuberka", "streamer", "streamerka", "film", "filmik",
  "pan", "pani", "ten", "ta", "to", "o", "z", "i", "w", "na", "pl", "com", "org", "net"
]);

/* ============================================================
   Rozpoznawanie odpowiedzi
   ============================================================ */

function normalize(text) {
  return text
    .toLowerCase()
    .replace(/ł/g, "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/(\p{L})\1{2,}/gu, "$1")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stripFiller(normalized) {
  return normalized.split(" ").filter((word) => !FILLER.has(word)).join(" ");
}

// Każda odpowiedź ma kilka „kluczy”: pełny zapis i zapis bez słów-wypełniaczy.
function keysOf(text) {
  const full = normalize(text);
  const short = stripFiller(full);
  return [...new Set([full, short])].filter(Boolean);
}

// Odległość Damerau-Levenshteina: literówka albo zamiana sąsiednich liter to 1.
function editDistance(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

function allowedTypos(length) {
  if (length < 4) return 0;
  if (length < 8) return 1;
  if (length < 14) return 2;
  return 3;
}

// Czy „part” występuje w „whole” jako ciąg całych słów i stanowi jego istotną część?
function isSubstantialPart(part, whole) {
  return part.length >= 4
    && part.length / whole.length >= 0.4
    && ` ${whole} `.includes(` ${part} `);
}

// 3 = dokładnie, 2-3 = literówka, 1 = fragment, 0 = brak
function matchScore(inputKey, answerKey) {
  const a = inputKey.replace(/ /g, "");
  const b = answerKey.replace(/ /g, "");
  if (a === b) return 3;

  const limit = allowedTypos(Math.min(a.length, b.length));
  // Cyfry muszą się zgadzać: „mfo2” to nie literówka w „mfo3”.
  const sameDigits = a.replace(/\D/g, "") === b.replace(/\D/g, "");
  if (sameDigits && Math.abs(a.length - b.length) <= limit) {
    const distance = editDistance(a, b);
    if (distance <= limit) return 3 - distance / 10;
  }
  if (isSubstantialPart(inputKey, answerKey) || isSubstantialPart(answerKey, inputKey)) return 1;
  return 0;
}

// Zwraca { status: "ok", entry } | { status: "ambiguous" } | { status: "none" }
function findAnswer(input, category) {
  const inputKeys = keysOf(input);
  let bestScore = 0;
  let matches = [];

  for (const entry of category.answers) {
    let score = 0;
    for (const name of [entry.answer, ...entry.aliases]) {
      for (const answerKey of keysOf(name)) {
        for (const inputKey of inputKeys) score = Math.max(score, matchScore(inputKey, answerKey));
      }
    }
    if (score > bestScore) {
      bestScore = score;
      matches = [entry];
    } else if (score === bestScore && score > 0) {
      matches.push(entry);
    }
  }

  if (matches.length === 0) return { status: "none" };
  if (matches.length > 1) return { status: "ambiguous" };
  return { status: "ok", entry: matches[0] };
}

/* ============================================================
   Funkcje pomocnicze
   ============================================================ */

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function tierOf(points) {
  return TIERS.find((tier) => points >= tier.min);
}

function rankOf(score, max) {
  const percent = (score / max) * 100;
  return RANKS.findLast((rank) => percent >= rank.min);
}

function nichest(category) {
  return category.answers.reduce((best, entry) => (entry.points > best.points ? entry : best));
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Talia kategorii przechodzi między grami, więc kolejna gra zaczyna od pytań, których jeszcze nie było.
let deck = [];
function drawCategories(count) {
  const drawn = deck.splice(0, count);
  if (drawn.length < count) {
    const fresh = shuffle(CATEGORIES.filter((category) => !drawn.includes(category)));
    drawn.push(...fresh.splice(0, count - drawn.length));
    deck = fresh;
  }
  return drawn;
}

/* ============================================================
   Sonda głębokości: pionowa skala od 0 (góra) do 100 pkt (dół)
   ============================================================ */

const GAUGE_REM = 11.5; // wysokość sondy
const LABEL_REM = 2.7;  // miejsce na jedną etykietę (do dwóch wierszy)

function buildGauge(ticks, marks) {
  const gauge = el("div", "gauge");
  gauge.style.setProperty("--gauge-height", `${GAUGE_REM}rem`);
  gauge.append(el("div", "gauge-rail"));

  for (const points of ticks) {
    const tick = el("div", "gauge-tick");
    tick.style.top = `${points}%`;
    gauge.append(tick);
  }

  // Etykiety rozsuwamy w dół, a jeśli wyjdą poza sondę, całość wraca w górę.
  const gap = (LABEL_REM / GAUGE_REM) * 100;
  const sorted = [...marks].sort((a, b) => a.points - b.points);
  const tops = [];
  sorted.forEach((mark, i) => {
    tops[i] = Math.max(mark.points, gap / 2, i > 0 ? tops[i - 1] + gap : 0);
  });
  for (let i = tops.length - 1; i >= 0; i--) {
    tops[i] = Math.min(tops[i], i === tops.length - 1 ? 100 - gap / 2 : tops[i + 1] - gap);
  }

  sorted.forEach((mark, i) => {
    const main = mark.main ? " main" : "";
    const line = el("div", `gauge-mark${main}`);
    line.style.top = `${mark.points}%`;
    const label = el("div", `gauge-label${main}`);
    label.style.top = `${tops[i]}%`;
    label.append(el("b", "", `${mark.points} pkt`), ` ${mark.label}`);
    gauge.append(line, label);
  });
  return gauge;
}

/* ============================================================
   Stan gry i ekrany
   ============================================================ */

const game = { categories: [], results: [], useTimer: true, phase: "start" };

const roundIndex = () => game.results.length;
const currentCategory = () => game.categories[roundIndex()];
const totalScore = () => game.results.reduce((sum, result) => sum + result.points, 0);
const maxScore = () => game.categories.length * MAX_POINTS;

function showScreen(name) {
  for (const id of ["start", "game", "end"]) $(`screen-${id}`).hidden = id !== name;
  window.scrollTo(0, 0);
}

function setMessage(node, text, warn = false) {
  node.textContent = text;
  node.classList.toggle("warn", warn);
}

function updateDepth() {
  const played = game.results.length;
  const depth = played ? totalScore() / (played * MAX_POINTS) : 0;
  document.body.style.setProperty("--depth", depth.toFixed(3));
}

function renderHud(roundNumber) {
  $("hud-round").textContent = `Runda ${roundNumber} z ${game.categories.length}`;
  $("hud-score").textContent = totalScore();
  $("hud-max").textContent = `/ ${maxScore()} pkt`;

  const progress = $("progress");
  progress.replaceChildren(...game.categories.map((_, i) => {
    const result = game.results[i];
    if (result) return el("i", `tier-${tierOf(result.points).level}`);
    return el("i", i === roundNumber - 1 ? "current" : "");
  }));
  progress.setAttribute("aria-label", `Ukończone rundy: ${game.results.length} z ${game.categories.length}`);
}

function startGame(rounds, useTimer) {
  game.categories = drawCategories(rounds);
  game.results = [];
  game.useTimer = useTimer;
  updateDepth();
  showScreen("game");
  startRound();
}

function startRound() {
  const category = currentCategory();
  game.phase = "question";
  renderHud(roundIndex() + 1);

  $("category-name").textContent = category.name;
  $("question").textContent = category.question;
  $("view-question").hidden = false;
  $("view-result").hidden = true;
  $("answer-input").value = "";
  setMessage($("message"), "");
  $("timer").hidden = !game.useTimer;
  window.scrollTo(0, 0);
  $("answer-input").focus({ preventScroll: true });

  if (game.useTimer) startTimer();
}

/* ---------- Timer ---------- */

let timerId = 0;
let deadline = 0;

function startTimer() {
  deadline = performance.now() + ROUND_SECONDS * 1000;
  clearInterval(timerId);
  timerId = setInterval(tick, 100);
  tick();
}

function stopTimer() {
  clearInterval(timerId);
}

function tick() {
  const left = Math.max(0, deadline - performance.now());
  $("timer-fill").style.transform = `scaleX(${left / (ROUND_SECONDS * 1000)})`;
  $("timer-text").textContent = `${Math.ceil(left / 1000)} s`;
  $("timer").classList.toggle("low", left <= 5000);
  if (left === 0) timeUp();
}

function timeUp() {
  // Jeśli gracz zdążył wpisać poprawną odpowiedź, ale jej nie wysłał, zaliczamy ją.
  const found = findAnswer($("answer-input").value, currentCategory());
  finishRound(found.status === "ok" ? found.entry : null, "Czas minął");
}

/* ---------- Odpowiedź ---------- */

function submitAnswer() {
  if (game.phase !== "question") return;
  const input = $("answer-input");
  const value = input.value.trim();
  const message = $("message");

  if (!normalize(value)) {
    setMessage(message, "Wpisz odpowiedź albo pomiń rundę.", true);
    input.focus();
    return;
  }

  const found = findAnswer(value, currentCategory());
  if (found.status === "ok") {
    finishRound(found.entry);
    return;
  }

  setMessage(
    message,
    found.status === "ambiguous"
      ? `„${value}” pasuje do kilku odpowiedzi. Napisz dokładniej.`
      : `Nie ma w bazie: „${value}”. Możesz próbować dalej.`,
    true
  );
  input.select();
  input.classList.remove("shake");
  void input.offsetWidth; // restart animacji
  input.classList.add("shake");
}

function finishRound(entry, missLabel = "Runda pominięta") {
  if (game.phase !== "question") return;
  stopTimer();
  game.phase = "result";
  const category = currentCategory();
  const points = entry ? entry.points : 0;
  game.results.push({ category, entry, points });
  updateDepth();
  renderHud(game.results.length);
  renderResult(category, entry, points, missLabel);
}

function renderResult(category, entry, points, missLabel) {
  const best = nichest(category);
  const tier = tierOf(points);
  const foundBest = entry === best;

  $("result-head").className = `result-head tier-${tier.level}`;
  $("result-points").textContent = points;
  $("result-answer").textContent = entry ? entry.answer : missLabel;
  $("result-tier").textContent = tier.name;
  $("result-context").textContent = entry
    ? entry.context
    : "Zero punktów za tę rundę. Nawet najbardziej oczywista odpowiedź dałaby kilka.";
  $("result-source").textContent = entry ? `Skąd te punkty? ${entry.popularitySource}` : "";
  $("result-source").hidden = !entry;

  const marks = [];
  if (entry) marks.push({ points, label: entry.answer, main: true });
  if (!foundBest) marks.push({ points: best.points, label: best.answer });
  $("result-gauge").replaceChildren(buildGauge(category.answers.map((a) => a.points), marks));

  $("best-box").className = `best tier-${tierOf(best.points).level}`;
  $("best-answer").textContent = best.answer;
  $("best-points").textContent = `${best.points} pkt`;
  $("best-context").textContent = foundBest ? "To Twoja odpowiedź. Głębiej w tej kategorii się nie da." : best.context;
  $("best-source").textContent = foundBest ? "" : `Skąd te punkty? ${best.popularitySource}`;
  $("best-source").hidden = foundBest;

  $("next").textContent = game.results.length === game.categories.length ? "Zobacz wynik" : "Następna runda";
  $("view-question").hidden = true;
  $("view-result").hidden = false;
  window.scrollTo(0, 0);
  revealedAt = performance.now();
  $("next").focus({ preventScroll: true });
}

/* ---------- Podsumowanie ---------- */

function emojiRows() {
  const emoji = game.results.map((result) => tierOf(result.points).emoji);
  const rows = [];
  for (let i = 0; i < emoji.length; i += 5) rows.push(emoji.slice(i, i + 5).join(""));
  return rows.join("\n");
}

function shareText() {
  const lines = [
    "Jak głęboko w polskim internecie jesteś?",
    `${totalScore()}/${maxScore()} pkt: ${rankOf(totalScore(), maxScore()).name}`,
    emojiRows()
  ];
  if (location.protocol.startsWith("http")) lines.push(location.origin + location.pathname);
  return lines.join("\n");
}

function showSummary() {
  game.phase = "end";
  const rank = rankOf(totalScore(), maxScore());
  const level = RANKS.indexOf(rank) + 1;

  $("final-score").textContent = totalScore();
  $("final-max").textContent = `/ ${maxScore()} pkt`;
  $("rank-name").textContent = rank.name;
  $("rank-text").textContent = rank.text;
  $("rank-pips").replaceChildren(...RANKS.map((_, i) => el("i", i < level ? "on" : "")));
  $("rank-pips").setAttribute("aria-label", `Ranga ${level} z ${RANKS.length}`);
  $("final-emoji").textContent = emojiRows();
  setMessage($("share-message"), "");
  $("share-fallback").hidden = true;

  $("recap").replaceChildren(...game.results.map(({ category, entry, points }) => {
    const item = el("li", `tier-${tierOf(points).level}`);
    const text = el("div");
    text.append(el("strong", "", entry ? entry.answer : "Brak odpowiedzi"), el("span", "", category.question));
    item.append(el("b", "", points), text);
    return item;
  }));

  showScreen("end");
  $("rank-name").focus({ preventScroll: true });
}

async function shareResult() {
  const text = shareText();
  try {
    await navigator.clipboard.writeText(text);
    setMessage($("share-message"), "Wynik skopiowany do schowka.");
  } catch {
    // Brak dostępu do schowka (np. strona bez HTTPS): pokazujemy tekst do ręcznego skopiowania.
    const area = $("share-fallback");
    area.value = text;
    area.hidden = false;
    area.focus();
    area.select();
    setMessage($("share-message"), "Przeglądarka zablokowała schowek. Skopiuj tekst z pola poniżej.", true);
  }
}

/* ============================================================
   Start
   ============================================================ */

let revealedAt = 0;

$("start-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(event.target);
  startGame(Number(data.get("rounds")), data.get("timer") === "on");
});

$("answer-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitAnswer();
});

$("skip").addEventListener("click", () => finishRound(null));

$("next").addEventListener("click", (event) => {
  // Przytrzymany Enter z formularza nie może od razu przeskoczyć wyniku.
  if (event.detail === 0 && performance.now() - revealedAt < 400) return;
  if (game.results.length === game.categories.length) showSummary();
  else startRound();
});

$("share").addEventListener("click", shareResult);

$("again").addEventListener("click", () => {
  game.phase = "start";
  game.results = [];
  updateDepth();
  showScreen("start");
});

$("demo-gauge").append(buildGauge([], [
  { points: 5, label: "Friz. Znają go wszyscy." },
  { points: 36, label: "Klocuch. Zna go sporo osób." },
  { points: 96, label: "Ktoś, kogo pamiętasz tylko Ty.", main: true }
]));
