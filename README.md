# 🌊 Deepsea - A lightweight, GraphQL-feel, JSON-native query language.

[![NuGet](https://img.shields.io/nuget/v/Deepsea)](https://www.nuget.org/packages/Deepsea)
[![GitHub](https://img.shields.io/badge/github-hoangitk%2Fdeepsea-181717?logo=github)](https://github.com/hoangitk/deepsea)
[![License](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![.NET 10+](https://img.shields.io/badge/.NET-10.0%2B-512BD4)](https://dotnet.microsoft.com/)

> 🚧 **Note**: Deepsea is in **preview** - APIs may change. Will be open-sourced at https://github.com/hoangitk/deepsea once stable.

> 🌐 Language: **English** | [Tiếng Việt](https://github.com/hoangitk/deepsea/blob/main/README.vi-VN.md)

**Deepsea** is a lightweight, GraphQL-feel, JSON-native query language.

_Ever wanted the GraphQL-feel without learning a new DSL? Deepsea is that answer - a query language built on the JSON you already know. Clients build queries with native objects: no template strings, easy to diff, lint, and cache._

## Design Goals

Deepsea is designed around simplicity and easy integration:

- **JSON-first**: every query is a valid JSON object.
- **No extra DSL surface for clients**: queries can be built directly with native objects.
- **Clear data shape**: results follow the requested projection.
- **Pipeline-based extensibility**: middleware, directives, and batching work together.
- **Early error reporting**: schema and query errors are detected before runtime invocation.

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
schema.Register<MovieService>();        // -> movieService.byId, movieService.search

// Custom prefix for cleaner paths
schema.Register<MovieService>("movie"); // -> movie.byId, movie.search

// Batch -> movie.actors
schema.Register<Movie>(
    "actors",
    (IEnumerable<Movie> movies, Db db) => //Dictionary<Movie, Actor[]>,
    DeepseaMemberType.Batch);

// Nested types (Movie, Actor) are auto-discovered - no registration needed
```

## Core Query Model

Deepsea keeps a small, memorable model:

- Use `()` to pass arguments.
- Use regular object keys for field projection.
- Use `=>` to alias, unnest.
- Use path keys like `movie.byId` for root member calls.
- Use `@`-prefixed keys for directives.
- Use `$`-prefixed keys for variables.

```json
{
  "movie.byId": {
    "()": { "id": "$id" }
    "title": true,
    "actors": {
      "name=>": true
    },
  },
}
```

## Key Features

- **Projection & alias**: `"title => ten": true`, `"gender=>": { ... }` (unnest).
- **Batch execution**: resolvers can accept `IEnumerable<T>` to reduce N+1 queries.
- **Directive pipeline**: control, transform, and metadata directive groups.
- **Middleware pipeline**: apply auth, caching, logging, and cross-cutting concerns.
- **Variables**: `$var` tokens resolved from `ctx.Variables`.
- **Union & fragments**: supports `__typename` and fragment-style projections.
- **Partial results**: failed fields collect errors while successful fields still return.
- **Parallel execution**: same-level fields can run concurrently with `MaxParallelTasks`.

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
dotnet add package Deepsea
```

```csharp
// 1. Declare the schema
var schema = new DeepseaSchema();
schema.Register(typeof(MovieService));

// 2. Create the runtime
var runtime = new DeepseaRuntime(schema);

// 3. Execute a query
var result = await runtime.ExecuteAsync(new DeepseaRequest
{
    Query = JsonNode.Parse("""
    {
        "movie.byId": {
            "()": { "id": "$id" },
            "title": true
        }
    }
    """),
    Variables = new DeepseaVariables { ["id"] = 1 }
});

Console.WriteLine(result.Data);
```

## ASP.NET Core Integration

Deepsea integrates seamlessly with ASP.NET Core via minimal APIs:

```csharp
var builder = WebApplication.CreateBuilder(args);

// Register Deepsea services
builder.Services.AddDeepsea(cfg =>
{
    cfg.Assemblies = [typeof(MovieService).Assembly];
    cfg.ServiceLifetime = ServiceLifetime.Scoped;
});

var app = builder.Build();

// Expose the query endpoint
app.MapPost("/api/deepsea", static async (
    DeepseaRequest request,
    DeepseaRuntime runtime,
    CancellationToken cancellationToken) =>
{
    runtime
        .RegisterBuiltInDirectives()
        .UseGlobalMiddlewares()
        ;
    var result = await runtime.ExecuteAsync(request, cancellationToken);
    return Results.Ok(result);
});

await app.RunAsync();
```

- Query the endpoint

```bash
curl -X POST http://localhost:5000/api/deepsea \
  -H "Content-Type: application/json" \
  -d '{
  "query": {
    "movie.byId": {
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
    "movie.byId": {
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

```json
// query
{
  "movie": {
    "search": {
      "()": { "filter": "$filter" },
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
      "()": { "filter": "$filter" }
    }
  }
}
// variables
{ "filter": { "title": "Phàm Nhân" } }
```

The result matches the requested shape; directives apply through the pipeline, variables resolve from context, and nested fields stay batch-friendly.

For example, the result could be:

```json
{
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
}
```

Note: `actors` is an array of scalars because `name=>` unnested each actor's `name` out of its object.

## Roadmap

Deepsea is actively evolving into a complete query framework. Here's what's coming:

### Phase 1: Core Foundation ✅

- JSON-native query language
- Schema auto-discovery
- Batch execution (N+1 prevention)
- Middleware & directives
- ASP.NET Core integration

### Phase 2: Production Ready 🚧 (middleware-powered)

- **Query Caching**: response caching with TTL via middleware
- **Rate Limiting**: per-client query complexity limits
- **Audit Logging**: track all queries with user context
- **Performance Monitoring**: query tracing, slow-query alerts
- **Authorization hooks**: bring your own policy
- **Health Checks**: ASP.NET Core health check integration
- **Production Features**: DataMask directive

### Phase 3: DX 📋

- **Deepsea Playground**: interactive query editor with auto-complete
- **Schema Explorer**: visual schema browser with type docs
- **Query Analyzer**: visualize execution plan and cost

### Phase 4: Advanced Features 🔮

- **Subscriptions**: real-time streaming via WebSocket
- **Schema Federation**: merge deepsea endpoint into one graph
- **Code Generation**: generate TS/C# clients from schema
- **Source Generator**: AOT-friendly

### Community & Ecosystem

- How-to wiki
- Entity Framework Core integration: auto-discover `DbSet`s for search, count, pagination, and CRUD out of the box
- GraphQL gateway (bridge Deepsea services to GraphQL clients)

 

## Inspiration

Deepsea draws inspiration from:

- [deeprjs](https://github.com/deeprjs/deepr) for query syntax.
- [graphql-aspnet](https://graphql-aspnet.github.io/) for Batch Extension and simplified schema declaration.

## License

[MIT](./LICENSE) - free to use, modify, and distribute.

## Contributing

PRs welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for details.
