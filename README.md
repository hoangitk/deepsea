# 🌊 Deepsea - A lightweight, GraphQL-feel, JSON-native query language.

[![NuGet](https://img.shields.io/nuget/v/Deepsea)](https://www.nuget.org/packages/Deepsea)
[![GitHub](https://img.shields.io/badge/github-hoangitk%2Fdeepsea-181717?logo=github)](https://github.com/hoangitk/deepsea)
[![License](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![.NET 10+](https://img.shields.io/badge/.NET-10.0%2B-512BD4)](https://dotnet.microsoft.com/)

> 🚧 **Note**: Deepsea is in **preview** - APIs may change. The source code is not public yet.

> ▶️ **Try it now**: the [online playground](https://hoangitk.github.io/deepsea/) runs in your browser. You do not install anything.

> 🌐 Language: **English** | [Tiếng Việt](https://github.com/hoangitk/deepsea/blob/main/README.vi-VN.md)

**Deepsea** is a lightweight, GraphQL-feel, JSON-native query language.

_Ever wanted the GraphQL-feel without learning a new DSL? Deepsea is that answer - a query language built on the JSON you already know. Clients build queries with native objects: no template strings, easy to diff, lint, and cache._

## Design Goals

Deepsea is designed around simplicity and easy integration:

- **JSON-first**: every query is a valid JSON object.
- **No extra DSL surface for clients**: queries can be built directly with native objects.
- **Clear data shape**: results follow the requested projection.
- **Pipeline-based extensibility**: middleware, directives, and batching work together.
- **Early error reporting**: the planner finds the query errors before a resolver runs.

## Zero-Ceremony Schema

Deepsea works directly with your existing code - no DTOs, no schema files, no boilerplate resolvers.

```csharp
// Your existing domain model - no changes needed
public record Movie(int Id, string Title, int Year);
public record Actor(int Id, string Name);

// Your existing service - no attributes needed
public class MovieService
{
    public async Task<Movie> ById(int id) => ...;
    public async Task<IEnumerable<Movie>> Search(Filter filter) => ...;
}

// One line to expose everything
var schema = new DeepseaSchema();

// Default convention: class name -> prefix
schema.Register<MovieService>();        // -> movieService/byId, movieService/search

// Custom prefix for cleaner paths
schema.Register<MovieService>("movie"); // -> movie/byId, movie/search

// Batch -> Movie.actors
schema.Register<Movie>(
    "actors",
    async (IEnumerable<Movie> movies, Db db) =>
    {
        // One call for all the movies
        ILookup<int, Actor> actors = await db.FindActorsAsync(movies.Select(m => m.Id));
        return movies.ToDictionary(m => m, m => actors[m.Id].ToArray());
    },
    DeepseaMemberType.Batch);

// Nested types (Movie, Actor) are auto-discovered - no registration needed
```

## Core Query Model

Deepsea keeps a small, memorable model:

- Use `()` to pass arguments.
- Use regular object keys for field projection.
- Use `"title => name"` to rename a field, and `"name=>"` to return one value in place of the object.
- Use `...` to select the fields of one type in a union: `"...Lab": { "specimenType": true }`.
  It can also put the fields of an object into its parent.
- Use `/` to group fields in an object: `"info/": { "year": true }`.
- Use path keys like `movie/byId` for root member calls.
- Use `@`-prefixed keys for directives.
- Use `$`-prefixed keys for variables.

```json
{
  "movie/byId": {
    "()": {
      "id": "$id"
    },
    "title": true,
    "actors": {
      "name=>": true
    }
  }
}
```

## Key Features

Start with the [user guide](docs/README.md). See the [Core Feature Guide](docs/core-features.md) for the current runtime behavior, examples, test coverage, and known limitations.

- **Projection & alias**: `"title => ten": true`, `"gender": { "name=>": true }` (return one value).
- **Batch execution**: a batch field gets all the parents in one call, also in nested lists. This prevents N+1 queries.
- **Directives**: `@include`, `@recurse` (reads a tree), `@depends`, `@store`, `@upper`, `@lower`, `@mask`, `@format`, `@convert`, `@join`, `@count`, and your own directives. See [Use directives](docs/04-use-directives.md).
- **Order of fields**: the client uses `@depends` if a field must run after a different field, for example after a change of the data.
- **Results as arguments**: `"@store": "newMovie"` keeps the result of a field, and `"$store$.newMovie.id"` uses it in the arguments of a different field, in the same request. See [Use a result in a different field](docs/04-use-directives.md#use-a-result-in-a-different-field-with-store).
- **Middleware pipeline**: add custom authorization, caching, logging, and other cross-cutting behavior.
- **Field gates**: `IFieldGate` allows, replaces, or denies each value of each item on the server, before the client directives.
- **Personal data**: `[PiiField]` and `PiiFieldGate` show, mask, redact, or deny a value for each user and each item, with your own `IPiiPolicy`. Package: `Deepsea.Applications.PiiGates`. See [Protect personal data with PiiGates](docs/11-pii-gates.md).
- **Variables**: `"$name"` gets its value from `variables` in the request.
- **Union & fragments**: `__typename` gives the type, and `"...Lab": { ... }` selects the fields of one type. The keyword `union` of C# 15 also works. See [Query a union](docs/02-write-queries.md#query-a-union).
- **Partial results**: an error or a timeout in one field gives `null` and an error with a path. The other fields still return data.
- **Parallel execution**: sibling fields in object projections can run concurrently; configure `MaxConcurrentTasks` to cap concurrency.

## Architecture

Deepsea separates responsibilities into three layers:

| Layer        | Role                                                |
| ------------ | --------------------------------------------------- |
| **Schema**   | Register types, members, directives                 |
| **Planner**  | Parse, validate, and build the execution plan tree  |
| **Executor** | Traverse plan nodes, invoke resolvers, shape output |

This architecture makes testing easier, execution safer, and leaves room for optimization.

## Quick Start

```bash
dotnet add package Deepsea --prerelease
dotnet add package Microsoft.Extensions.DependencyInjection   # ASP.NET Core has this package
```

Optional packages:

- `Deepsea.Applications.PiiGates`: Protects the fields with `[PiiField]` on the server.
- `Deepsea.Applications.PhiGates`: Protects the fields of a configuration file on the server. See [Protect the fields of a file with PhiGates](docs/12-phi-gates.md).
- `Deepsea.Extensions.Dynamic`: Reads the result as a C# `dynamic` object.
- `Deepsea.Extensions.Playground`: Adds a page to write queries, and to see their plan and their result. See [Use the playground](docs/01-get-started.md#use-the-playground).

The packages `Deepsea.Applications.*` are solutions for one use case. Use them, or write your own [field gate](docs/05-use-middleware.md#protect-values-with-a-field-gate).

```csharp
using System.Text.Json;
using System.Text.Json.Nodes;
using Deepsea;
using Microsoft.Extensions.DependencyInjection;

// 1. Register your services and declare the schema
var services = new ServiceCollection();
services.AddSingleton<Db>();
services.AddScoped<MovieService>();
services.AddDeepsea(
    cfg => { },
    schema => schema.Register<MovieService>("movie"));

// 2. Get the runtime from DI
using var provider = services.BuildServiceProvider();
using var scope = provider.CreateScope();
var runtime = scope.ServiceProvider.GetRequiredService<DeepseaRuntime>();

// 3. Execute a query
var result = await runtime.ExecuteAsync(new DeepseaRequest(
    Query: JsonNode.Parse("""
    {
        "movie/byId": {
            "()": { "id": "$id" },
            "title": true
        }
    }
    """)!,
    Variables: new DeepseaVariables { ["id"] = 1 }));

Console.WriteLine(JsonSerializer.Serialize(result.Data));
```

## ASP.NET Core Integration

Deepsea integrates seamlessly with ASP.NET Core via minimal APIs:

```csharp
using Deepsea;

var builder = WebApplication.CreateBuilder(args);

// Register Deepsea services
builder.Services.AddSingleton<Db>();
builder.Services.AddScoped<MovieService>();
builder.Services.AddDeepsea(
    cfg => { },
    // Or put [Root("movie")] on the class and set cfg.Assemblies
    schema => schema.Register<MovieService>("movie"));

var app = builder.Build();

// Expose the query endpoint
app.MapPost("/api/deepsea", static async (
    DeepseaRequest request,
    DeepseaRuntime runtime,
    CancellationToken cancellationToken) =>
{
    var result = await runtime.ExecuteAsync(request, cancellationToken);
    return Results.Ok(result);
});

await app.RunAsync();
```

The next examples use the schema of the [online playground](https://hoangitk.github.io/deepsea/), which has more fields. To try them, copy the value of `query` into the page.
For your own application, use the port that `dotnet run` shows.

- Query the endpoint

```bash
curl -X POST http://localhost:5000/api/deepsea \
  -H "Content-Type: application/json" \
  -d '{
  "query": {
    "movie/byId": {
      "()": { "id": 1 },
      "id": true,
      "title": true,
      "authors": {
        "name": "@upper"
      },
      "actors": {
        "name=>": true
      }
    }
  }
}'
```

- Response

```json
{
  "data": {
    "movie/byId": {
      "id": 1,
      "title": "Phàm Nhân Tu Tiên",
      "authors": [
        {
          "name": "VONG NGỮ"
        }
      ],
      "actors": ["Hàn Lập", "Nam Cung Uyển"]
    }
  },
  "errors": []
}
```

## Full Example

Query:

```json
{
  "movie": {
    "search": {
      "()": {
        "filter": "$filter"
      },
      "id": true,
      "title": true,
      "authors": {
        "name": "@upper"
      },
      "actors": {
        "name=>": true
      }
    },
    "count": {
      "()": {
        "filter": "$filter"
      }
    }
  }
}
```

Variables:

```json
{
  "filter": {
    "title": "Phàm Nhân"
  }
}
```

The result matches the requested shape; directives apply through the pipeline, variables resolve from context, and nested fields stay batch-friendly.

Result:

```json
{
  "data": {
    "movie": {
      "search": [
        {
          "id": 1,
          "title": "Phàm Nhân Tu Tiên",
          "authors": [
            {
              "name": "VONG NGỮ"
            }
          ],
          "actors": ["Hàn Lập", "Nam Cung Uyển"]
        }
      ],
      "count": 1
    }
  },
  "errors": []
}
```

Note: `actors` is an array of scalars because `name=>` returns the `name` in place of each actor object.

## Roadmap

This is what is ready (✅), and what comes next. The order can change.

### Phase 1: Core Foundation ✅

- JSON-native query language
- Schema auto-discovery
- Batch execution (N+1 prevention)
- Middleware & directives
- Field gates and protection of personal data, with your own policy
- ASP.NET Core integration

### Phase 2: Developer Experience ✅

- **Deepsea Playground**: interactive query editor with auto-complete, in the package `Deepsea.Extensions.Playground`
- **Schema Explorer**: schema browser with type docs
- **Query Analyzer**: the execution plan, and the number and the time of the resolver calls
- **[Online playground](https://hoangitk.github.io/deepsea/)**: runs in the browser, without a server

### Phase 3: Clients and Data 🚧

There is a prototype of each of these:

- **C# client**: write a query as a C# expression, and get a typed result
- **TypeScript client**: the type of the result comes from the query
- **Schema from a database**: use the tables and the foreign keys of SQLite and Postgres, without a class or a resolver

### Phase 4: Toward 1.0 📋

- **Stable API**: decide which public API does not change after 1.0
- **Safe limits**: decide if `MaxDepth` has a default
- **Access log**: who read which sensitive field (HIPAA, SOC 2)
- **Tracing**: show the resolver calls in your monitoring tools
- **Production guide**: health checks, request logs, and rate limits with the functions of ASP.NET Core

### Exploring 🔮

- **Native AOT**: a fast start for functions and tools
- Subscriptions, schema federation, and a GraphQL gateway are only ideas. If you need one of them, open an [issue](https://github.com/hoangitk/deepsea/issues).

## Inspiration

Deepsea draws inspiration from:

- [deeprjs](https://github.com/deeprjs/deepr) for query syntax.
- [graphql-aspnet](https://graphql-aspnet.github.io/) for Batch Extension and simplified schema declaration.

## License

[MIT](./LICENSE) - free to use, modify, and distribute.

## Contributing

Did you find a problem, or do you have an idea? Open an [issue](https://github.com/hoangitk/deepsea/issues). The source code is not public yet, so a pull request can only change the documentation.
