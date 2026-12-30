// Uruchom w folderze backend: npm install && npm test. Testy nie łączą się z siecią.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "./src/worker.js";

const ORIGIN = "https://gra.example";
const SOURCE = "https://example.com/proba";
const search = { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: SOURCE, title: "Próba" }] };
const verdict = (fields) => ({ type: "text", text: JSON.stringify({ ok: true, name: "Jan Próbny", context: "Opis.", source: SOURCE, ...fields }) });

function setup(replies = [], { limited = false } = {}) {
  const store = new Map();
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) });
    const reply = replies.shift();
    return Response.json(reply.json, { status: reply.status ?? 200 });
  };
  const env = {
    ALLOWED_ORIGINS: ORIGIN, CLAUDE_MODEL: "model-testowy", GITHUB_REPO: "kto/co", ANTHROPIC_API_KEY: "klucz-testowy", GITHUB_TOKEN: "token-testowy",
    LIMIT: { limit: async () => ({ success: !limited }) },
    CACHE: { get: async (key, type) => (type === "json" ? JSON.parse(store.get(key) ?? "null") : store.get(key) ?? null), put: async (key, value) => store.set(key, value) }
  };
  const send = async (path, body, origin = ORIGIN) => {
    const response = await worker.fetch(new Request(`https://api.example${path}`, { method: "POST", headers: { Origin: origin }, body: JSON.stringify(body) }), env);
    return { status: response.status, headers: response.headers, json: await response.json() };
  };
  return { send, calls };
}
const claude = (content, stop_reason = "end_turn") => ({ json: { id: "m", type: "message", role: "assistant", content, stop_reason, usage: {} } });
const guess = { category: "youtuber", answer: "Jan Próbny" };

test("potwierdzona odpowiedź wraca ze źródłem i jest pamiętana", async () => {
  const { send, calls } = setup([claude([search, verdict()])]);
  const first = await send("/sprawdz", guess);
  assert.deepEqual(first.json, { ok: true, name: "Jan Próbny", context: "Opis.", source: SOURCE });
  assert.equal(first.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.deepEqual((await send("/sprawdz", { ...guess, answer: "JAN PROBNY" })).json, first.json);
  assert.equal(calls.length, 1);
});

test("werdykt bez prawdziwego źródła, odmowa i negatywny wynik nie zaliczają", async () => {
  const cases = [claude([search, verdict({ source: "https://zmyslone.example" })]), claude([verdict()]), claude([], "refusal"), claude([search, verdict({ ok: false, name: "" })])];
  for (const reply of cases) assert.deepEqual((await setup([reply]).send("/sprawdz", guess)).json, { ok: false });
});

test("wstrzymane wyszukiwanie jest wznawiane, a błędu nie zapamiętujemy", async () => {
  const paused = setup([claude([search], "pause_turn"), claude([verdict()])]);
  assert.equal((await paused.send("/sprawdz", guess)).json.ok, true);
  assert.equal(paused.calls[1].body.messages.length, 2);
  const broken = setup([claude([], "max_tokens"), claude([search, verdict()])]);
  assert.equal((await broken.send("/sprawdz", guess)).status, 502);
  assert.equal((await broken.send("/sprawdz", guess)).json.ok, true);
});

test("zgłoszenie zakłada jedno Issue, a tekst gracza zostaje w bloku kodu", async () => {
  const { send, calls } = setup([{ json: { number: 1 }, status: 201 }]);
  const answer = "```@ktos <img>";
  assert.deepEqual((await send("/zglos", { ...guess, answer })).json, { ok: true });
  await send("/zglos", { ...guess, answer });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.github.com/repos/kto/co/issues");
  assert.match(calls[0].body.body, /```\n'''@ktos <img>\n```/);
});

test("obca strona, limit i złe dane są odrzucane bez zapytań na zewnątrz", async () => {
  const { send, calls } = setup();
  assert.equal((await send("/sprawdz", guess, "https://obca.example")).status, 403);
  assert.equal((await send("/sprawdz", { category: "nie-ma", answer: "x y" })).status, 400);
  assert.equal((await send("/sprawdz", { ...guess, answer: "a".repeat(81) })).status, 400);
  assert.equal((await send("/inne", guess)).status, 404);
  assert.equal((await setup([], { limited: true }).send("/zglos", guess)).status, 429);
  assert.equal(calls.length, 0);
});
