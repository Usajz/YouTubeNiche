"use strict";
/*
  Uzupełnianie tagów i aliasów partiami. Uruchamiaj w katalogu gry (Node.js):

    node narzedzia/tagi.js status                      ile haseł ma już własne tagi
    node narzedzia/tagi.js eksport streamer 50         zapisuje do partia.json 50 haseł bez tagów z kategorii
    node narzedzia/tagi.js eksport wszystkie 50        to samo, ale z całej bazy po kolei
    node narzedzia/tagi.js wczytaj                     sprawdza partia.json i dopisuje do data.js

  W partia.json uzupełniasz tylko: tags, verify, newAliases i source. Reszta jest do podglądu.
  Wczytywanie jest „wszystko albo nic”: przy jakimkolwiek błędzie data.js się nie zmienia.
*/
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const DATA = join(__dirname, "..", "data.js");
const BATCH = join(__dirname, "..", "partia.json");
const YEAR = /\b(?:19|20)\d\d\b/g;
const LINE = /^      \{ answer: /;

const parse = (source) => new Function(`${source}\nreturn CATEGORIES;`)();
const plain = (text) => text.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[^a-z0-9]/g, "");

// Jedno hasło = jedna linia, w tym samym zapisie co reszta pliku.
function format(entry) {
  const list = (values) => `[${values.map((value) => JSON.stringify(value)).join(", ")}]`;
  let line = `      { answer: ${JSON.stringify(entry.answer)}, aliases: ${list(entry.aliases)}, points: ${entry.points}, `
    + `context: ${JSON.stringify(entry.context)}, popularitySource: ${JSON.stringify(entry.popularitySource)}`;
  if (entry.tags?.length) line += `, tags: ${list(entry.tags)}`;
  if (entry.verify?.length) line += `, verify: ${list(entry.verify)}`;
  return `${line} },`;
}

function exportBatch(categories, id, count) {
  const chosen = id === "wszystkie" ? categories : categories.filter((category) => category.id === id);
  if (chosen.length === 0) throw new Error(`Nie ma kategorii „${id}”. Dostępne: ${categories.map((c) => c.id).join(", ")}`);
  return chosen
    .flatMap((category) => category.answers.filter((entry) => !entry.tags).map((entry) => ({
      category: category.id, answer: entry.answer, aliases: entry.aliases, context: entry.context,
      popularitySource: entry.popularitySource, tags: [], verify: [], newAliases: [], source: ""
    })))
    .slice(0, count);
}

function applyBatch(source, batch) {
  const categories = parse(source);
  const errors = [];
  const seen = new Set();
  const isList = (value) => Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim() === item && item);

  for (const item of batch) {
    const where = `${item.category} / ${item.answer}`;
    const category = categories.find((entry) => entry.id === item.category);
    const entry = category?.answers.find((answer) => answer.answer === item.answer);
    const { tags, verify = [], newAliases = [], source: link = "" } = item;
    if (!entry) { errors.push(`${where}: nie ma takiego hasła w data.js`); continue; }
    if (seen.has(where)) errors.push(`${where}: hasło powtórzone w partii`);
    seen.add(where);
    if (!isList(tags) || !isList(verify) || !isList(newAliases)) { errors.push(`${where}: tags, verify i newAliases muszą być listami niepustych tekstów`); continue; }
    if (tags.length === 0) { errors.push(`${where}: brak tagów (usuń hasło z partii, jeśli chcesz je pominąć)`); continue; }
    if (tags.length > 6) errors.push(`${where}: najwyżej 6 tagów`);
    if (new Set(tags.map(plain)).size !== tags.length) errors.push(`${where}: powtórzony tag`);

    // Rok musi wynikać z opisu hasła albo z podanego źródła.
    const known = `${entry.context} ${entry.popularitySource}`;
    for (const year of tags.join(" ").match(YEAR) ?? []) {
      if (!known.includes(year) && !/^https?:\/\/\S+$/.test(link)) {
        errors.push(`${where}: rok ${year} nie wynika z opisu. Podaj link w „source” albo usuń rok i wpisz verify: ["rok"]`);
      }
    }
    for (const alias of newAliases) {
      const owner = category.answers.find((answer) => [answer.answer, ...answer.aliases].some((name) => plain(name) === plain(alias)));
      if (owner) errors.push(`${where}: alias „${alias}” już należy do hasła „${owner.answer}”`);
      else if (!plain(alias)) errors.push(`${where}: pusty alias`);
      else entry.aliases.push(alias);
    }
    entry.tags = tags;
    entry.verify = verify;
  }
  if (errors.length) throw new Error(`Nic nie zapisano. Do poprawy:\n- ${errors.join("\n- ")}`);

  // Podmieniamy tylko linie haseł z partii.
  const entries = categories.flatMap((category) => category.answers.map((entry) => ({ entry, where: `${category.id} / ${entry.answer}` })));
  let index = 0;
  const result = source.split("\n").map((line) => {
    if (!LINE.test(line)) return line;
    const { entry, where } = entries[index++];
    return seen.has(where) ? format(entry) + (line.endsWith("\r") ? "\r" : "") : line;
  }).join("\n");
  if (index !== entries.length || JSON.stringify(parse(result)) !== JSON.stringify(categories.map((category) => ({
    ...category, answers: category.answers.map(({ verify, ...entry }) => (verify?.length ? { ...entry, verify } : entry))
  })))) throw new Error("Nic nie zapisano: data.js ma nietypowy układ linii.");
  return result;
}

if (require.main === module) {
  try {
    const source = readFileSync(DATA, "utf8");
    const [command, id = "wszystkie", count = "50"] = process.argv.slice(2);
    if (command === "status") {
      for (const category of parse(source)) {
        const tagged = category.answers.filter((entry) => entry.tags).length;
        const open = category.answers.filter((entry) => entry.verify?.length).length;
        console.log(`${category.id.padEnd(16)} ${tagged}/${category.answers.length} z tagami, ${open} do weryfikacji`);
      }
    } else if (command === "eksport") {
      const batch = exportBatch(parse(source), id, Number(count));
      writeFileSync(BATCH, `${JSON.stringify(batch, null, 2)}\n`);
      console.log(`partia.json: ${batch.length} haseł do uzupełnienia.`);
    } else if (command === "wczytaj") {
      const batch = JSON.parse(readFileSync(BATCH, "utf8"));
      writeFileSync(DATA, applyBatch(source, batch));
      console.log(`Zapisano ${batch.length} haseł w data.js.`);
    } else {
      console.log("Użycie: node narzedzia/tagi.js status | eksport <kategoria|wszystkie> <ile> | wczytaj");
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { parse, exportBatch, applyBatch };
