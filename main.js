// ************************************************************
// project: 🌊 Deepsea
// repo: https://github.com/hoangitk/deepsea
// License: MIT
// ************************************************************

// The page is the same as the page of Deepsea.Extensions.Playground. It calls fetch, so this file answers these calls.

import { databaseNames } from "./databases.js";
import { startServer } from "./server.js";

const realFetch = window.fetch.bind(window);
const selected = new URLSearchParams(location.search).get("db") ?? "sqlite";
const server = startServer(selected);
// The page shows the error, because it calls fetch
server.catch(() => {});

window.fetch = async (address, init) =>
  typeof address === "string" && address.startsWith("api/") ? (await server)(address, init) : realFetch(address, init);

// The page does not wait for .NET. It shows "Deepsea reads the schema..." until the server answers.
await import("./playground.js");

// ---------- The button for the database ----------

// A page can start .NET only one time, so a different database needs a new page. The page keeps the query and the user.
function selectDatabase(key) {
  const address = new URL(location.href);
  address.searchParams.set("db", key);
  location.assign(address);
}

const group = document.createElement("fieldset");
group.className = "choices";
const legend = document.createElement("legend");
legend.textContent = "Database";
group.append(legend, ...databaseNames.map(({ key, name }) => {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "database";
  input.checked = key === selected;
  input.addEventListener("change", () => selectDatabase(key));
  label.title = key === "pglite" ? "PGlite: Postgres in the browser. The first time, the page downloads more data." : "SQLite in the browser";
  label.append(input, name);
  return label;
}));
document.getElementById("connection").after(group);
// The browser can show an old page again after "Back"
window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
