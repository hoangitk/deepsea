// ************************************************************
// project: 🌊 Deepsea
// repo: https://github.com/hoangitk/deepsea
// License: MIT
// ************************************************************

// The addresses of MapDeepseaPlayground, answered by .NET in the browser.

import { findDatabase } from "./databases.js";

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
  Object.assign(options, JSON.parse(Host.Page()));

  return async (address, init) => {
    init?.signal?.throwIfAborted();
    const headers = new Headers(init?.headers);
    switch (address) {
      case "api/options": return json(JSON.stringify(options));
      case "api/schema": return json(Host.Schema());
      case "api/plan": return json(Host.Plan(init.body));
      case "api/query":
        return json(await untilAborted(init.signal,
          Host.Query(init.body, headers.get("X-Demo-Permissions"), headers.get("X-Demo-Customer"), headers.get("X-Deepsea-Playground"))));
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
