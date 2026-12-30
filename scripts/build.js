"use strict";

const { copyFileSync, cpSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const output = join(root, "dist");
mkdirSync(output, { recursive: true });
for (const file of ["index.html", "style.css", "kafejka.js", "app.js", "data.js", "daily.js"]) {
  copyFileSync(join(root, file), join(output, file));
}
cpSync(join(root, "fonts"), join(output, "fonts"), { recursive: true });
