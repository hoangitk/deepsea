// ************************************************************
// project: 🌊 Deepsea
// repo: https://github.com/hoangitk/deepsea
// License: MIT
// ************************************************************

// The page is the same as the page of Deepsea.Extensions.Playground. It calls fetch, so this file answers these calls.

import { startServer } from "./server.js";

const realFetch = window.fetch.bind(window);
const server = startServer(new URLSearchParams(location.search).get("db") ?? undefined);
// The page shows the error, because it calls fetch
server.catch(() => {});

window.fetch = async (address, init) =>
  typeof address === "string" && address.startsWith("api/") ? (await server)(address, init) : realFetch(address, init);

// The page does not wait for .NET. It shows "Deepsea reads the schema..." until the server answers.
await import("./playground.js");
