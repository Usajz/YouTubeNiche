"use strict";

const dailyPanel = document.getElementById("screen-daily");
const dailyStart = document.getElementById("daily-start");
const practiceStart = document.getElementById("practice-start");
let mode = "daily";
const dailyMessage = document.getElementById("daily-message");
const dailyForm = document.getElementById("daily-form");
const dailyInput = document.getElementById("daily-answer");
const dailyResults = document.getElementById("daily-results");
const dailyShare = document.getElementById("daily-share");
let dailyState;
let dailyBusy = false;

async function quizRequest(path, payload, token) {
  const headers = {};
  if (payload !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(path, {
    method: payload === undefined ? "GET" : "POST", headers,
    body: payload === undefined ? undefined : JSON.stringify(payload)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result === null) {
    throw new Error(typeof result === "string" ? result : "Uruchom grę przez serwer (node server.js).");
  }
  return result;
}

function reportButton(round, raw) {
  const day = dailyState.day;
  const form = el("form", "answer-form");
  const input = el("input");
  input.type = "url";
  input.placeholder = "Link z dowodem (opcjonalny)";
  input.setAttribute("aria-label", input.placeholder);
  const button = el("button", "btn", "Wyślij zgłoszenie");
  const status = el("p", "message");
  status.setAttribute("role", "status");
  form.append(input, button, status);
  form.hidden = true;
  const open = el("button", "btn", "Zgłoś odpowiedź");
  open.type = "button";
  open.addEventListener("click", () => {
    open.hidden = true;
    form.hidden = false;
    input.focus();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    try {
      await quizRequest("/api/report", { day, round, raw, link: input.value });
      input.hidden = true;
      button.hidden = true;
      status.textContent = "Zgłoszenie zapisane.";
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  });
  const container = el("div");
  container.append(open, form);
  return container;
}

function renderDaily() {
  const { day, results, total, rounds, question, category } = dailyState;
  $("daily-progress").textContent = day + " · " + results.length + "/" + rounds + " rund · " + total + " pkt";
  $("daily-question").textContent = question || (mode === "daily" ? "Daily ukończone" : "Test ukończony");
  $("daily-category").textContent = category || "";
  dailyForm.hidden = !question;
  dailyShare.hidden = Boolean(question) || mode === "practice";
  dailyResults.replaceChildren(...results.map((result, round) => {
    const item = el("li");
    const text = result.name || (result.raw ? "Nie udało się potwierdzić: " + result.raw : "Runda pominięta");
    const share = result.share === undefined ? "" : " · szacowana popularność " +
      new Intl.NumberFormat("pl-PL", { style: "percent", maximumFractionDigits: 2 }).format(result.share);
    item.append(el("strong", "", result.category + " · " + result.points + " pkt"),
      el("p", "", text + share));
    if (result.reportable) item.append(reportButton(round, result.raw));
    return item;
  }));
}

async function openGame(selectedMode) {
  practiceStart.disabled = true;
  dailyStart.disabled = true;
  $("daily-start-status").textContent = "";
  try {
    dailyState = await quizRequest("/api/" + selectedMode);
    kafejka.goToRound(dailyState.results.length, dailyState.rounds);
    mode = selectedMode;
    $("daily-mode").textContent = mode === "daily" ? "Daily" : "Tryb testowy";
    dailyInput.value = "";
    $("daily-share-text").hidden = true;
    $("daily-rejected").replaceChildren();
    $("screen-start").hidden = true;
    dailyPanel.hidden = false;
    dailyMessage.textContent = "";
    renderDaily();
    window.scrollTo(0, 0);
    $("daily-question").focus({ preventScroll: true });
  } catch (error) {
    $("daily-start-status").textContent = error.message;
  } finally {
    dailyStart.disabled = false;
    practiceStart.disabled = false;
  }
}

dailyStart.addEventListener("click", () => openGame("daily"));
practiceStart.addEventListener("click", () => openGame("practice"));

$("daily-back").addEventListener("click", () => {
  kafejka.goToStart();
  dailyPanel.hidden = true;
  $("screen-start").hidden = false;
  (mode === "daily" ? dailyStart : practiceStart).focus();
});

dailyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (dailyBusy || !dailyState.question) return;
  const skip = event.submitter?.id === "daily-skip";
  const raw = skip ? "" : dailyInput.value.trim();
  if (!skip && !raw) {
    dailyMessage.textContent = "Wpisz odpowiedź albo pomiń rundę.";
    dailyInput.focus();
    return;
  }
  dailyBusy = true;
  dailyMessage.textContent = "";
  const buttons = [...dailyForm.querySelectorAll("button")];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    dailyState = await quizRequest("/api/" + mode, { day: dailyState.day, id: dailyState.id, round: dailyState.results.length, raw });
    const rejected = dailyState.rejected;
    if (rejected) {
      dailyMessage.textContent = "Nie udało się potwierdzić: „" + rejected.raw + "”. Spróbuj ponownie albo pomiń rundę.";
      $("daily-rejected").replaceChildren(...(rejected.reportable
        ? [reportButton(dailyState.results.length, rejected.raw)] : []));
      dailyInput.focus();
      dailyInput.select();
      return;
    }
    kafejka.goToRound(dailyState.results.length, dailyState.rounds);
    $("daily-rejected").replaceChildren();
    dailyInput.value = "";
    renderDaily();
    window.scrollTo(0, 0);
    $("daily-question").focus({ preventScroll: true });
    const result = dailyState.results.at(-1);
    dailyMessage.textContent = result.name
      ? result.name + " · +" + result.points + " pkt"
      : "Pominięto rundę.";
  } catch (error) {
    dailyMessage.textContent = error.message;
  } finally {
    dailyBusy = false;
    buttons.forEach((button) => { button.disabled = false; });
  }
});

dailyShare.addEventListener("click", async () => {
  const { day, total, results } = dailyState;
  const text = ["Internetowy Iceberg · Daily " + day, total + " pkt",
    results.map((result) => tierOf(result.points).emoji).join(""), location.origin + location.pathname].join("\n");
  try {
    await navigator.clipboard.writeText(text);
    dailyMessage.textContent = "Wynik skopiowany do schowka.";
  } catch {
    $("daily-share-text").value = text;
    $("daily-share-text").hidden = false;
    $("daily-share-text").focus();
    $("daily-share-text").select();
  }
});

if (location.hash === "#moderacja") {
  const moderation = $("moderation");
  moderation.hidden = false;
  const list = $("moderation-list");
  const status = $("moderation-status");
  const token = () => $("moderation-token").value.trim();
  $("moderation-login").addEventListener("submit", async (event) => {
    event.preventDefault();
    list.replaceChildren();
    status.textContent = "";
    try {
      const reports = await quizRequest("/api/moderation", undefined, token());
      status.textContent = reports.length ? "" : "Brak oczekujących zgłoszeń.";
      for (const { id, day, category, raw, link } of reports) {
        const card = el("li");
        card.append(el("p", "", day + " · " + category + " · " + raw));
        if (link) {
          const evidence = el("a", "", "Otwórz dowód");
          evidence.href = link;
          evidence.target = "_blank";
          evidence.rel = "noopener noreferrer";
          card.append(evidence);
        }
        const form = el("form", "answer-form");
        const name = el("input");
        name.value = raw;
        name.maxLength = 80;
        name.setAttribute("aria-label", "Kanoniczna nazwa");
        const approve = el("button", "btn", "Zatwierdź");
        approve.value = "approve";
        const reject = el("button", "btn", "Odrzuć");
        reject.value = "reject";
        form.append(name, approve, reject);
        form.addEventListener("submit", async (submission) => {
          submission.preventDefault();
          try {
            await quizRequest("/api/moderation", { id, name: name.value, action: submission.submitter.value }, token());
            card.remove();
            status.textContent = "Decyzja zapisana.";
          } catch (error) {
            status.textContent = error.message;
          }
        });
        card.append(form);
        list.append(card);
      }
    } catch (error) {
      status.textContent = error.message;
    }
  });
}
