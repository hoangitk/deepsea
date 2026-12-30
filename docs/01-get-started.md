# Get started

This section tells you what Deepsea is and how to install it.
At the end, you will send a query and read the result.

## Contents

- [What Deepsea is](#what-deepsea-is)
- [When to use Deepsea](#when-to-use-deepsea)
- [Install Deepsea](#install-deepsea)
- [Send your first query](#send-your-first-query)
- [Read the result](#read-the-result)
- [Use Deepsea without a web host](#use-deepsea-without-a-web-host)
- [Try the demo](#try-the-demo)
- [Use the playground](#use-the-playground)
- [Next steps](#next-steps)

## What Deepsea is

Deepsea is a query language for .NET applications.
A query is a plain JSON object. The client asks only for the fields that it needs.
The result has the same shape as the query.

Example: the client wants the title and the year of book 1.

**Query**

```json
{
  "book/byId": {
    "()": {
      "id": 1
    },
    "title": true,
    "year": true
  }
}
```

**Result**

```json
{
  "data": {
    "book/byId": {
      "title": "The Old Man and the Sea",
      "year": 1952
    }
  },
  "errors": []
}
```

On the server, you do not write a schema file. You do not write DTOs or resolver classes.
Deepsea reads your C# services and types with reflection.

## When to use Deepsea

Use Deepsea if:

- The client needs different fields on different screens.
- One screen needs data from many services in one request.
- You want the query to be JSON, so that you can store, compare, and cache it easily.
- You want a GraphQL style API without a new query language.

Deepsea is possibly not the best tool if:

- Your API has only a few fixed endpoints. Plain REST is simpler.
- Your clients already use GraphQL tools, for example Apollo or Relay.

| | REST | GraphQL | Deepsea |
| --- | --- | --- | --- |
| Query format | URL + body | GraphQL language | JSON |
| Client selects fields | No | Yes | Yes |
| Schema file | Optional (OpenAPI) | Yes (SDL) | No. Deepsea reads your C# code |
| Many calls in one request | No | Yes | Yes |

## Install Deepsea

Deepsea needs .NET 10 or later.

1. Open a terminal in your project folder.
2. Add the NuGet package:

   ```powershell
   dotnet add package Deepsea --prerelease
   ```

The package `Deepsea` is sufficient for all the queries in this guide. Four more packages are optional:

| Package | Add it if |
| --- | --- |
| `Deepsea.Applications.PiiGates` | You must protect personal data. See [Protect personal data with PiiGates](11-pii-gates.md). |
| `Deepsea.Applications.PhiGates` | You must protect the fields of a configuration file. See [Protect the fields of a file with PhiGates](12-phi-gates.md). |
| `Deepsea.Extensions.Dynamic` | You want to read a result as a C# `dynamic` object. See [Read a result as `dynamic`](08-reference.md#read-a-result-as-dynamic). |
| `Deepsea.Extensions.Playground` | You want a page to write and test queries. See [Use the playground](#use-the-playground). |

The packages have two groups:

- `Deepsea.Extensions.*` adds a function to Deepsea.
- `Deepsea.Applications.*` is a solution for one use case. Use it, or write your own [field gate](05-use-middleware.md#protect-values-with-a-field-gate).

Use the same version for all the packages.

## Send your first query

In this procedure, you make an ASP.NET Core API for books.
The client gets a book by its ID, or searches books by title.

### Step 1: Write the service

Write a normal C# service. Add the `[Root]` and `[Member]` attributes.

```csharp
using Deepsea;

public record Book(int Id, string Title, int Year);

[Root("book")]                 // The root path for this service
public class BookService
{
    private static readonly List<Book> Books =
    [
        new(1, "The Old Man and the Sea", 1952),
        new(2, "Dune", 1965),
    ];

    [Member("byId")]           // book/byId
    public Book? ById(int id) => Books.FirstOrDefault(b => b.Id == id);

    [Member("search")]         // book/search
    public IEnumerable<Book> Search(string? title = null) =>
        title is null
            ? Books
            : Books.Where(b => b.Title.Contains(title, StringComparison.OrdinalIgnoreCase));
}
```

- `[Root("book")]` sets the root path of the service.
- `[Member("byId")]` sets the name of the member. The full path is `book/byId`.
- Deepsea finds the `Book` type automatically. You do not register it.

> [!NOTE]
> A method can be synchronous or asynchronous.
> Deepsea accepts `T`, `Task<T>`, and `ValueTask<T>`.

### Step 2: Register Deepsea and add the endpoint

Change `Program.cs`:

```csharp
using Deepsea;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDeepsea(cfg =>
{
    // Deepsea registers each class with [Root] in these assemblies
    cfg.Assemblies = [typeof(BookService).Assembly];
    cfg.ServiceLifetime = ServiceLifetime.Scoped;
});

var app = builder.Build();

app.MapPost("/api/deepsea", static async (
    DeepseaRequest request,
    DeepseaRuntime runtime,
    CancellationToken cancellationToken) =>
{
    var result = await runtime.ExecuteAsync(request, cancellationToken);
    return Results.Ok(result);
});

app.Run();
```

`AddDeepsea` does these tasks:

- It finds each class with `[Root]` in `cfg.Assemblies`.
- It adds these classes to the schema and to the DI container.
- It adds `DeepseaSchema` and `DeepseaRuntime` to the DI container.

### Step 3: Send a query

1. Start the application:

   ```powershell
   dotnet run
   ```

2. Send a `POST` request to `/api/deepsea`.
   Put the query in the `query` field of the body.

   ```http
   POST http://localhost:5000/api/deepsea
   Content-Type: application/json

   {
     "query": {
       "book/search": {
         "()": { "title": "dune" },
         "id": true,
         "title": true
       }
     }
   }
   ```

3. Make sure that you get this result:

   ```json
   {
     "data": {
       "book/search": [
         {
           "id": 2,
           "title": "Dune"
         }
       ]
     },
     "errors": []
   }
   ```

> [!NOTE]
> Use the port that `dotnet run` shows in the terminal.

## Read the result

Each response has two fields: `data` and `errors`.

| Field | Contents |
| --- | --- |
| `data` | The values that you asked for. The shape is the same as the query. |
| `errors` | A list of errors. If the query has no errors, the list is empty. |

Each error has a `code`, a `message`, and a `path`.
The `path` shows the location of the error in the query.

### A query with an error

Deepsea does not stop the full query because of one bad field.
It skips the bad field and runs the other fields. This is a *partial result*.

In this example, the client asks for a field that does not exist (`rating`):

**Query**

```json
{
  "book/byId": {
    "()": {
      "id": 1
    },
    "title": true,
    "rating": true
  },
  "book/search": {
    "title": true
  }
}
```

**Result**

```json
{
  "data": {
    "book/byId": {
      "title": "The Old Man and the Sea"
    },
    "book/search": [
      {
        "title": "The Old Man and the Sea"
      },
      {
        "title": "Dune"
      }
    ]
  },
  "errors": [
    {
      "code": "FIELD_NOT_FOUND",
      "message": "Field 'rating' not found on type 'Book'",
      "path": ["book/byId", "rating"]
    }
  ]
}
```

Deepsea finds this error before it calls your service.
The other fields return their values.

### Common errors

| Code | Cause | Example |
| --- | --- | --- |
| `MEMBER_NOT_FOUND` | The root path does not exist. | `"book/nope": true` |
| `FIELD_NOT_FOUND` | The field does not exist on the type. | `"rating": true` on `Book` |
| `MISSING_ARGUMENT` | A required argument is not in `()`. | `"book/byId": { "title": true }` |
| `UNKNOWN_ARGUMENT` | An argument in `()` does not exist on the method. | `"()": { "id": 1, "lang": "en" }` |

For all the error codes, see [Error codes](08-reference.md#error-codes).

> [!NOTE]
> If a method returns `null`, the value in `data` is `null`.
> This is not an error. For example, `book/byId` with `"id": 9` returns `null` and no errors.

## Use Deepsea without a web host

You can use Deepsea in a console application, a background job, or a test.
Get the `DeepseaRuntime` from the DI container and call `ExecuteAsync`.

ASP.NET Core has the DI container. In a different project, add its package:

```powershell
dotnet add package Microsoft.Extensions.DependencyInjection
```

```csharp
using System.Text.Json;
using System.Text.Json.Nodes;
using Deepsea;
using Microsoft.Extensions.DependencyInjection;

var services = new ServiceCollection();
services.AddDeepsea(cfg => cfg.Assemblies = [typeof(BookService).Assembly]);

using var provider = services.BuildServiceProvider();
using var scope = provider.CreateScope();
var runtime = scope.ServiceProvider.GetRequiredService<DeepseaRuntime>();

var request = new DeepseaRequest(
    Query: JsonNode.Parse("""
    {
      "book/byId": {
        "()": { "id": "$id" },
        "title": true,
        "year": true
      }
    }
    """)!,
    Variables: new DeepseaVariables { ["id"] = 1 });

var result = await runtime.ExecuteAsync(request);

Console.WriteLine(JsonSerializer.Serialize(result, DeepseaConfiguration.DefaultJsonOptions));
// {"data":{"book/byId":{"title":"The Old Man and the Sea","year":1952}},"errors":[]}
```

This example also shows a *variable*.
The query uses `"$id"`, and `Variables` gives the value.
For more information, see [Write queries](02-write-queries.md).

> [!CAUTION]
> Get `DeepseaRuntime` from a DI scope.
> If you create `DeepseaRuntime` with `new` and no service provider, Deepsea cannot create services that have constructor parameters.

## Try the demo

The [demo](https://hoangitk.github.io/deepsea/) is a [playground](#use-the-playground) with an online shop, movies, and patients.
It runs in your browser, so you do not install anything. Use it to try queries before you write your own service.

1. Open the [demo](https://hoangitk.github.io/deepsea/).
2. Select a sample, or write your own query. The samples read the shop from a database in your browser.
   Select **SQLite** or **Postgres** at the top of the page. The tab **Calls** shows the SQL of each field.
3. To run the query, press `Ctrl + Enter`.

This query gets a movie, its authors, and its actors in one request:

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": true,
    "authors": {
      "name": "@upper"
    },
    "actors": {
      "name=>": true
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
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

This query uses three features. Each feature has a section in [Write queries](02-write-queries.md):

- `"authors": { ... }` selects fields of a nested object.
- `"name": "@upper"` uses a directive. The directive changes the value to upper case.
- `"name=>": true` returns the name in place of each actor. The result is a list of names, not a list of objects.

## Use the playground

The playground is a page to write and test queries. It is in the package `Deepsea.Extensions.Playground`.

1. Install the package:

   ```powershell
   dotnet add package Deepsea.Extensions.Playground --prerelease
   ```

2. Add the page to your application:

   ```csharp
   using Deepsea.Extensions.Playground;

   if (app.Environment.IsDevelopment())
       app.MapDeepseaPlayground(configure: options => options.Endpoint = "/api/deepsea");
   ```

   `Endpoint` is the address of your endpoint. The page sends the queries to it, so the result is the same as for a client.
   Without `Endpoint`, the page runs the queries at its own address. Then a rule that you add only to your endpoint does not apply to them.

3. To see the calls of the resolvers and their time, add this line before `builder.Build()`:

   ```csharp
   if (builder.Environment.IsDevelopment())
       builder.Services.AddDeepseaPlayground();
   ```

4. Start the application, and open `/playground`.

| Part | Function |
| --- | --- |
| Samples | Queries of your application, if it has them. See [Show samples and users](#show-samples-and-users). |
| Schema | Finds root paths, types, and fields. Select a root path to see its arguments, and to add it to the query. |
| Query | Suggests names and values. Press `Ctrl + Space` to see them. The planner examines the query while you type, but no resolver runs. |
| Variables | The variables of the query |
| Headers | The HTTP headers, for example `{ "Authorization": "Bearer ..." }`. The page does not save them. |
| Plan | What the executor runs. See [See the plan of your query](09-planner.md#see-the-plan-of-your-query). |
| Result | The response. Press `Ctrl + Enter` to run the query. Select an error to see its place in the query. |
| Calls | The calls of the resolvers, and their time. See [Find slow fields](#find-slow-fields). |

The middleware and the field gates also run for the queries of the page.

### Find slow fields

Run a query, and open the tab **Calls**. It has one row for each field that calls a resolver:

| Column | Contents |
| --- | --- |
| Calls | The number of the calls. A batch field also shows the number of its items. |
| Time | The time in which one or more calls ran. Parallel calls count one time. |
| Slowest call | The time of the slowest call |
| Timeline | When the calls started and stopped |

An orange number means more than one call for the items of a list. If the field is slow, write a [batch field](03-define-the-schema.md#load-data-in-batches).

- The time is only the time in the resolver, without the middleware, the field gates, and the directives. A value from the cache of a middleware is not a call.
- If a resolver returns a lazy value, for example an `IQueryable`, the database query runs after the call, so its time is not here. Return a list to see it.
- A property has no row, because Deepsea reads it without a call.
- Two aliases of one field are one row.
- The page measures only its own queries, and only if `Endpoint` is on the same server as the page. The response of your endpoint does not change.

### Show samples and users

The page can have a list of queries that show the functions of your API. It can also send a query as different users.
So you can see what a client with and without a permission gets.

1. Write a file, for example `playground.json`:

   ```json
   {
     "profiles": [
       {
         "name": "No permission"
       },
       {
         "name": "Administrator",
         "headers": {
           "Authorization": "Bearer <token of a test user>"
         }
       }
     ],
     "samples": [
       {
         "group": "Movies",
         "title": "One movie",
         "description": "Change the number in the tab Variables.",
         "query": {
           "movie/byId": {
             "()": {
               "id": "$id"
             },
             "title": true
           }
         },
         "variables": {
           "id": 1
         }
       }
     ]
   }
   ```

2. Read the file, and give its contents to the page:

   ```csharp
   using System.Text.Json;
   using Deepsea.Extensions.Playground;

   var page = JsonSerializer.Deserialize<PlaygroundPage>(File.ReadAllText("playground.json"), JsonSerializerOptions.Web)!;
   app.MapDeepseaPlayground(configure: options =>
   {
       options.Endpoint = "/api/deepsea";
       options.Samples = page.Samples;
       options.Profiles = page.Profiles;
   });

   internal sealed record PlaygroundPage(PlaygroundSample[] Samples, PlaygroundProfile[] Profiles);
   ```

You can also write the samples in C#: `new PlaygroundSample { Title = "...", Query = JsonElement.Parse("""{ ... }""") }`.

- The page runs a sample when you select it. If a sample changes data, set `"changesData": true`. Then the page only shows the query, and you select **Run**.
- If you select a different user, the page runs the sample again, and marks the lines that changed.
  It does not run a query that you wrote or changed. Then select **Run**.
- A profile is only a name and its HTTP headers. Your application must know the user from these headers, the same as for each other client.
- If the tab **Headers** has a header with the same name, the page sends that one.
- The page sends the headers of a profile only to your application, and not to a different server.

> [!WARNING]
> Each person who can open the page can read the headers of the profiles. Use only the tokens of test users.

The [demo](https://hoangitk.github.io/deepsea/) has samples for the functions of Deepsea.
The sample **One query, and each user sees different values** shows how [`PiiFieldGate`](11-pii-gates.md) protects the data of a person.

### Connect to a different server

Select the button next to the title to use a different endpoint. The page can get its schema from three places:

| Schema | When to use it |
| --- | --- |
| From the endpoint | The server calls `schema.RegisterIntrospection()`. See [Read the schema with a query](03-define-the-schema.md#read-the-schema-with-a-query). |
| From a different address | The server has an endpoint for `Introspect()`. The page reads it with `GET`. |
| From a file | You have a file, for example `deepsea-schema.json`. Without an endpoint, you can write queries, but you cannot run them. |

The button **Save the schema as a file** makes this file.

The browser stops the requests to other servers. Add the servers that you use:

```csharp
app.MapDeepseaPlayground(configure: options =>
{
    options.Endpoint = "/api/deepsea";
    options.AllowedServers = ["https://test.example.com"];
});
```

- The other server must permit the requests of the page (CORS), also with the headers `Content-Type` and `Authorization`.
- The page sends the headers in the tab **Headers** also to the other server.
- The page shows the plan and the calls only for its own server. For a different server, it shows the errors when you run the query.
- The page keeps the address after a reload. It does not keep the headers and the file.

### Use the page on a test server

> [!WARNING]
> The page shows the full schema and runs each query, also a query that changes data.
> So `MapDeepseaPlayground` throws an exception if the environment is not `Development`.

Set `AllowInAllEnvironments` to `true`, and protect the page:

```csharp
app.MapDeepseaPlayground(configure: options => options.AllowInAllEnvironments = true).RequireAuthorization();
```

## Next steps

- [Write queries](02-write-queries.md). Learn arguments, aliases, variables, and root groups.
- [Define the schema](03-define-the-schema.md). Learn `[Member]`, `[FromDI]`, and batch fields.
- [Query cheatsheet](08-reference.md#query-cheatsheet). See all the syntax on one page.
