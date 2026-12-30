"use strict";
// Uruchom w katalogu gry: node narzedzia/testy.js
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const read = (name) => readFileSync(join(__dirname, "..", name), "utf8");
const app = read("app.js");
const logic = app.slice(0, app.lastIndexOf("/*", app.indexOf("   Funkcje pomocnicze")));

// Świeża kopia logiki gry z podstawionym fetch i localStorage.
function load({ fetch, localStorage } = {}) {
  return new Function("fetch", "localStorage",
    `${read("data.js")};${logic};return { CATEGORIES, normalize, findAnswer,
      tagsOf: typeof tagsOf === "undefined" ? null : tagsOf,
      askSources: typeof askSources === "undefined" ? null : askSources };`)(fetch, localStorage);
}
const game = load();
const category = (id) => game.CATEGORIES.find((entry) => entry.id === id);
const guess = (id, text) => {
  const found = game.findAnswer(text, category(id));
  return found.status === "ok" ? found.entry.answer : found.status;
};

test("każda nazwa i każdy alias prowadzi do własnego hasła", () => {
  for (const cat of game.CATEGORIES) for (const entry of cat.answers) {
    for (const name of [entry.answer, ...entry.aliases]) {
      assert.equal(game.findAnswer(name, cat).entry, entry, `${cat.id}: ${name}`);
    }
  }
});

test("zapis nie ma znaczenia: wielkość liter, ogonki, kropki, spacje, myślniki", () => {
  for (const text of ["agar io", "agario", "agar.io", "AGAR-IO", " Agar . Io "]) assert.equal(guess("flash", text), "Agar.io");
  assert.equal(guess("youtuber", "KSIAZULO"), "Książulo");
  assert.equal(guess("streamer", "łatwo-gang"), "Łatwogang");
});

test("drobne literówki w dłuższych nazwach przechodzą", () => {
  assert.equal(guess("youtuber", "Kruszwill"), "Lord Kruszwil");
  assert.equal(guess("youtuber", "gimpre"), "Gimper");
  assert.equal(guess("gra", "tybia"), "Tibia");
  assert.equal(guess("streamer", "Danile Magicla"), "Daniel Magical");
});

test("inne krótkie słowo nie jest literówką", () => {
  for (const text of ["Vita", "Friz1", "Budy", "Team"]) assert.equal(guess("youtuber", text), "none", text);
  assert.equal(guess("streamer", "Lech"), "none");
  assert.equal(guess("streamer", "Pogo"), "none");
});

test("ogólne słowo ani samo imię nie zalicza hasła", () => {
  for (const text of ["kanał", "Karol", "Wojtek", "Minecraft", "historia"]) assert.equal(guess("youtuber", text), "none", text);
  assert.equal(guess("strona", "forum"), "none");
  assert.equal(guess("streamer", "live"), "none");
});

test("charakterystyczny fragment nadal wystarcza", () => {
  assert.equal(guess("youtuber", "Gonciarz"), "Krzysztof Gonciarz");
  assert.equal(guess("youtuber", "lipstick"), "Red Lipstick Monster");
  assert.equal(guess("cytat", "bydle"), "Bóbr, k***a!");
});

test("każde hasło ma tagi: własne przed tagami kategorii, bez powtórek", () => {
  for (const cat of game.CATEGORIES) for (const entry of cat.answers) {
    const tags = game.tagsOf(entry, cat);
    assert.ok(tags.length > 0, `${cat.id}: ${entry.answer}`);
    assert.equal(new Set(tags).size, tags.length);
  }
  assert.deepEqual(game.tagsOf({ tags: ["gaming", "youtube"] }, { tags: ["youtube"] }), ["gaming", "youtube"]);
});

test("dopisany tag nie przeszkadza w rozpoznaniu, a sam tag niczego nie zalicza", () => {
  assert.equal(guess("streamer", "Leh youtube streaming"), "Leh");
  assert.equal(guess("streamer", "youtube streaming"), "none");
});

test("tag rozstrzyga między hasłami o tej samej nazwie", () => {
  const cat = { tags: [], answers: [
    { answer: "Kula", aliases: [], tags: ["youtube"] },
    { answer: "Kula", aliases: [], tags: ["flash"] }
  ] };
  assert.equal(game.findAnswer("kula", cat).status, "ambiguous");
  assert.equal(game.findAnswer("kula flash", cat).entry, cat.answers[1]);
});

/* ---------- Wikipedia ---------- */

const page = (title, extract, extra = {}) => ({ index: 1, title, extract, categories: [], redirects: [], ...extra });
function wiki(pages, { fail = false, storage } = {}) {
  let calls = 0;
  const data = new Map();
  const localStorage = storage ?? { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const fetch = async (url) => {
    if (new URL(url).host !== "pl.wikipedia.org") throw new TypeError("Failed to fetch"); // tu testujemy samą Wikipedię
    calls++;
    wiki.url = new URL(url);
    if (fail) throw new TypeError("Failed to fetch");
    return { ok: true, json: async () => ({ query: { pages } }) };
  };
  const loaded = load({ fetch, localStorage });
  return { ask: (id, text) => loaded.askSources(text, loaded.CATEGORIES.find((c) => c.id === id)), calls: () => calls };
}
const TEST_YOUTUBER = page("Jan Próbny", "Jan Próbny (ur. 1990) – polski youtuber i wideobloger.");

test("Wikipedia: pasujące hasło jest zaliczane ze stałą stawką i linkiem", async () => {
  const { ask } = wiki([TEST_YOUTUBER]);
  const found = await ask("youtuber", "jan probny");
  assert.equal(found.status, "ok");
  assert.equal(found.entry.answer, "Jan Próbny");
  assert.equal(found.entry.points, 40);
  assert.equal(found.entry.url, "https://pl.wikipedia.org/wiki/Jan_Pr%C3%B3bny");
  assert.equal(wiki.url.searchParams.get("origin"), "*");
});

test("Wikipedia: hasło istnieje, ale nie pasuje do kategorii", async () => {
  assert.equal((await wiki([page("Jan Próbny", "Jan Próbny – polski botanik.")]).ask("youtuber", "Jan Próbny")).status, "none");
  assert.equal((await wiki([page("John Test", "John Test – amerykański youtuber.")]).ask("youtuber", "John Test")).status, "none");
});

test("Wikipedia: wynik o innej nazwie i strona ujednoznaczniająca odpadają", async () => {
  assert.equal((await wiki([TEST_YOUTUBER]).ask("youtuber", "Zupełnie Inny")).status, "none");
  const disambiguation = { ...TEST_YOUTUBER, pageprops: { disambiguation: "" } };
  assert.equal((await wiki([disambiguation]).ask("youtuber", "Jan Próbny")).status, "none");
});

test("Wikipedia: przekierowanie działa jak alias i oddaje hasło z bazy z jego punktami", async () => {
  const klocuch = page("Klocuch", "Klocuch – polski youtuber.", { redirects: [{ title: "Pseudonim Testowy" }] });
  const found = await wiki([klocuch]).ask("youtuber", "pseudonim testowy");
  assert.equal(found.entry.points, category("youtuber").answers.find((entry) => entry.answer === "Klocuch").points);
});

test("Wikipedia: wynik jest pamiętany, także negatywny, ale błąd sieci nie", async () => {
  const hit = wiki([TEST_YOUTUBER]);
  await hit.ask("youtuber", "Jan Próbny");
  assert.equal((await hit.ask("youtuber", "JAN PROBNY")).status, "ok");
  assert.equal(hit.calls(), 1);
  const miss = wiki([]);
  await miss.ask("youtuber", "Nikt Taki");
  await miss.ask("youtuber", "Nikt Taki");
  assert.equal(miss.calls(), 1);
  const offline = wiki([], { fail: true });
  assert.equal((await offline.ask("youtuber", "Nikt Taki")).status, "error");
  // Zerwane połączenie jest ponawiane raz, a potem źródło ma minutę przerwy.
  await offline.ask("youtuber", "Nikt Taki");
  assert.equal(offline.calls(), 2);
});

test("Wikipedia: zablokowany albo uszkodzony localStorage nie psuje gry", async () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal((await wiki([TEST_YOUTUBER], { storage: blocked }).ask("youtuber", "Jan Próbny")).status, "ok");
  const broken = { getItem: () => "{zepsute", setItem() {} };
  assert.equal((await wiki([TEST_YOUTUBER], { storage: broken }).ask("youtuber", "Jan Próbny")).status, "ok");
});

test("Wikipedia: kategorie nie do sprawdzenia i ogólne słowa nie wysyłają zapytań", async () => {
  const { ask, calls } = wiki([TEST_YOUTUBER]);
  assert.equal((await ask("cytat", "Jan Próbny")).status, "unsupported");
  assert.equal((await ask("youtuber", "youtuber")).status, "none");
  assert.equal((await ask("youtuber", "youtube")).status, "none");
  assert.equal(calls(), 0);
});

/* ---------- Pozostałe źródła ---------- */

// Odpowiedzi według hosta: funkcja (adres) => dane JSON. Host bez odpowiedzi udaje błąd CORS.
function sources(answers) {
  const asked = [];
  const data = new Map();
  const fetch = async (address, { signal } = {}) => {
    const url = new URL(address);
    asked.push(url.host);
    if (!answers[url.host]) throw new TypeError("Failed to fetch");
    const body = await answers[url.host](url, signal);
    return typeof body === "number" ? { ok: false, status: body } : { ok: true, json: async () => body };
  };
  const loaded = load({ fetch, localStorage: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) } });
  return { asked, ask: (id, text, signal) => loaded.askSources(text, loaded.CATEGORIES.find((c) => c.id === id), signal) };
}
const nothing = () => ({ query: { pages: [] } });
const fandom = (title, code, ...categories) => () => ({ query: { pages: [{
  index: 1, title, categories: categories.map((name) => ({ title: `Kategoria:${name}` })), revisions: [{ slots: { main: { content: code } } }]
}] } });
const CHANNEL = "{{Kanał Główny|Tytuł = Kanał Próbny|Lokalizacja=Polska|Status={{Ikona|1}}}}\'\'\'Kanał Próbny\'\'\' - polski [[Youtuberzy|YouTuber]] od [https://example.com gier].\n\n==Opis==\nDalej.";

test("źródła: awaria jednego nie zatrzymuje następnych", async () => {
  const { ask, asked } = sources({ "pl.wikipedia.org": () => 429, "youtube.fandom.com": fandom("Kanał Próbny", CHANNEL, "Youtuberzy") });
  const { status, entry } = await ask("youtuber", "kanal probny");
  assert.equal(status, "ok");
  assert.deepEqual(asked, ["pl.wikipedia.org", "youtube.fandom.com"]);
  assert.equal(entry.context, "Kanał Próbny - polski YouTuber od gier.");
  assert.equal(entry.url, "https://youtube.fandom.com/pl/wiki/Kana%C5%82_Pr%C3%B3bny");
  assert.match(entry.urlLabel, /YouTube Wiki/);
});

test("źródła: jedno zerwane połączenie nie skreśla źródła", async () => {
  let first = true;
  const { ask } = sources({ "pl.wikipedia.org": nothing, "youtube.fandom.com": () => {
    if (first) { first = false; throw new TypeError("Failed to fetch"); }
    return fandom("Kanał Próbny", CHANNEL, "Youtuberzy")();
  } });
  assert.equal((await ask("youtuber", "Kanał Próbny")).status, "ok");
});

test("źródła: gdy nic nie odpowiada, gra dostaje błąd, a nie wyjątek", async () => {
  assert.equal((await sources({}).ask("seria", "Seria Próbna")).status, "error");
  assert.equal((await sources({ "pl.wikipedia.org": nothing }).ask("youtuber", "Nikt Taki")).status, "none");
});

test("źródła: przerwanie kończy sprawdzanie i nie wyłącza źródeł", async () => {
  const stop = new AbortController();
  let answer = () => { stop.abort(); throw new Error("przerwane"); };
  const { ask, asked } = sources({ "pl.wikipedia.org": (url) => answer(url) });
  assert.equal((await ask("youtuber", "Jan Próbny", stop.signal)).status, "error");
  assert.deepEqual(asked, ["pl.wikipedia.org"]);
  answer = () => ({ query: { pages: [TEST_YOUTUBER] } });
  assert.equal((await ask("youtuber", "Jan Próbny")).status, "ok");
});

test("YouTube Wiki: kategoria artykułu musi pasować do pytania", async () => {
  const check = async (id, name, ...categories) =>
    (await sources({ "youtube.fandom.com": fandom(name, CHANNEL.replaceAll("Kanał Próbny", name), ...categories) }).ask(id, name)).status;
  assert.equal(await check("wczesny-youtube", "Kanał Próbny", "Youtuberzy", "Youtuberzy od 2011 roku"), "ok");
  assert.equal(await check("wczesny-youtube", "Kanał Próbny", "Youtuberzy", "Youtuberzy od 2019 roku"), "none");
  assert.equal(await check("streamer", "Kanał Próbny", "Youtuberzy"), "none");
  assert.equal(await check("youtuber", "Kanał Próbny", "Youtuberzy", "Do usunięcia"), "none");
  assert.equal(await check("drama", "Próbny vs Testowy", "Dramy"), "ok");
  assert.equal(await check("seria", "Kanał Próbny", "Programy", "Youtuberzy"), "none");
});

test("Wikidane: liczą się fakty, a alias prowadzi do hasła", async () => {
  const claim = (...ids) => ids.map((id) => ({ mainsnak: { datavalue: { value: { id } } } }));
  const item = (claims, description = "") => sources({ "www.wikidata.org": (url) => (url.searchParams.get("action") === "wbsearchentities"
    ? { search: [{ id: "Q1" }] }
    : { entities: { Q1: { id: "Q1", labels: { pl: { value: "Jan Próbny" } }, aliases: { pl: [{ value: "Próbniak" }] }, descriptions: { pl: { value: description } }, claims } } }) });
  assert.equal((await item({ P106: claim("Q17125263"), P27: claim("Q36") }).ask("youtuber", "probniak")).entry.answer, "Jan Próbny");
  assert.equal((await item({ P106: claim("Q17125263"), P27: claim("Q30") }).ask("youtuber", "Próbniak")).status, "none");
  assert.equal((await item({ P31: claim("Q7889"), P400: claim("Q1406") }).ask("gra", "Próbniak")).status, "ok");
  assert.equal((await item({ P31: claim("Q7889"), P400: claim("Q1406", "Q6368") }).ask("gra", "Próbniak")).status, "none");
  assert.equal((await item({ P31: claim("Q7889"), P400: claim("Q6368") }).ask("flash", "Próbniak")).status, "ok");
});

test("CheapShark, TVmaze i Wikisłownik: tylko pewne trafienia", async () => {
  const shop = { "www.cheapshark.com": () => [{ external: "Próbna Gra", steamAppID: "10" }] };
  assert.equal((await sources(shop).ask("gra", "probna gra")).entry.url, "https://store.steampowered.com/app/10/");
  assert.equal((await sources(shop).ask("gra", "Próbna Gta")).status, "none");
  const show = (channel) => ({ "api.tvmaze.com": () => [{ show: { name: "Seria Próbna", language: "Polish", webChannel: channel, url: "https://www.tvmaze.com/shows/1/x" } }] });
  assert.equal((await sources(show({ name: "YouTube" })).ask("seria", "Seria Próbna")).status, "ok");
  assert.equal((await sources(show(null)).ask("seria", "Seria Próbna")).status, "none");
  const word = (line) => ({ "pl.wiktionary.org": () => ({ query: { pages: [{ title: "testowac", revisions: [{ slots: { main: { content: `== testowac ({{język polski}}) ==\n===znaczenia===\n${line}\n\n== testowac ({{język czeski}}) ==\n: (1.1) {{slang}} [[co]]` } } }] }] } }) });
  assert.equal((await sources(word(": (1.1) {{slang}} [[coś]] [[fajny|fajnego]]")).ask("slang", "Testowac")).entry.context, "coś fajnego");
  assert.equal((await sources(word(": (1.1) [[sprawdzać]]")).ask("slang", "testowac")).status, "none");
});

test("dekoracje nie zawierają tekstu, a menu nie ma wyboru źródła", () => {
  assert.doesNotMatch(read("kafejka.js"), /<text/);
  assert.doesNotMatch(read("index.html"), /name="wiki"/);
});

/* ---------- Partie tagów ---------- */

const { exportBatch, applyBatch, parse } = require("./tagi.js");
const SAMPLE = `const CATEGORIES = [
  {
    id: "test",
    answers: [
      { answer: "Alfa", aliases: ["A1"], points: 5, context: "Działa od 2014 roku.", popularitySource: "Szac." },
      { answer: "Beta", aliases: [], points: 6, context: "Opis.", popularitySource: "Szac." },
    ]
  }
];
`;
const item = (extra) => ({ category: "test", answer: "Alfa", tags: ["youtube"], ...extra });

test("partia zmienia tylko swoje hasła, a drugi eksport ich nie powtarza", () => {
  const result = applyBatch(SAMPLE, [item({ tags: ["youtube", "od 2014"], newAliases: ["Alfik"], verify: ["platforma"] })]);
  const [alfa] = parse(result)[0].answers;
  assert.deepEqual([alfa.tags, alfa.aliases, alfa.verify, alfa.points], [["youtube", "od 2014"], ["A1", "Alfik"], ["platforma"], 5]);
  assert.equal(result.split("\n")[5], SAMPLE.split("\n")[5]);
  assert.deepEqual(exportBatch(parse(result), "test", 50).map((entry) => entry.answer), ["Beta"]);
});

test("partia odrzuca zmyślony rok, obcy alias, nieznane i powtórzone hasło", () => {
  assert.throws(() => applyBatch(SAMPLE, [item({ tags: ["2009"] })]), /rok 2009/);
  assert.doesNotThrow(() => applyBatch(SAMPLE, [item({ tags: ["2009"], source: "https://example.com/a" })]));
  assert.throws(() => applyBatch(SAMPLE, [item({ answer: "Beta", newAliases: ["a-1"] })]), /już należy do hasła „Alfa”/);
  assert.throws(() => applyBatch(SAMPLE, [item({ answer: "Gamma" })]), /nie ma takiego hasła/);
  assert.throws(() => applyBatch(SAMPLE, [item(), item()]), /powtórzone/);
});

test("Wikipedia: opisy skopiowane z prawdziwych odpowiedzi API (30 grudnia 2026)", async () => {
  const real = (title, extract, categories, redirects = []) => page(title, extract, {
    categories: categories.map((name) => ({ title: `Kategoria:${name}` })), redirects: redirects.map((name) => ({ title: name }))
  });
  const check = async (id, text, article) => (await wiki([article]).ask(id, text)).status;

  assert.equal(await check("youtuber", "Stuu", real("Stuu", "Stuu, dawniej znany też jako Polski Pingwin, właśc. Stuart Alexander Kluz-Burton (ur. 7 stycznia 1992 w Londynie) – polsko-brytyjski youtuber.", ["Polskie osobowości YouTube"])), "ok");
  assert.equal(await check("youtuber", "PewDiePie", real("PewDiePie", `Felix Arvid Ulf Kjellberg, znany również jako PewDiePie (ur. 24 października 1989 w Göteborgu) – szwedzki youtuber publikujący filmy o różnej tematyce. ${"Dalszy opis. ".repeat(40)} Popularny także w Polsce.`, ["Osobowości YouTube"])), "none");
  assert.equal(await check("gra", "GTA San Andreas", real("Grand Theft Auto: San Andreas", "Grand Theft Auto: San Andreas – komputerowa gra akcji stworzona przez Rockstar North.", ["Gry na platformę Windows"], ["GTA San Andreas"])), "ok");
  assert.equal(await check("gra", "Szachy", real("Szachy", "Szachy – strategiczna gra planszowa rozgrywana przez dwóch graczy.", ["Gry planszowe"])), "none");
  assert.equal(await check("strona", "Allegro", real("Allegro (portal internetowy)", "Allegro – platforma e-handlu działająca na terenie Polski.", ["Polskie sklepy internetowe"])), "ok");
  assert.equal(await check("strona", "Biedronka", real("Biedronka (sieć handlowa)", "Biedronka – sieć sklepów należąca do spółki akcyjnej Jeronimo Martins Polska.", ["Sieci handlowe w Polsce"])), "none");
  assert.equal(await check("relikt", "Skype", real("Skype", "Skype – dawny komunikator internetowy firmy Microsoft.", ["Komunikatory VoIP"])), "ok");
  assert.equal(await check("seria", "Git Produkcja", real("SPInka Film Studio", "SPInka Film Studio – producent, dla którego Git Produkcja robi seriale animowane dawniej dla 4fun.tv.", ["Polskie wytwórnie filmowe"], ["Git Produkcja"])), "none");
  assert.equal(await check("seria", "Klan", real("Klan (serial telewizyjny)", "Klan – polski codzienny serial obyczajowy emitowany na antenie TVP1.", ["Polskie telewizyjne opery mydlane"])), "none");
  // Przekierowania do sekcji (np. postać z gry) nie są innymi nazwami hasła.
  assert.equal(wiki.url.searchParams.get("rdshow"), "!fragment");
});

test("data.js udostępnia kategorie serwerowi (Daily i tryb testowy)", () => {
  assert.equal(require("../data.js").length, game.CATEGORIES.length);
});

/* ---------- Kafejka ---------- */

test("czcionki mają pliki, a serwer i build publikują wszystko, czego używa strona", () => {
  const { existsSync } = require("node:fs");
  const needed = [...read("index.html").matchAll(/(?:src|href)="([\w./-]+\.(?:js|css))"/g)].map((match) => match[1]);
  assert.ok(needed.includes("kafejka.js"));
  for (const name of needed) {
    assert.ok(read("scripts/build.js").includes(`"${name}"`), `build: ${name}`);
    assert.ok(read("server.js").includes(`"/${name}"`), `serwer: ${name}`);
  }
  for (const [, name] of read("style.css").matchAll(/url\("(fonts\/[^"]+)"\)/g)) assert.ok(existsSync(join(__dirname, "..", name)), name);
});

test("w repozytorium nie ma adresu serwera ani klucza w kodzie strony", () => {
  assert.match(app, /const BACKEND_URL = "[^"]*";/);
  for (const name of ["app.js", "daily.js", "kafejka.js", "index.html"]) assert.doesNotMatch(read(name), /sk-ant-|github_pat_|ghp_/);
});
