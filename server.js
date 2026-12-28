// ************************************************************
// project: 🌊 Deepsea
// repo: https://github.com/hoangitk/deepsea
// License: MIT
// ************************************************************

// The addresses of MapDeepseaPlayground, answered by .NET in the browser.

import { findDatabase } from "./databases.js";

const sqlSample = {
  group: "A database in the browser",
  title: "Count and search with SQL",
  description: "The variable gives the count and the list the same filter. The tab Calls shows the SQL of each field.",
  query: {
    "sql/movie/count => total": { "()": { filter: "$filter" } },
    "sql/movie/search => movies": {
      "()": { filter: "$filter", page: "$page", size: 3 },
      title: true,
      year: true,
      author: { "name=>": true },
      actors: { "name=>": true },
    },
  },
  variables: { filter: { title: "v", fromYear: 2020 }, page: 1 },
};

/** Loads .NET, the database, and the demo. It returns a function with the parameters of fetch. */
export async function startServer(databaseKey = "sqlite") {
  const database = findDatabase(databaseKey);
  const options = {
    name: `In this browser (${database.name})`,
    // The page can also connect to a real server, if the server permits it (CORS)
    allowedServers: ["*"],
    calls: true,
  };

  const [{ getAssemblyExports, getConfig, runMain, setModuleImports }, { execute, run }] = await Promise.all([
    import("./_framework/dotnet.js").then(({ dotnet }) => dotnet.create()),
    database.open(),
  ]);
  setModuleImports("database", {
    execute,
    run: async (sql, values) => JSON.stringify(await run(sql, JSON.parse(values))),
  });
  await runMain();
  const { Host } = await getAssemblyExports(getConfig().mainAssemblyName);
  await Host.Start(databaseKey);
  const { profiles, samples } = JSON.parse(Host.Page());
  Object.assign(options, { profiles, samples: [sqlSample, ...samples] });

  return async (address, init) => {
    init?.signal?.throwIfAborted();
    const headers = new Headers(init?.headers);
    switch (address) {
      case "api/options": return json(JSON.stringify(options));
      case "api/schema": return json(Host.Schema());
      case "api/plan": return json(Host.Plan(init.body));
      case "api/query":
        return json(await untilAborted(init.signal,
          Host.Query(init.body, headers.get("X-Demo-Permissions"), headers.get("X-Demo-Contact"), headers.get("X-Deepsea-Playground"))));
    }
    if (address.startsWith("api/calls/")) return json(Host.Calls(address.slice("api/calls/".length)));
    return new Response("", { status: 404, statusText: "Not Found" });
  };
}

const json = (text) => new Response(text, { headers: { "Content-Type": "application/json" } });

/** The button Cancel. The query continues in .NET, but the page does not wait for it. */
const untilAborted = (signal, result) => !signal ? result : Promise.race([
  result,
  new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })),
]);
