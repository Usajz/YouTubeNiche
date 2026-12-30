"use strict";

/*
  KAFEJKA: pięć pięter tej samej kafejki, każde kilka lat starsze.
  Ten plik rysuje pokoje i prowadzi windę. Nie wie nic o punktach ani odpowiedziach.

  Kolory interfejsu każdej ery są w style.css pod [data-era="1"] … [data-era="5"].
  Rysunki powstają z prostokątów na siatce, więc krawędzie są zawsze ostre.
  Jeden piksel rysunku to --px pikseli strony (4 na komputerze, 3 na telefonie).
*/

const ERAS = [
  { era: 1, floor: "Parter", from: 2026, to: 2020, name: "Stream room", color: "#120d24" },
  { era: 2, floor: "Piętro −1", from: 2019, to: 2015, name: "Era YouTube’a i CS:GO", color: "#18202f" },
  { era: 3, floor: "Piętro −2", from: 2014, to: 2010, name: "Era Minecrafta i Kwejka", color: "#c79a63" },
  { era: 4, floor: "Piętro −3", from: 2009, to: 2005, name: "Piwniczna kafejka", color: "#4d5540" },
  { era: 5, floor: "Piętro −4", from: 2003, to: 1995, name: "Głębokie podziemie", color: "#23282a" }
];

/* ============================================================
   Pędzle
   ============================================================ */

const W = 640;        // szerokość sceny
const TOP_H = 84;     // górna część: ściana i sufit
const LOW_H = 124;    // dolna część: biurko i to, co pod nim
const DESK = 84;      // wysokość blatu w dolnej części
const CENTER = 320;   // tu stoi monitor gracza

const box = (x, y, w, h, fill, extra = "") =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra && ` class="${extra}"`}/>`;
const boxes = (fill, ...list) => list.map(([x, y, w, h]) => box(x, y, w, h, fill)).join("");

// Napisy na dekoracjach rysujemy z pikseli, więc nie są tekstem i nie da się ich zaznaczyć ani skopiować.
// Litera to 7 wierszy po 5 pikseli, każdy wiersz jako jedna cyfra o podstawie 32 (0-v).
const LETTERS = {
  A: "ehhvhhh", C: "ehggghe", D: "uhhhhhu", E: "vgguggv", I: "v44444v", K: "hikokih", L: "ggggggv", M: "hrllhhh", O: "ehhhhhe",
  R: "uhhukih", S: "fgge11u", U: "hhhhhhe", V: "hhhhha4", W: "hhhllrh", Y: "hha4444", Z: "v1248gv", "!": "4444404"
};
const sign = (x, y, text, fill) => {
  let path = "";
  [...text].forEach((letter, i) => [...LETTERS[letter]].forEach((row, dy) => {
    for (let dx = 0; dx < 5; dx++) {
      if (parseInt(row, 32) & (16 >> dx)) path += `M${x + i * 6 + dx} ${y - 8 + dy}h1v1h-1z`;
    }
  }));
  return `<path d="${path}" fill="${fill}"/>`;
};
const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join("");

// Obrazek z liter: każda litera to kolor z palety, kropka to przezroczysty piksel.
function sprite(x, y, palette, rows) {
  let out = "";
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length;) {
      let end = dx + 1;
      while (row[end] === row[dx]) end++;
      if (row[dx] !== ".") out += box(x + dx, y + dy, end - dx, 1, palette[row[dx]]);
      dx = end;
    }
  });
  return out;
}

// Kot kafejkowy. Jest na każdym piętrze.
const cat = (x, y) => sprite(x, y, { a: "#e08a3c", b: "#b5622a", c: "#2a1a18", d: "#f6d3a4" }, [
  ".............a...a",
  ".............aa.aa",
  "....aaaaaa...aaaaa",
  "..aabaabaabaaacaca",
  ".aabaabaabaaaaadda",
  "aaabaabaabaaaaaaa.",
  "aaaaaaaaaaaddddaa.",
  "bbbaaaaaaaaaddd..."
]);

/* ============================================================
   Sprzęt z danej ery: monitor, komputer, klawiatura
   x to środek stanowiska, a y=DESK to blat.
   ============================================================ */

const screens = {
  // Transmisja: gra, kamerka i czat
  stream: (x, y, w, h) => box(x, y, w, h, "#1c1440") + box(x, y + h - 9, w - 15, 9, "#3b2a7a")
    + boxes("#5be7f0", [x + 8, y + h - 15, 5, 6], [x + 22, y + h - 20, 4, 11])
    + box(x + 2, y + 2, 13, 9, "#ff4f9a") + boxes("#ffd9c2", [x + 6, y + 4, 5, 4]) + box(x + 5, y + 8, 7, 3, "#2a1a4d")
    + box(x + w - 14, y, 14, h, "#0d0922")
    + repeat(7, (i) => box(x + w - 12, y + 3 + i * 4, [9, 6, 10, 4, 8, 10, 5][i], 1, ["#a77bff", "#5be7f0", "#8d86b8"][i % 3], "czat")),
  // Pustynna mapa i celownik
  shooter: (x, y, w, h) => box(x, y, w, h, "#7fb2d8") + box(x, y + 14, w, h - 14, "#d6a65b")
    + box(x + 4, y + 7, 14, 14, "#b98243") + box(x + 8, y + 13, 6, 8, "#5e3f22")
    + box(x + w - 18, y + 10, 18, 9, "#c69150") + box(x + w - 14, y + h - 9, 12, 5, "#2b2f36") + box(x + w - 20, y + h - 8, 7, 2, "#2b2f36")
    + boxes("#7dff6a", [x + w / 2 - 4, y + 15, 3, 1], [x + w / 2 + 2, y + 15, 3, 1], [x + w / 2, y + 11, 1, 3], [x + w / 2, y + 17, 1, 3]),
  // Świat z klocków
  blocks: (x, y, w, h) => box(x, y, w, h, "#86c5ff") + boxes("#fff", [x + 6, y + 4, 12, 3], [x + 30, y + 7, 9, 2])
    + box(x, y + h - 12, w, 12, "#8a5a34") + box(x, y + h - 12, w, 3, "#5fae3a")
    + box(x + 28, y + h - 18, 14, 6, "#8a5a34") + box(x + 28, y + h - 18, 14, 2, "#5fae3a")
    + box(x + 10, y + h - 22, 3, 10, "#6b4526") + box(x + 5, y + h - 28, 13, 8, "#3f8a2c")
    + repeat(6, (i) => box(x + 3 + i * 8, y + h - 7 + (i % 2) * 3, 3, 2, "#6f4627")),
  // Portal społecznościowy: nagłówek, zdjęcie, komentarze
  profile: (x, y, w, h) => box(x, y, w, h, "#f4f7fa") + box(x, y, w, 5, "#3f73b5") + box(x + 3, y + 8, 13, 12, "#a9c4e2")
    + box(x + 7, y + 10, 5, 4, "#f0c39c") + box(x + 5, y + 15, 9, 5, "#cf5f4c")
    + repeat(5, (i) => box(x + 20, y + 9 + i * 4, [18, 24, 14, 22, 10][i], 2, "#9fb0c0")),
  // Dwuwymiarowe RPG z lotu ptaka
  rpg: (x, y, w, h) => box(x, y, w, h, "#3d7a34") + box(x + 6, y, 7, h, "#a68a56") + box(x + 6, y + 14, w - 18, 6, "#a68a56")
    + box(x + 20, y + 3, 10, 8, "#7d7d78") + box(x + 23, y + 7, 4, 4, "#2b2a26") + boxes("#23531f", [x + 17, y + 23, 5, 5], [x, y + 5, 4, 5])
    + box(x + 14, y + 13, 3, 5, "#d3b04a") + box(x + 14, y + 11, 3, 2, "#e8bd95") + box(x + w - 9, y, 9, h, "#55524a")
    + boxes("#b5312c", [x + w - 7, y + 3, 5, 1]) + boxes("#3a5fc4", [x + w - 7, y + 6, 5, 1]),
  // Lista kontaktów komunikatora
  chat: (x, y, w, h) => box(x, y, w, h, "#4a7f9f") + box(x + w - 20, y + 1, 18, h - 5, "#ece9d8") + box(x + w - 20, y + 1, 18, 3, "#2f5fb8")
    + repeat(5, (i) => box(x + w - 18, y + 7 + i * 4, 2, 2, ["#f2c21b", "#f2c21b", "#c33", "#999", "#999"][i]) + box(x + w - 14, y + 7 + i * 4, [9, 7, 10, 6, 8][i], 1, "#555"))
    + box(x + 3, y + 5, 13, 11, "#ece9d8") + box(x + 3, y + 5, 13, 2, "#2f5fb8") + box(x, y + h - 3, w, 3, "#3a6ac0") + box(x, y + h - 3, 7, 3, "#3f9a3a"),
  // Turkusowy pulpit
  desktop: (x, y, w, h) => box(x, y, w, h, "#0a7c7c") + repeat(3, (i) => box(x + 3, y + 3 + i * 8, 5, 4, ["#d8d8d0", "#e6cf5c", "#d8d8d0"][i]) + box(x + 2, y + 8 + i * 8, 7, 1, "#c9d8d4"))
    + box(x + 13, y + 5, 21, 15, "#c0c0c0") + box(x + 13, y + 5, 21, 3, "#0b1f7a") + box(x + 16, y + 12, 15, 3, "#fff") + box(x + 16, y + 12, 7, 3, "#0b1f7a")
    + box(x, y + h - 3, w, 3, "#c0c0c0") + box(x + 1, y + h - 3, 6, 2, "#e8e8e8"),
  // Terminal modemu
  terminal: (x, y, w, h) => box(x, y, w, h, "#0c130e") + repeat(6, (i) => box(x + 3, y + 3 + i * 4, [18, 26, 9, 22, 14, 6][i], 1, "#5fae74")) + box(x + 11, y + 23, 3, 2, "#a7f0b8", "miga")
};

function thinMonitor(x, screen, led) {
  return box(x - 4, DESK - 14, 8, 12, "#0a0716") + boxes("#2b2347", [x - 13, DESK - 2, 26, 2])
    + box(x - 31, DESK - 48, 62, 36, "#07050f") + screens[screen](x - 30, DESK - 47, 60, 33)
    + box(x - 31, DESK - 12, 62, 1, led);
}
function gamingMonitor(x, screen) {
  return box(x - 4, DESK - 14, 8, 12, "#15181f") + box(x - 14, DESK - 3, 28, 3, "#20252f") + box(x - 14, DESK - 3, 28, 1, "#e0662a")
    + box(x - 28, DESK - 50, 56, 38, "#11141a") + box(x - 28, DESK - 50, 56, 1, "#3a4252") + screens[screen](x - 25, DESK - 47, 50, 31)
    + box(x + 21, DESK - 14, 3, 1, "#ff5a36");
}
function wideMonitor(x, screen) {
  return box(x - 5, DESK - 12, 10, 10, "#8f959c") + box(x - 15, DESK - 3, 30, 3, "#b9bec4") + box(x - 15, DESK - 3, 30, 1, "#e6e9ec")
    + box(x - 26, DESK - 46, 52, 35, "#26282c") + box(x - 26, DESK - 46, 52, 1, "#6c7178") + box(x - 26, DESK - 14, 52, 3, "#b9bec4") + screens[screen](x - 23, DESK - 43, 46, 28)
    + box(x + 20, DESK - 13, 2, 1, "#3e7ee0");
}
function crtMonitor(x, screen, c, off = false) {
  return box(x - 13, DESK - 4, 26, 4, c.dark) + box(x - 9, DESK - 7, 18, 3, c.shade)
    + box(x - 27, DESK - 51, 54, 45, c.dark) + box(x - 27, DESK - 51, 52, 43, c.body) + box(x - 27, DESK - 51, 52, 1, c.light) + box(x - 27, DESK - 51, 1, 43, c.light)
    + box(x - 22, DESK - 46, 42, 31, "#1c1d1a") + (off ? box(x - 21, DESK - 45, 40, 29, "#262b28") + box(x - 18, DESK - 42, 9, 2, "#48504b") : screens[screen](x - 21, DESK - 45, 40, 29))
    + boxes(c.shade, [x - 21, DESK - 12, 3, 2], [x - 16, DESK - 12, 3, 2], [x - 11, DESK - 12, 3, 2]) + box(x + 14, DESK - 12, 4, 2, off ? c.shade : "#64d05a");
}

function keyboard(x, y, body, key, accent = key) {
  return box(x, y, 50, 9, body)
    + repeat(3, (row) => repeat(11, (i) => box(x + 2 + i * 4 + row % 2, y + 1 + row * 2, 3, 1, i === 10 || row === 2 && i === 0 ? accent : key)))
    + box(x + 13, y + 7, 20, 1, key) + box(x + 38, y + 7, 8, 1, accent);
}
const mouse = (x, y, body, line) => box(x, y, 6, 8, body) + box(x, y, 6, 3, line) + box(x + 2, y, 1, 3, body);

// Blat ciągnie się poza kadr, żeby starczył na najszersze ekrany.
function desk(top, edge, front, under, floor) {
  return box(-1000, DESK + 12, 2640, 28, under) + box(-1000, DESK, 2640, 11, top) + box(-1000, DESK, 2640, 1, edge)
    + box(-1000, DESK + 11, 2640, 3, front) + box(-1000, LOW_H - 6, 2640, 6, floor);
}
const legs = (fill, ...xs) => xs.map((x) => box(x, DESK + 14, 5, 22, fill)).join("");

function chair(x, body, stripe, dark) {
  return box(x - 11, DESK - 34, 22, 6, body) + box(x - 14, DESK - 28, 28, 34, body) + box(x - 17, DESK - 20, 5, 16, body) + box(x + 12, DESK - 20, 5, 16, body)
    + box(x - 6, DESK - 34, 3, 40, stripe) + box(x + 3, DESK - 34, 3, 40, stripe) + box(x - 5, DESK - 30, 10, 4, dark)
    + box(x - 18, DESK + 6, 36, 7, body) + box(x - 3, DESK + 13, 6, 14, dark) + box(x - 14, DESK + 27, 28, 3, dark) + boxes(dark, [x - 15, DESK + 30, 4, 4], [x + 11, DESK + 30, 4, 4], [x - 2, DESK + 30, 4, 4]);
}

/* ============================================================
   Pięć pokoi. Każdy ma te same miejsca: stanowiska po bokach, ściana, sufit, kot.
   ============================================================ */

const rooms = {
  1: {
    wall: [32, 32, box(0, 0, 32, 32, "#17112e") + box(0, 31, 32, 1, "#1f183b") + box(31, 0, 1, 32, "#1f183b")],
    top() {
      const hex = (x, y, c, cls) => box(x + 3, y, 12, 14, c, cls) + box(x, y + 3, 18, 8, c, cls);
      const flat = (x, y, w, h, lit) => box(x, y, w, h, "#0b0819")
        + repeat(Math.floor((h - 4) / 6), (r) => repeat(Math.floor((w - 3) / 5), (c) => box(x + 2 + c * 5, y + 3 + r * 6, 3, 3, (r * 3 + c * 5 + x) % lit === 0 ? "#ffd36e" : "#231b42")));
      return box(-1000, 0, 2640, 3, "#0c0819") + box(-1000, 3, 1500, 2, "#a45cff", "led") + box(500, 3, 1140, 2, "#35e6f2", "led")
        + hex(150, 20, "#a45cff", "puls") + hex(167, 29, "#6f45d8") + hex(150, 38, "#35e6f2", "puls puls-2") + hex(184, 20, "#35e6f2")
        // Okno na blokowisko: jedyne piętro z widokiem
        + `<g transform="translate(-10)">`
        + box(430, 14, 84, 56, "#2f2753") + box(433, 17, 78, 50, "#251a4c") + box(433, 45, 78, 22, "#3a2560") + box(494, 22, 7, 7, "#f3e9c8")
        + flat(436, 34, 20, 33, 4) + flat(458, 27, 23, 40, 3) + flat(484, 39, 24, 28, 5) + box(471, 14, 2, 56, "#2f2753") + "</g>"
        // Napis na żywo
        + box(50, 26, 50, 20, "#0c0819") + boxes("#ff4f7e", [50, 26, 50, 1], [50, 45, 50, 1], [50, 26, 1, 20], [99, 26, 1, 20]) + box(56, 34, 4, 4, "#ff4f7e", "miga") + sign(64, 41, "LIVE", "#ffc4d3")
        + box(548, 40, 60, 3, "#2f2753") + boxes("#5be7f0", [556, 30, 5, 10]) + box(566, 33, 10, 7, "#ff4f9a") + box(582, 28, 7, 12, "#8d86b8");
    },
    low() {
      const tower = (x) => box(x, DESK - 34, 20, 34, "#0a0716") + box(x + 2, DESK - 32, 16, 30, "#1a1338")
        + ["#a45cff", "#35e6f2", "#ff4f9a"].map((c, i) => box(x + 5, DESK - 30 + i * 9, 8, 8, c, "puls") + box(x + 7, DESK - 28 + i * 9, 4, 4, "#0a0716")).join("");
      const router = (x) => boxes("#f1effa", [x, DESK - 5, 22, 5]) + boxes("#d3cee8", [x + 2, DESK - 17, 2, 12], [x + 18, DESK - 17, 2, 12]) + boxes("#35e6f2", [x + 4, DESK - 3, 2, 1], [x + 8, DESK - 3, 2, 1]) + box(x + 12, DESK - 3, 2, 1, "#7dff9a", "miga");
      return desk("#221a40", "#4c3d86", "#0d091c", "#0f0b20", "#0b0818") + box(-1000, DESK + 13, 2640, 1, "#a45cff", "led")
        + thinMonitor(185, "stream", "#a45cff") + thinMonitor(455, "stream", "#35e6f2") + thinMonitor(60, "stream", "#35e6f2") + thinMonitor(585, "stream", "#a45cff")
        + tower(126) + tower(488) + router(524) + cat(274, LOW_H - 9)
        + box(312, DESK - 16, 16, 14, "#0a0716") + boxes("#2b2347", [292, DESK - 1, 56, 3]) + box(292, DESK - 1, 56, 1, "#a45cff")
        + keyboard(288, DESK + 3, "#0a0716", "#5be7f0", "#ff4f9a") + mouse(346, DESK + 3, "#4c3d86", "#a45cff")
        + box(262, DESK - 1, 9, 10, "#35e6f2") + box(262, DESK - 1, 9, 2, "#baf7fb") + box(264, DESK + 3, 5, 3, "#0a0716")
        + legs("#2b2347", 120, 236, 400, 516);
    }
  },
  2: {
    wall: [32, 16, box(0, 0, 32, 16, "#1e283a") + boxes("#19212f", [0, 7, 32, 1], [0, 15, 32, 1], [15, 0, 1, 7], [31, 8, 1, 7])],
    top() {
      const foam = (x, y) => repeat(9, (i) => box(x + (i % 3) * 13, y + Math.floor(i / 3) * 13, 12, 12, "#141a26") + box(x + 3 + (i % 3) * 13, y + 3 + Math.floor(i / 3) * 13, 6, 6, "#273349"));
      const bulbs = repeat(45, (i) => box(-60 + i * 17, 7 + [0, 3, 5, 3][i % 4], 3, 4, i % 2 ? "#ff9f3d" : "#ffc677", i % 3 ? "" : "miga-wolno"));
      return box(-1000, 0, 2640, 4, "#121824") + repeat(45, (i) => box(-60 + i * 17, 5 + [0, 3, 5, 3][i % 4], 17, 1, "#0c1018")) + bulbs
        + foam(154, 26)
        // Plakat z pustynną mapą
        + box(440, 22, 46, 54, "#0f141d") + box(442, 24, 42, 50, "#e39a45") + box(442, 54, 42, 20, "#b56f2d") + box(449, 38, 28, 26, "#7f4a20") + box(457, 46, 12, 18, "#2b1a10") + box(470, 28, 8, 8, "#ffe2a3")
        // Półka: przycisk za subskrypcje, kubek, figurka
        + box(96, 66, 44, 3, "#4a3626") + box(100, 48, 20, 18, "#c9ced6") + box(103, 51, 14, 12, "#eef1f4") + boxes("#8c95a3", [108, 54, 2, 6], [110, 55, 2, 4], [112, 56, 1, 2]) + box(126, 56, 8, 10, "#e0662a")
        + box(500, 50, 40, 3, "#4a3626") + box(505, 38, 5, 12, "#4aa8ff") + box(511, 35, 5, 15, "#ff9f3d") + box(517, 40, 5, 10, "#e8edf5") + box(527, 40, 8, 10, "#e0662a") + box(529, 35, 4, 5, "#f0c39c");
    },
    low() {
      const tower = (x) => box(x, DESK + 13, 22, 26, "#0e1118") + box(x + 3, DESK + 17, 16, 2, "#4aa8ff") + box(x + 6, DESK + 23, 10, 10, "#ff5a36") + box(x + 9, DESK + 26, 4, 4, "#0e1118");
      return desk("#4b3526", "#74533a", "#2c1e15", "#131925", "#0e131d")
        + gamingMonitor(185, "shooter") + gamingMonitor(455, "shooter") + gamingMonitor(66, "shooter") + gamingMonitor(580, "shooter")
        + box(220, DESK - 24, 2, 24, "#2b313d") + box(215, DESK - 26, 12, 3, "#2b313d") + boxes("#e0662a", [213, DESK - 23, 5, 9], [224, DESK - 23, 5, 9])
        + tower(250) + tower(384)
        + box(312, DESK - 16, 16, 14, "#11141a") + box(294, DESK - 2, 52, 4, "#20252f") + box(294, DESK - 2, 52, 1, "#ff8a2a")
        + box(276, DESK + 2, 86, 9, "#1a2130") + keyboard(284, DESK + 2, "#11141a", "#8a95a8", "#ff5a36") + mouse(346, DESK + 2, "#4a5568", "#ff5a36")
        + box(260, DESK - 6, 7, 13, "#5ad04a") + box(260, DESK - 6, 7, 2, "#c7ccd4") + box(262, DESK - 2, 3, 6, "#0e1118")
        + legs("#2c1e15", 120, 232, 414, 516) + `<g transform="translate(0 14)">${chair(158, "#11141a", "#e0312a", "#2b313d")}${chair(482, "#11141a", "#3a7be0", "#2b313d")}</g>` + cat(340, LOW_H - 9);
    }
  },
  3: {
    wall: [16, 16, box(0, 0, 16, 16, "#dcb67f") + box(0, 0, 8, 16, "#d4ab72") + boxes("#c89c62", [3, 5, 2, 2], [11, 13, 2, 2])],
    top() {
      const lamp = (x) => box(x, 0, 1, 16, "#4d3a28") + box(x - 9, 20, 19, 4, "#a8452f") + box(x - 6, 16, 13, 4, "#c4573c") + box(x - 3, 24, 7, 4, "#fff3bf") + box(x - 22, 28, 45, 26, "#fff0b5", "blask") + box(x - 13, 24, 27, 16, "#fff0b5", "blask");
      const note = (x, y, c) => box(x, y, 9, 9, c) + box(x + 2, y + 3, 5, 1, "#8a7a5a") + box(x + 2, y + 5, 4, 1, "#8a7a5a") + box(x + 4, y - 1, 2, 2, "#c33b2c");
      return box(-1000, 0, 2640, 4, "#a67c4c") + lamp(210) + lamp(438) + lamp(-20) + lamp(660)
        // Plakat ze światem z klocków
        + `<g transform="translate(-22)">`
        + box(478, 18, 48, 56, "#6b4a2c") + box(480, 20, 44, 52, "#86c5ff") + box(480, 46, 44, 26, "#8a5a34") + box(480, 46, 44, 5, "#5fae3a") + box(490, 32, 14, 14, "#4fa33a") + boxes("#1d3a16", [492, 35, 3, 3], [499, 35, 3, 3], [495, 39, 4, 5]) + box(508, 26, 12, 4, "#fff") + "</g>"
        // Tablica korkowa
        + `<g transform="translate(38)">`
        + box(92, 22, 62, 44, "#7c5530") + box(95, 25, 56, 38, "#c98f50") + note(99, 30, "#fff6c9") + note(113, 34, "#cfe8ff") + note(127, 29, "#ffd2d2") + note(104, 47, "#d6f2c4") + note(134, 46, "#fff6c9") + "</g>"
        + box(556, 26, 22, 22, "#f7f2e4") + box(556, 26, 22, 1, "#7c5530") + boxes("#4d3a28", [566, 30, 2, 8], [566, 37, 7, 2]);
    },
    low() {
      const speaker = (x) => box(x, DESK - 24, 13, 24, "#3b3e44") + box(x, DESK - 24, 13, 1, "#7d828a") + box(x + 3, DESK - 21, 7, 6, "#1c1e21") + box(x + 2, DESK - 12, 9, 9, "#1c1e21") + box(x + 5, DESK - 9, 3, 3, "#8f959c");
      const tower = (x) => box(x, DESK + 14, 22, 25, "#2b2d31") + box(x + 2, DESK + 17, 18, 3, "#b9bec4") + box(x + 2, DESK + 22, 18, 3, "#b9bec4") + box(x + 9, DESK + 29, 4, 4, "#3e7ee0");
      return box(-1000, 40, 2640, DESK - 40, "#b98650") + box(-1000, 40, 2640, 2, "#8f6236") + repeat(166, (i) => box(-1000 + i * 16, 42, 1, DESK - 42, "#a4743f"))
        + desk("#b07a45", "#d9a468", "#7f5329", "#8f6538", "#6e4a28")
        + wideMonitor(185, "blocks") + wideMonitor(455, "profile") + wideMonitor(62, "profile") + wideMonitor(580, "blocks")
        + speaker(143) + speaker(214) + speaker(414) + speaker(484)
        // Naklejki
        + box(163, DESK - 13, 3, 2, "#ff6bb0") + box(436, DESK - 13, 4, 2, "#ffd23e") + box(442, DESK - 13, 3, 2, "#5fae3a")
        + box(312, DESK - 16, 16, 14, "#8f959c") + box(290, DESK - 2, 60, 4, "#b9bec4") + box(290, DESK - 2, 60, 1, "#eef0f2")
        + keyboard(286, DESK + 2, "#2b2d31", "#8d9299", "#8d9299") + box(341, DESK + 1, 16, 10, "#3e7ee0") + mouse(346, DESK + 2, "#2b2d31", "#b9bec4")
        + box(262, DESK - 5, 10, 12, "#f4efe2") + box(272, DESK - 2, 3, 6, "#f4efe2") + box(264, DESK - 1, 6, 4, "#c4573c")
        // Subwoofer z zestawu 2.1
        + box(246, DESK + 15, 28, 24, "#3b2b20") + box(252, DESK + 19, 16, 16, "#17110c") + box(257, DESK + 24, 6, 6, "#6b5a4a") + tower(376) + tower(150)
        + legs("#7f5329", 120, 232, 414, 516) + cat(481, DESK - 32);
    }
  },
  4: {
    wall: [48, 32, box(0, 0, 48, 32, "#a5a07c") + boxes("#99946f", [5, 6, 9, 1], [8, 7, 4, 2], [30, 20, 12, 1], [34, 21, 5, 1]) + boxes("#b0ab87", [20, 12, 6, 1], [40, 4, 4, 1])],
    top() {
      const tube = (x, cls) => box(x + 8, 4, 2, 6, "#5b5c4c") + box(x + 62, 4, 2, 6, "#5b5c4c") + box(x, 10, 72, 4, "#d9d8c4") + box(x + 3, 14, 66, 3, "#fbffd8", cls)
        + box(x - 8, 17, 88, 14, "#f3ffb8", `blask ${cls}`) + box(x + 4, 17, 64, 30, "#f3ffb8", `blask ${cls}`);
      return box(-1000, 0, 2640, 4, "#6c6b55")
        // Rury pod sufitem
        + box(-1000, 5, 2640, 5, "#7d7660") + box(-1000, 5, 2640, 1, "#a09a80") + repeat(12, (i) => box(-300 + i * 110, 4, 4, 7, "#5e5947"))
        + tube(150, "swietlowka") + tube(424, "") + tube(-60, "") + tube(630, "")
        // Okienko piwniczne z kratą i nogami przechodnia
        + `<g transform="translate(76 6)">`
        + box(86, 26, 50, 24, "#6c6b55") + box(89, 29, 44, 18, "#8fa3a0") + box(89, 42, 44, 5, "#6d6f66") + boxes("#2e3a57", [106, 29, 4, 11], [113, 29, 4, 11]) + boxes("#1f1c18", [105, 40, 7, 3], [113, 40, 7, 3]) + repeat(6, (i) => box(93 + i * 7, 29, 1, 18, "#3e3d32")) + "</g>"
        // Kartki na ścianie
        + `<g transform="translate(-70)">${box(504, 34, 44, 30, "#f1eed8") + sign(509, 46, "KSERO", "#4a4636") + sign(509, 59, "WYDRUK", "#8a2f26") + box(524, 33, 4, 2, "#c9b45a")}</g>` + `<g transform="translate(-74)">`
        + box(560, 40, 24, 30, "#3e4a34") + box(566, 45, 12, 9, "#1d241a") + box(563, 54, 18, 16, "#1d241a") + box(568, 48, 8, 2, "#d8c25a") + "</g>";
    },
    low() {
      const c = { body: "#cfc7ab", light: "#ebe5cd", shade: "#a79f83", dark: "#857d64" };
      const tower = (x) => box(x, DESK + 13, 22, 26, c.body) + box(x, DESK + 13, 22, 1, c.light) + box(x + 3, DESK + 17, 16, 3, c.shade) + box(x + 3, DESK + 22, 16, 2, c.shade) + box(x + 4, DESK + 30, 3, 3, "#64d05a", "miga-wolno") + box(x + 12, DESK + 29, 5, 5, c.dark);
      const cable = (color, ...points) => `<polyline points="${points.join(" ")}" fill="none" stroke="${color}" stroke-width="1"/>`;
      return box(-1000, 14, 2640, DESK - 14, "#66724d") + box(-1000, 14, 2640, 2, "#3f4a30") + boxes("#5a6643", [40, 30, 14, 2], [230, 26, 9, 2], [530, 40, 20, 2], [120, 60, 12, 2])
        + desk("#8b8468", "#b3ab8c", "#5d573f", "#3c412f", "#2d3124")
        + crtMonitor(185, "rpg", c) + crtMonitor(455, "chat", c) + crtMonitor(64, "chat", c) + crtMonitor(578, "rpg", c)
        + cat(446, DESK - 59)
        + box(308, DESK - 10, 24, 6, c.shade) + box(296, DESK - 4, 48, 5, c.body) + box(296, DESK - 4, 48, 1, c.light)
        + keyboard(286, DESK + 2, c.shade, "#ece7d2", "#d8d1b8") + mouse(346, DESK + 2, "#ece7d2", c.body)
        + box(258, DESK - 8, 7, 15, "#d9762b") + box(260, DESK - 12, 3, 4, "#d9762b") + box(260, DESK - 13, 3, 2, "#c9ced6") + box(258, DESK - 3, 7, 5, "#f1eed8")
        + tower(150) + tower(248) + tower(372) + tower(478)
        // Plątanina kabli
        + cable("#1d1f18", "214,97", "218,97", "218,112", "240,112", "240,104", "226,104", "226,118", "262,118")
        + cable("#c8c2a8", "270,97", "276,97", "276,110", "300,110", "300,102", "288,102", "288,116", "330,116", "330,106", "350,106", "350,114", "378,114")
        + cable("#1d1f18", "282,97", "282,107", "312,107", "312,118", "342,118", "342,100", "360,100", "360,110", "372,110")
        + cable("#3a5fa8", "300,97", "300,99", "320,99", "320,112", "356,112", "356,118", "410,118", "410,104", "430,104", "430,97")
        + cable("#1d1f18", "440,97", "440,115", "466,115", "466,106", "452,106", "452,118", "480,118")
        + legs("#5d573f", 120, 232, 414, 516);
    }
  },
  5: {
    wall: [32, 24, box(0, 0, 32, 24, "#2c3233") + boxes("#22282a", [0, 11, 32, 1], [0, 23, 32, 1], [12, 0, 1, 11], [27, 12, 1, 11]) + boxes("#353c3d", [3, 3, 4, 1], [18, 15, 3, 1])],
    top() {
      const crack = (x, y) => boxes("#171b1c", [x, y, 1, 7], [x + 1, y + 6, 3, 1], [x + 3, y + 7, 1, 8], [x - 3, y + 9, 6, 1], [x + 4, y + 14, 5, 1]);
      return box(-1000, 0, 2640, 5, "#171b1c") + repeat(9, (i) => box(-200 + i * 120, 5, 10, 4, "#171b1c"))
        // Goła żarówka
        + `<g transform="translate(24)">` + box(188, 5, 1, 17, "#101314") + box(186, 22, 5, 3, "#77796d") + box(185, 25, 7, 7, "#f5ecc0", "swietlowka") + box(166, 24, 45, 34, "#f5ecc0", "blask swietlowka") + box(176, 20, 25, 48, "#f5ecc0", "blask swietlowka") + "</g>"
        + crack(140, 18) + crack(530, 30) + crack(38, 40)
        // Kabel telefoniczny do gniazdka
        + `<g transform="translate(-24)">` + boxes("#8f8c7a", [470, 5, 1, 45], [470, 50, 30, 1], [500, 50, 1, 34]) + box(494, 58, 13, 13, "#cfcab4") + box(498, 62, 5, 5, "#4a4b43") + "</g>"
        + `<g transform="translate(64)">` + box(80, 30, 48, 34, "#1b2021") + box(82, 32, 44, 30, "#b9b7a4") + sign(88, 45, "CISZA!", "#2c3233") + sign(88, 58, "MODEM", "#2c3233") + "</g>";
    },
    low() {
      const c = { body: "#c9bf92", light: "#e3dab0", shade: "#9c9269", dark: "#766d4a" };
      const crate = (x) => box(x, DESK + 16, 30, 23, "#4c4a3d") + box(x, DESK + 16, 30, 2, "#66634f") + repeat(6, (i) => box(x + 3 + i * 4, DESK + 11, 3, 6, ["#1f2626", "#8f8c7a", "#0a7c7c"][i % 3]) + box(x + 4 + i * 4, DESK + 11, 1, 2, "#d8d6c4"));
      const pc = (x) => box(x - 29, DESK - 9, 58, 9, c.body) + box(x - 29, DESK - 9, 58, 1, c.light) + box(x + 4, DESK - 6, 18, 2, c.dark) + box(x - 24, DESK - 5, 3, 2, "#64d05a");
      return desk("#4a4a42", "#6d6d60", "#262a29", "#191d1e", "#111415")
        // Monitory stoją na obudowach typu desktop
        + [[185, "desktop"], [455, "terminal"], [66, "terminal"], [574, "desktop"]].map(([x, s]) => pc(x) + `<g transform="translate(0 -9)">${crtMonitor(x, s, c)}</g>`).join("")
        // Modem i telefon
        + box(224, DESK - 6, 26, 6, "#d8d6c4") + box(224, DESK - 6, 26, 1, "#f0eee0") + boxes("#c33b2c", [227, DESK - 3, 2, 1], [231, DESK - 3, 2, 1]) + box(235, DESK - 3, 2, 1, "#ff6b50", "miga") + box(239, DESK - 3, 2, 1, "#ff6b50", "miga-wolno")
        + box(398, DESK - 7, 20, 7, "#7a2f28") + box(396, DESK - 11, 24, 4, "#8f3a31") + boxes("#5e231e", [396, DESK - 7, 5, 2], [415, DESK - 7, 5, 2]) + box(404, DESK - 6, 8, 5, "#d8d6c4")
        + box(306, DESK - 10, 28, 6, c.shade) + box(294, DESK - 4, 52, 5, c.body) + box(294, DESK - 4, 52, 1, c.light)
        + keyboard(286, DESK + 2, c.shade, "#e3dab0", "#8f8c7a") + mouse(346, DESK + 2, "#e3dab0", c.body)
        + box(262, DESK + 1, 10, 9, "#1f2626") + box(264, DESK + 1, 6, 3, "#8f8c7a") + box(264, DESK + 6, 6, 4, "#d8d6c4")
        + crate(246) + crate(366) + crate(146) + legs("#262a29", 120, 232, 414, 516) + cat(177, DESK - 68);
    }
  }
};

/* ============================================================
   Składanie sceny i winda
   ============================================================ */

const kafejka = (() => {
  const RIDE_MS = 1100;
  const stage = document.getElementById("scena");
  const shaft = document.getElementById("szyb");
  const monitor = document.getElementById("monitor");
  const lift = document.getElementById("winda");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let floor = 0;
  let year = ERAS[0].from;
  let stopRide = () => {};

  const svg = (height, content, name) =>
    `<svg class="${name}" aria-hidden="true" focusable="false" viewBox="0 0 ${W} ${height}" shape-rendering="crispEdges">${content}</svg>`;
  shaft.innerHTML = ERAS.map(({ era }, i) => {
    const { wall: [w, h, tile], top, low } = rooms[era];
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" shape-rendering="crispEdges">${tile}</svg>`;
    return `<div class="pietro pietro-${era}" style="--nr:${i};--kafel:calc(${w} * var(--px)) calc(${h} * var(--px));background-image:url('data:image/svg+xml,${encodeURIComponent(source)}')">`
      + svg(TOP_H, top(), "sciana") + svg(LOW_H, low(), "biurko") + "</div>";
  }).join("");

  function show() {
    const { era, floor: name, name: title, color } = ERAS[floor];
    stage.style.setProperty("--pietro", floor);
    monitor.dataset.era = lift.dataset.era = era;
    document.getElementById("winda-pietro").textContent = name;
    document.getElementById("winda-era").textContent = title;
    document.querySelector('meta[name="theme-color"]').content = color;
  }
  const showYear = (value) => { document.getElementById("winda-rok").textContent = `~${Math.round(value)}`; };

  // Kopia ekranu, która odjeżdża razem ze starym piętrem.
  function leavingCopy() {
    const copy = monitor.cloneNode(true);
    copy.querySelectorAll("[hidden]").forEach((node) => node.remove());
    copy.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
    copy.removeAttribute("id");
    copy.classList.add("odjezdza");
    copy.setAttribute("aria-hidden", "true");
    copy.inert = true;
    return copy;
  }

  // Jedzie na piętro 0-4 i zwraca czas jazdy w ms. Wywołaj PRZED zmianą treści ekranu.
  function goTo(nextFloor, nextYear) {
    stopRide();
    const from = floor;
    const yearFrom = year;
    floor = nextFloor;
    year = nextYear;
    const moving = floor !== from && !calm.matches && typeof monitor.animate === "function";
    const copy = moving ? leavingCopy() : null;
    show();
    showYear(moving ? yearFrom : year);
    if (!moving) return 0;

    monitor.after(copy);
    lift.classList.add("jedzie");
    lift.classList.toggle("w-gore", floor < from);
    let animations = [];
    let frame = requestAnimationFrame((start) => {
      // Tu treść jest już nowa, więc znamy prawdziwą wysokość pięter.
      const step = shaft.firstElementChild.offsetHeight + parseFloat(getComputedStyle(stage).getPropertyValue("--px")) * 12;
      const distance = (floor - from) * step;
      const options = { duration: RIDE_MS, easing: "cubic-bezier(0.6, 0, 0.3, 1)", fill: "both" };
      const slide = (node, a, b) => node.animate([{ transform: `translateY(${a}px)` }, { transform: `translateY(${b}px)` }], options);
      animations = [slide(shaft, -from * step, -floor * step), slide(monitor, distance, 0), slide(copy, 0, -distance)];
      animations[0].onfinish = () => stopRide();
      const count = (now) => {
        const progress = Math.min(1, Math.max(0, now - start) / RIDE_MS);
        showYear(yearFrom + (year - yearFrom) * progress);
        if (progress < 1) frame = requestAnimationFrame(count);
      };
      frame = requestAnimationFrame(count);
    });
    stopRide = () => {
      stopRide = () => {};
      cancelAnimationFrame(frame);
      animations.forEach((animation) => animation.cancel());
      copy.remove();
      lift.classList.remove("jedzie", "w-gore");
      showYear(year);
    };
    return RIDE_MS;
  }

  // Runda 0…rounds-1 → piętro i rok. Przy 5 rundach każda runda to nowe piętro, przy 10 co druga.
  function goToRound(round, rounds) {
    const position = Math.min(round, rounds - 1) * ERAS.length / rounds;
    const next = Math.floor(position);
    const { from, to } = ERAS[next];
    return goTo(next, Math.round(from + (to - from) * (position - next + ERAS.length / rounds / 2)));
  }

  show();
  showYear(year);
  return { goToRound, goToStart: () => goTo(0, ERAS[0].from) };
})();
