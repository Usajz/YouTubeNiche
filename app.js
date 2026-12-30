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

// Słowa zbyt ogólne, żeby same wskazywały hasło („Karol” to nie od razu Blowek).
const GENERIC = new Set([
  "aleksander", "angelika", "beata", "bogdan", "boguslaw", "bronislaw", "cezary", "daniel", "elzbieta", "grzegorz",
  "henryk", "hubert", "jacek", "jaroslaw", "jerzy", "joanna", "karol", "karolina", "krystian", "krystyna",
  "krzysiek", "krzysztof", "kuba", "ludwik", "lukasz", "maciej", "marcin", "marek", "mateusz", "michal", "mikolaj",
  "monika", "natalia", "pawel", "piotr", "radoslaw", "remigiusz", "renata", "robert", "ryszard", "sebastian",
  "sergiusz", "stanislaw", "sylwester", "szymon", "tadeusz", "tomasz", "weronika", "wojciech", "wojtek", "zbigniew",
  "animacje", "blog", "ekipa", "game", "games", "gier", "gry", "happy", "historia", "internet", "internetowa", "live",
  "minecraft", "online", "play", "polak", "polish", "polska", "polski", "programy", "radio", "random", "show",
  "studio", "team", "wielki", "young", "youtube"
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
  if (length < 5) return 0;  // „Friz” i „Fritz” to mogą być dwie różne osoby
  if (length < 8) return 1;
  if (length < 20) return 2;
  return 3;                  // tylko długie cytaty
}

const isGeneric = (key) => key.split(" ").every((word) => GENERIC.has(word) || FILLER.has(word));

// Czy „part” występuje w „whole” jako ciąg całych słów i stanowi jego istotną część?
function isSubstantialPart(part, whole) {
  return part.length >= 4
    && !isGeneric(part)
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

// Tagi hasła: najpierw własne, potem wspólne dla kategorii.
function tagsOf(entry, category) {
  return [...new Set([...(entry.tags ?? []), ...(category.tags ?? [])])];
}

// Odpowiedź bez słów, które są tagami danego hasła („leh youtube” = „leh”).
function withoutTags(inputKey, tags) {
  const tagWords = new Set(tags.flatMap((tag) => normalize(tag).split(" ")));
  return inputKey.split(" ").filter((word) => !tagWords.has(word)).join(" ");
}

function entryScore(entry, category, inputKeys) {
  const answerKeys = [entry.answer, ...entry.aliases].flatMap(keysOf);
  const best = (keys) => Math.max(0, ...keys.flatMap((key) => answerKeys.map((answerKey) => matchScore(key, answerKey))));

  const direct = best(inputKeys);
  if (direct >= 2) return direct;
  const tags = tagsOf(entry, category);
  const tagged = best(inputKeys.map((key) => withoutTags(key, tags)).filter(Boolean));
  // Odrobinę mniej niż trafienie bez pomocy tagów.
  return tagged >= 2 ? tagged - 0.5 : direct;
}

// Zwraca { status: "ok", entry, score } | { status: "ambiguous" } | { status: "none" }
function findAnswer(input, category) {
  const inputKeys = keysOf(input);
  let bestScore = 0;
  let matches = [];

  for (const entry of category.answers) {
    const score = entryScore(entry, category, inputKeys);
    if (score > bestScore) {
      bestScore = score;
      matches = [entry];
    } else if (score === bestScore && score > 0) {
      matches.push(entry);
    }
  }

  if (matches.length === 0) return { status: "none" };
  if (matches.length > 1) return { status: "ambiguous" };
  return { status: "ok", entry: matches[0], score: bestScore };
}

/* ============================================================
   Odpowiedzi spoza bazy: otwarte źródła, bez kluczy API
   ============================================================ */

const EXTERNAL_POINTS = 40;        // stała stawka, bo nie znamy prawdziwej popularności
const SOURCE_TIMEOUT_MS = 4000;    // tyle czekamy na jedno źródło, potem pytamy następne
const SOURCES_TIMEOUT_MS = 12000;  // tyle najdłużej trwa całe sprawdzanie
const SOURCE_PAUSE_MS = 60000;     // źródło, które zawiodło, pomijamy przez minutę
const SOURCE_CACHE_KEY = "iceberg-zrodla-1";
const SOURCE_CACHE_DAYS = 30;
const SOURCE_CACHE_LIMIT = 500;

// Przerywa zapytanie po czasie albo razem z sygnałem parent.
function limitedSignal(milliseconds, parent) {
  const controller = new AbortController();
  if (parent?.aborted) controller.abort();
  setTimeout(() => controller.abort(), milliseconds);
  parent?.addEventListener("abort", () => controller.abort());
  return controller.signal;
}

async function getJson(url, params, signal) {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`, { signal });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const data = await response.json();
  if (data?.error) throw new Error(`${url}: ${data.error.info ?? "błąd"}`);
  return data;
}

const mediaWiki = (api, params, signal) =>
  getJson(api, { action: "query", format: "json", formatversion: "2", origin: "*", ...params }, signal);

const pageUrl = (base, title) => base + encodeURIComponent(title.replace(/ /g, "_"));

// Zamienia początek wikikodu na zwykły tekst (Fandom i Lost Media Wiki nie dają gotowych streszczeń).
function plainText(wikitext) {
  let text = wikitext.replace(/<!--[\s\S]*?-->/g, "").replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/gi, "");
  for (let before = ""; before !== text;) {
    before = text;
    text = text.replace(/\{\{[^{}]*\}\}|\{\|[^{}]*\|\}/g, "");
  }
  return text
    .replace(/\[\[[^[\]|]*:[^[\]]*\]\]/g, "")
    .replace(/\[\[(?:[^[\]|]*\|)?([^[\]]*)\]\]/g, "$1")
    .replace(/\[https?:\S+ ?([^\]]*)\]/g, "$1")
    .replace(/<[^>]*>|'{2,}|__\w+__/g, "")
    .split(/^=+.*=+\s*$/m).map((part) => part.trim()).find(Boolean) ?? "";
}

// Szuka w wiki. Każdy wynik to { title, names, about, text, url }: names to nazwa i przekierowania,
// a about to początek artykułu i kategorie, po których sprawdzamy, czy hasło pasuje do pytania.
async function searchWiki({ api, page, extracts }, text, signal) {
  const data = await mediaWiki(api, {
    generator: "search", gsrsearch: text, gsrlimit: "5",
    prop: `categories|redirects|pageprops|${extracts ? "extracts" : "revisions"}`, ppprop: "disambiguation",
    cllimit: "max", clshow: "!hidden", rdlimit: "max", rdnamespace: "0", rdshow: "!fragment",
    ...(extracts ? { exintro: "1", explaintext: "1", exlimit: "max" } : { rvprop: "content", rvslots: "main" })
  }, signal);
  return (data.query?.pages ?? [])
    .sort((a, b) => a.index - b.index)
    .filter((found) => found.pageprops?.disambiguation === undefined)
    .map((found) => {
      const code = found.revisions?.[0]?.slots?.main?.content ?? "";
      const intro = extracts ? found.extract ?? "" : plainText(code);
      return {
        title: found.title,
        names: [found.title, ...(found.redirects ?? []).map((redirect) => redirect.title)],
        // Dalej padają luźne wzmianki („popularny też w Polsce”), więc liczy się tylko początek i ramka z danymi.
        about: [found.title, intro.slice(0, 400), code.match(/Lokalizacja\s*=\s*[^|\n}]*/i)?.[0] ?? "",
          ...(found.categories ?? []).map((category) => category.title)].join("\n"),
        text: intro,
        url: pageUrl(page, found.title)
      };
    });
}

async function searchWikidata(text, signal) {
  const api = "https://www.wikidata.org/w/api.php";
  const common = { format: "json", formatversion: "2", origin: "*" };
  const list = await getJson(api, { ...common, action: "wbsearchentities", search: text, language: "pl", uselang: "pl", limit: "7" }, signal);
  const ids = (list.search ?? []).map((item) => item.id);
  if (ids.length === 0) return [];
  const data = await getJson(api, {
    ...common, action: "wbgetentities", ids: ids.join("|"), props: "labels|aliases|descriptions|claims", languages: "pl|en|mul"
  }, signal);
  return ids.map((id) => data.entities?.[id]).filter((item) => item && item.missing === undefined).map((item) => {
    const labels = ["pl", "mul", "en"].map((language) => item.labels?.[language]?.value).filter(Boolean);
    const aliases = Object.values(item.aliases ?? {}).flat().map((alias) => alias.value);
    const text = item.descriptions?.pl?.value ?? "";
    // Fakty zapisujemy jako wiersze „właściwość:wartość”, np. „P106:Q17125263” (zawód: youtuber).
    const facts = Object.entries(item.claims ?? {}).flatMap(([property, claims]) =>
      claims.map((claim) => `${property}:${claim.mainsnak?.datavalue?.value?.id ?? ""}`));
    return { title: labels[0] ?? item.id, names: [...labels, ...aliases], about: [text, ...facts].join("\n"), text, url: `https://www.wikidata.org/wiki/${item.id}` };
  });
}

// Wikisłownik: liczą się tylko polskie znaczenia oznaczone jako slang.
async function searchWiktionary(text, signal) {
  const lower = text.toLowerCase();
  const titles = [...new Set([text, lower, text.toUpperCase(), lower.charAt(0).toUpperCase() + lower.slice(1)])];
  const data = await mediaWiki("https://pl.wiktionary.org/w/api.php", {
    titles: titles.join("|").slice(0, 400), prop: "revisions", rvprop: "content", rvslots: "main"
  }, signal);
  return (data.query?.pages ?? []).flatMap((found) => {
    const code = found.revisions?.[0]?.slots?.main?.content ?? "";
    const polish = code.split(/^== /m).find((section) => section.includes("{{język polski}}")) ?? "";
    const meaning = polish.split("\n").find((line) => /^: ?\(\d+\.\d+\).*\{\{slang/.test(line) && !/więzien|przestęp|narko|wojsk/i.test(line));
    if (!meaning) return [];
    const description = plainText(meaning.replace(/^: ?\([\d.]+\)\s*/, ""));
    return [{ title: found.title, names: [found.title], about: "slang", text: description, url: pageUrl("https://pl.wiktionary.org/wiki/", found.title) }];
  });
}

async function searchTvmaze(text, signal) {
  const list = await getJson("https://api.tvmaze.com/search/shows", { q: text }, signal);
  return list.map(({ show }) => ({
    title: show.name, names: [show.name], about: `język:${show.language}\nkanał:${show.webChannel?.name ?? ""}`, text: "", url: show.url
  }));
}

async function searchCheapshark(text, signal) {
  const list = await getJson("https://www.cheapshark.com/api/1.0/games", { title: text, limit: "60" }, signal);
  return list.map((found) => ({
    title: found.external, names: [found.external], about: "gra", text: "",
    url: found.steamAppID ? `https://store.steampowered.com/app/${found.steamAppID}/` : "https://www.cheapshark.com/"
  }));
}

const POLISH = /polsk|polsce|polak|polka/i;
const POLISH_DATA = /polsk|^(P27|P17|P495):Q36$|^(P407|P364):Q809$/im; // kraj: Polska albo język: polski
const not = (pattern) => ({ test: (text) => !pattern.test(text) });

// Źródła pytamy po kolei. Hasło musi pasować do wszystkich wzorców swojej kategorii.
// Kategorii bez wzorców (cytaty, pasty, virale...) żadne z nich nie potwierdza wiarygodnie, więc o nie nie pytamy.
const SOURCES = [
  {
    id: "wikipedia", name: "Wikipedia", link: "Artykuł w Wikipedii", license: "CC BY-SA 4.0",
    search: (text, signal) => searchWiki({ api: "https://pl.wikipedia.org/w/api.php", page: "https://pl.wikipedia.org/wiki/", extracts: true }, text, signal),
    rules: {
      "youtuber": [POLISH, /youtuber|wideobloger|vloger|osobowości youtube|kana[łl]\S* (w serwisie |na )?youtube/i],
      "streamer": [POLISH, /streamer|twitch|kick\.com/i],
      "strona": [POLISH, /stron\S+ internetow|serwis\S* (internetow|społeczno)|portal|forum internetow|witryn/i],
      "gra": [/gr[ay] (komputerow|przeglądarkow|wideo)|komputerow\S+ gr|mmo/i, /windows|mmo|przeglądark|ms-dos|komputer\S* osobist/i],
      "flash": [/\bgr[aęy]\b/i, /flash|przeglądark/i],
      "relikt": [/komunikator|oprogramowani|program komputerow|przeglądark\S+ internetow|usług\S+ internetow|protok[oó]ł|p2p|peer-to-peer/i],
      "seria": [POLISH, /(serial|seria|program)\S* internetow|internetow\S+ (serial|seria|program)|web ?(serial|series)|(serial|seria|program)[^.]{0,120}youtube/i],
      "mem": [POLISH, /^Kategoria:Memy internetowe$/m]
    }
  },
  {
    id: "youtube-wiki", name: "YouTube Wiki", link: "Artykuł w polskiej YouTube Wiki", license: "CC BY-SA",
    search: (text, signal) => searchWiki({ api: "https://youtube.fandom.com/pl/api.php", page: "https://youtube.fandom.com/pl/wiki/" }, text, signal),
    reject: /^Kategoria:Do usunięcia$/m,
    rules: {
      "youtuber": [POLISH, /^Kategoria:Youtuberzy$/m],
      "wczesny-youtube": [POLISH, /^Kategoria:Youtuberzy od 20(0\d|1[0-3]) roku$/m],
      "streamer": [POLISH, /^Kategoria:Streamerzy$/m],
      "drama": [/^Kategoria:(Dramy|Afery)$/m, not(/^Kategoria:Youtuberzy$/m)],
      "seria": [/^Kategoria:(Serie|Zakończone serie|Programy)$/m, not(/^Kategoria:Youtuberzy$/m)]
    }
  },
  {
    id: "wikidata", name: "Wikidane", link: "Hasło w Wikidanych",
    search: searchWikidata,
    rules: {
      "youtuber": [POLISH_DATA, /youtuber|^P106:Q17125263$/im],
      "streamer": [POLISH_DATA, /streamer|^P106:(Q57414145|Q50279140)$/im],
      "strona": [POLISH_DATA, /portal|(serwis|forum|strona) internetow|^P31:(Q35127|Q186165|Q3220391|Q168210)$/im],
      "gra": [/^P31:(Q7889|Q4485157)$/m, /^P400:Q1406$/m, not(/^P400:Q6368$/m)],  // Windows, ale nie w przeglądarce
      "flash": [/^P31:(Q7889|Q848991)$/m, /^P31:Q848991$|^P400:(Q6368|Q165658)$/m], // przeglądarka albo Flash
      "relikt": [/^P31:(Q2462003|Q6368)$/m],                                       // komunikator, przeglądarka
      "seria": [POLISH_DATA, /^P31:(Q526877|Q117467240)$/m],
      "mem": [POLISH_DATA, /^P31:Q2927074$/m]
    }
  },
  {
    id: "lost-media", name: "Polskie Lost Media Wiki", link: "Artykuł w Polskie Lost Media Wiki", license: "CC BY-SA 4.0",
    search: (text, signal) => searchWiki({ api: "https://plm.miraheze.org/w/api.php", page: "https://plm.miraheze.org/wiki/" }, text, signal),
    rules: {
      "strona": [/^Kategoria:Strony internetowe$/m, not(/^Kategoria:Gry przeglądarkowe$/m)],
      "gra": [/^Kategoria:Gry komputerowe$/m],
      "flash": [/^Kategoria:Gry przeglądarkowe$/m],
      "relikt": [/^Kategoria:Programy komputerowe$/m],
      "seria": [/^Kategoria:(Animacje|Seriale|Programy)$/m, /^Kategoria:(YouTube|Internet)$/m]
    }
  },
  {
    id: "tvmaze", name: "TVmaze", link: "Strona serii w TVmaze", license: "CC BY-SA",
    search: searchTvmaze,
    rules: { "seria": [/^język:Polish$/m, /^kanał:YouTube$/m] }
  },
  {
    id: "cheapshark", name: "CheapShark", link: "Gra w katalogu CheapShark",
    search: searchCheapshark, exact: true, // katalog jest ogromny, więc literówka trafiałaby w przypadkową grę
    rules: { "gra": [/^gra$/m] }
  },
  {
    id: "wikislownik", name: "Wikisłownik", link: "Hasło w Wikisłowniku", license: "CC BY-SA 4.0",
    search: searchWiktionary, exact: true,
    rules: { "slang": [/^slang$/m] }
  }
];

const sourcesFor = (category) => SOURCES.filter((source) => source.rules[category.id]);

function readSourceCache() {
  try {
    const cache = JSON.parse(localStorage.getItem(SOURCE_CACHE_KEY));
    return cache && typeof cache === "object" && !Array.isArray(cache) ? cache : {};
  } catch {
    return {};
  }
}

function writeSourceCache(key, page) {
  const entries = Object.entries({ ...readSourceCache(), [key]: { time: Date.now(), page } })
    .sort((a, b) => b[1].time - a[1].time)
    .slice(0, SOURCE_CACHE_LIMIT);
  try {
    localStorage.setItem(SOURCE_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Brak miejsca albo zablokowany localStorage: gra działa dalej, tylko bez pamięci.
  }
}

// Zwraca pierwszy wynik, który ma właściwą nazwę i pasuje do kategorii, albo null.
function pickPage(pages, inputKeys, source, category) {
  for (const page of pages) {
    const names = page.names.map((name) => name.replace(/\s*\([^)]*\)$/, ""));
    const sameName = names.some((name) => keysOf(name).some((nameKey) =>
      inputKeys.some((inputKey) => matchScore(inputKey, nameKey) >= (source.exact ? 3 : 2))));
    if (!sameName || source.reject?.test(page.about)) continue;
    if (source.rules[category.id].every((rule) => rule.test(page.about))) {
      return { names: names.slice(0, 20), text: page.text.slice(0, 600), url: page.url };
    }
  }
  return null;
}

function shortText(text) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= 240 ? clean : `${clean.slice(0, 240).replace(/\s+\S*$/, "")}…`;
}

function sourceEntry(page, source, category) {
  // Jeśli źródło opisuje hasło, które już mamy pod inną nazwą, liczą się punkty z bazy.
  for (const name of page.names) {
    const known = findAnswer(name, category);
    if (known.status === "ok" && known.score === 3) return known.entry;
  }
  return {
    answer: page.names[0], aliases: [], tags: ["spoza bazy"], points: EXTERNAL_POINTS,
    context: shortText(page.text) || `Hasło potwierdzone w źródle: ${source.name}.`,
    popularitySource: `Hasła nie ma w bazie, więc dostajesz stałą stawkę ${EXTERNAL_POINTS} pkt.`,
    url: page.url, urlLabel: source.link, license: page.text ? source.license : undefined
  };
}

// Pojedyncze zerwane połączenie ponawiamy od razu. Limit czasu i odmowa serwera to już awaria.
async function searchSource(source, text, signal) {
  const limited = limitedSignal(SOURCE_TIMEOUT_MS, signal);
  try {
    return await source.search(text, limited);
  } catch (error) {
    if (limited.aborted || !(error instanceof TypeError)) throw error;
    return source.search(text, limited);
  }
}

const pausedSources = new Map(); // id źródła -> do kiedy je pomijamy

// Pyta źródła po kolei, aż któreś potwierdzi hasło. Awaria jednego nie zatrzymuje następnych.
// Zwraca { status: "ok", entry } | { status: "none", checked } | { status: "error" } | { status: "unsupported" }
async function askSources(input, category, signal, onSource) {
  const sources = sourcesFor(category);
  if (sources.length === 0) return { status: "unsupported" };
  const key = normalize(input);
  const inputKeys = keysOf(input);
  if (key.length < (category.id === "slang" ? 2 : 3) || isGeneric(withoutTags(key, category.tags ?? []) || "gra")) {
    return { status: "none", checked: [] };
  }

  const checked = [];
  for (const source of sources) {
    const cacheKey = `${source.id}|${category.id}|${key}`;
    const saved = readSourceCache()[cacheKey];
    let page;
    if (saved && Date.now() - saved.time < SOURCE_CACHE_DAYS * 86400000) {
      page = saved.page;
    } else {
      if (signal?.aborted) break;
      if (pausedSources.get(source.id) > Date.now()) continue;
      onSource?.(source.name);
      try {
        page = pickPage(await searchSource(source, input.trim(), signal), inputKeys, source, category);
      } catch {
        // Brak sieci, limit czasu, CORS albo zmiana w API. Przerwanie przez gracza to nie awaria źródła.
        if (!signal?.aborted) pausedSources.set(source.id, Date.now() + SOURCE_PAUSE_MS);
        continue;
      }
      writeSourceCache(cacheKey, page);
    }
    if (page) return { status: "ok", entry: sourceEntry(page, source, category) };
    checked.push(source.name);
  }
  return checked.length > 0 ? { status: "none", checked } : { status: "error" };
}

/* ============================================================
   Opcjonalny serwer z folderu backend/ (AI i zgłoszenia)
   ============================================================ */

// Adres Cloudflare Workera, np. "https://kafejka.twoja-nazwa.workers.dev".
// Pusty = serwer wyłączony, a gra działa w całości w przeglądarce. Nigdy nie wpisuj tu klucza API.
const BACKEND_URL = "";
const BACKEND_TIMEOUT_MS = 30000;  // AI szuka w sieci, więc to trwa dłużej niż otwarte źródła

async function backendRequest(path, payload, signal) {
  const response = await fetch(BACKEND_URL.replace(/\/+$/, "") + path, {
    method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error(`Serwer: ${response.status}`);
  return response.json();
}

// Zwraca to samo co askSources: { status: "ok", entry } | { status: "none" } | { status: "error" }
async function askBackend(input, category, signal) {
  try {
    const found = await backendRequest("/sprawdz", { category: category.id, answer: input }, signal);
    if (!found.ok) return { status: "none" };
    // AI mogło podać pełną nazwę hasła, które już mamy. Wtedy liczą się punkty z bazy.
    const known = findAnswer(found.name, category);
    if (known.status === "ok" && known.score === 3) return { status: "ok", entry: known.entry };
    return { status: "ok", entry: {
      answer: found.name, aliases: [], tags: ["spoza bazy"], points: EXTERNAL_POINTS, context: shortText(found.context),
      popularitySource: `Hasła nie ma w bazie, więc dostajesz stałą stawkę ${EXTERNAL_POINTS} pkt.`,
      url: found.source, urlLabel: "Źródło znalezione przez AI"
    } };
  } catch {
    return { status: "error" };
  }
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
  startRound();
}

function startRound() {
  const category = currentCategory();
  const rideTime = kafejka.goToRound(roundIndex(), game.categories.length);
  showScreen("game");
  game.phase = "question";
  renderHud(roundIndex() + 1);

  $("category-name").textContent = category.name;
  $("question").textContent = category.question;
  $("view-question").hidden = false;
  $("view-result").hidden = true;
  $("answer-input").value = "";
  setMessage($("message"), "");
  $("report").hidden = true;
  $("timer").hidden = !game.useTimer;
  $("answer-input").focus({ preventScroll: true });

  // Jazda windą nie zabiera czasu na odpowiedź.
  if (game.useTimer) startTimer(ROUND_SECONDS * 1000 + rideTime);
}

/* ---------- Timer ---------- */

let timerId = 0;
let deadline = 0;

function startTimer(milliseconds = ROUND_SECONDS * 1000) {
  deadline = performance.now() + milliseconds;
  clearInterval(timerId);
  timerId = setInterval(tick, 100);
  tick();
}

function stopTimer() {
  clearInterval(timerId);
}

function tick() {
  const left = Math.min(ROUND_SECONDS * 1000, Math.max(0, deadline - performance.now()));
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

function rejectAnswer(text) {
  const input = $("answer-input");
  setMessage($("message"), text, true);
  input.focus();
  input.select();
  input.classList.remove("shake");
  void input.offsetWidth; // restart animacji
  input.classList.add("shake");
}

let outsideCheck = null; // trwające sprawdzanie poza bazą

function endOutsideCheck() {
  outsideCheck?.abort();
  outsideCheck = null;
  $("answer-input").readOnly = false;
  $("answer-submit").disabled = false;
}

const canCheckOutside = (category) => sourcesFor(category).length > 0 || Boolean(BACKEND_URL);

// Pyta otwarte źródła, a potem opcjonalny serwer, o odpowiedź spoza bazy. Zegar w tym czasie stoi.
async function checkOutsideBase(value) {
  const check = new AbortController();
  outsideCheck = check;
  const timeLeft = deadline - performance.now();
  stopTimer();
  $("answer-input").readOnly = true;
  $("answer-submit").disabled = true;
  const category = currentCategory();
  setMessage($("message"), `Nie ma w bazie: „${value}”. Sprawdzam dalej…`);
  let found = await askSources(value, category, limitedSignal(SOURCES_TIMEOUT_MS, check.signal), (name) => {
    if (outsideCheck === check) setMessage($("message"), `Nie ma w bazie: „${value}”. Sprawdzam dalej: ${name}…`);
  });
  if (outsideCheck !== check) return; // runda pominięta w trakcie sprawdzania
  if (BACKEND_URL && found.status !== "ok") {
    setMessage($("message"), `Nie ma w bazie: „${value}”. AI szuka potwierdzenia w sieci…`);
    found = await askBackend(value, category, limitedSignal(BACKEND_TIMEOUT_MS, check.signal));
    if (outsideCheck !== check) return;
  }

  endOutsideCheck();
  if (found.status === "ok") {
    finishRound(found.entry);
    return;
  }
  if (game.useTimer) startTimer(timeLeft);
  if (found.status === "error") {
    rejectAnswer(`Nie ma w bazie: „${value}”. Nie udało się połączyć ${BACKEND_URL ? "z serwerem" : "ze źródłami w sieci"}, ale możesz grać dalej.`);
  } else {
    const checked = found.checked?.length ? ` Szukałem też tu: ${found.checked.join(", ")}.` : "";
    rejectAnswer(`Nie ma w bazie: „${value}”.${checked} Możesz próbować dalej.`);
  }
  offerReport(value);
}

// Zgłaszanie braku w trybie losowym działa tylko z serwerem. Daily ma własne zgłoszenia.
function offerReport(value) {
  if (!BACKEND_URL) return;
  $("report").dataset.answer = value;
  $("report").disabled = false;
  $("report").hidden = false;
}

async function sendReport() {
  const button = $("report");
  const round = roundIndex();
  button.disabled = true;
  let text = "Zgłoszenie wysłane. Dzięki!";
  try {
    await backendRequest("/zglos", { category: currentCategory().id, answer: button.dataset.answer }, limitedSignal(10000));
  } catch {
    text = "Nie udało się wysłać zgłoszenia. Spróbuj ponownie później.";
  }
  if (round !== roundIndex()) return; // gracz jest już w innej rundzie
  button.hidden = true;
  setMessage($("message"), text);
}

function submitAnswer() {
  if (game.phase !== "question" || outsideCheck) return;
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

  if (found.status === "ambiguous") {
    rejectAnswer(`„${value}” pasuje do kilku odpowiedzi. Napisz dokładniej.`);
  } else if (canCheckOutside(currentCategory())) {
    checkOutsideBase(value);
  } else {
    rejectAnswer(`Nie ma w bazie: „${value}”. Możesz próbować dalej.`);
    offerReport(value);
  }
}

function finishRound(entry, missLabel = "Runda pominięta") {
  if (game.phase !== "question") return;
  endOutsideCheck();
  stopTimer();
  game.phase = "result";
  const category = currentCategory();
  const points = entry ? entry.points : 0;
  game.results.push({ category, entry, points });
  renderHud(game.results.length);
  renderResult(category, entry, points, missLabel);
}

function renderTags(node, tags) {
  node.replaceChildren(...tags.map((tag) => el("li", "", tag)));
  node.hidden = tags.length === 0;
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
  if (entry?.url) {
    const link = el("a", "", entry.urlLabel ?? "Źródło");
    link.href = entry.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    $("result-source").append(" ", link, entry.license ? ` (opis na licencji ${entry.license}).` : ".");
  }
  renderTags($("result-tags"), entry ? tagsOf(entry, category) : []);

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
  renderTags($("best-tags"), foundBest ? [] : tagsOf(best, category));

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

$("report").addEventListener("click", sendReport);

$("skip").addEventListener("click", () => finishRound(null));

$("next").addEventListener("click", (event) => {
  // Przytrzymany Enter z formularza nie może od razu przeskoczyć wyniku.
  if (event.detail === 0 && performance.now() - revealedAt < 400) return;
  if (game.results.length === game.categories.length) showSummary();
  else startRound();
});

$("share").addEventListener("click", shareResult);

$("again").addEventListener("click", () => {
  kafejka.goToStart();
  game.phase = "start";
  game.results = [];
  showScreen("start");
});

$("demo-gauge").append(buildGauge([], [
  { points: 5, label: "Friz. Znają go wszyscy." },
  { points: 36, label: "Klocuch. Zna go sporo osób." },
  { points: 96, label: "Ktoś, kogo pamiętasz tylko Ty.", main: true }
]));
