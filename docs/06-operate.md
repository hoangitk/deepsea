# Operate

This section tells you how to run Deepsea safely in production.
It covers errors, query limits, performance, and security.

## Contents

- [Configure the options](#configure-the-options)
- [Handle errors](#handle-errors)
- [Limit queries](#limit-queries)
- [Improve performance](#improve-performance)
- [Security checklist](#security-checklist)

## Configure the options

Set the execution options in `AddDeepsea`:

```csharp
builder.Services.AddDeepsea(cfg =>
{
    cfg.Assemblies = [typeof(MovieService).Assembly];
    cfg.ServiceLifetime = ServiceLifetime.Scoped;
    cfg.ExecutionOptions = new DeepseaExecutionOptions
    {
        MaxDepth = 8,
        MaxConcurrentTasks = 4,
        ErrorDetails = builder.Environment.IsDevelopment(),
    };
});
```

| Option | Default | Function |
| --- | --- | --- |
| `MaxDepth` | `null` (no limit) | The maximum depth of a query. A value less than 1 throws `ArgumentOutOfRangeException`. See [Limit queries](#limit-queries). |
| `MaxConcurrentTasks` | `null` (no limit) | The maximum number of sibling fields that run at the same time. `1` runs them one after the other. A value less than 1 throws `ArgumentOutOfRangeException`. |
| `ErrorDetails` | `false` | If `true`, an `INTERNAL_ERROR` and a `DESERIALIZATION_ERROR` show the exception message. See [Show the exception message](#show-the-exception-message). |

Other settings in `DeepseaConfiguration`:

| Setting | Default | Function |
| --- | --- | --- |
| `Assemblies` | empty | The assemblies to scan for `[Root]` classes |
| `ServiceLifetime` | `Scoped` | The DI lifetime of `DeepseaRuntime` and the `[Root]` services |
| `JsonOptions` | camel case, case-insensitive | The JSON options to read arguments |
| `Ignore<T>(params string[])` | None | Hides members of a class that you cannot change. See [Use a class that you cannot change](03-define-the-schema.md#use-a-class-that-you-cannot-change). |
| `ScalarTypeMap<TClr, TSchema>(...)` | [Built-in maps](08-reference.md#types-with-a-built-in-map) | Makes a C# type a scalar in the schema. See [Map a type](03-define-the-schema.md#map-a-type). |

## Handle errors

### Two types of errors

| Type | When | Examples | Result |
| --- | --- | --- | --- |
| Plan errors | Before Deepsea calls a resolver | `FIELD_NOT_FOUND`, `MISSING_ARGUMENT`, `CIRCULAR_DEPENDENCY` | The bad field is `null` or not in the result. The other fields run. |
| Run errors | When a resolver runs | Your `DeepseaException`, middleware errors, `INTERNAL_ERROR` | The field is `null`. The other fields run, but not the fields that have `@depends` on it. |

This is a *partial result*: `data` and `errors` can both have contents.
The client must always read `errors`.

### Return an error from a resolver

Throw a `DeepseaException` with a code and a message:

```csharp
[Member("byId")]
public Movie ById(int id) =>
    db.Movies.FirstOrDefault(m => m.Id == id)
    ?? throw new DeepseaException("NOT_FOUND", $"Movie {id} does not exist.");
```

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 9
    },
    "title": true
  },
  "movie/count": true
}
```

**Result**

```json
{
  "data": {
    "movie/byId": null,
    "movie/count": 2
  },
  "errors": [
    {
      "code": "NOT_FOUND",
      "message": "Movie 9 does not exist.",
      "path": ["movie/byId"]
    }
  ]
}
```

Deepsea adds the location of the field to the error, in `path`.

### Find the location of an error

`path` is the location in the query and in its result. It is not a path in the schema.
So it has the alias of a field, and a client can find out which one of two calls failed:

**Query**

```json
{
  "movie/byId => first": {
    "()": {
      "id": 1
    },
    "title": true
  },
  "movie/byId => second": {
    "()": {
      "id": "two"
    },
    "title": true
  }
}
```

**Result**

```json
{
  "data": {
    "first": {
      "title": "Phàm Nhân Tu Tiên"
    },
    "second": null
  },
  "errors": [
    {
      "code": "DESERIALIZATION_ERROR",
      "message": "Bad argument 'id': the value must be of type 'Int'",
      "path": ["second"]
    }
  ]
}
```

| In the query | In `path` |
| --- | --- |
| `"movie/byId": { ... }` | `"movie/byId"` |
| `"movie": { "byId": ... }` | `"movie", "byId"` |
| `"movie/byId => second": { ... }` | `"second"` |
| `"info/": { ... }` | `"info"` |
| The first item of a list | `0` |
| `"...gender": { ... }` or `"gender=>": { ... }` | `"gender"`. The result does not have this key, but the name tells the location in the query. |
| `"...Lab": { ... }` (a fragment) | `"...Lab"` |

An error that Deepsea finds before the query runs is for all the items of a list, so it has no positions.

### Unexpected exceptions

If a resolver throws a different exception (not `DeepseaException`), the field gets an `INTERNAL_ERROR`.
The other fields run.

**Query**

```json
{
  "movie/fail": true,
  "movie/count": true
}
```

**Result**

```json
{
  "data": {
    "movie/fail": null,
    "movie/count": 2
  },
  "errors": [
    {
      "code": "INTERNAL_ERROR",
      "message": "An unexpected error occurred.",
      "path": ["movie/fail"]
    }
  ]
}
```

Use `DeepseaException` for errors that the client must understand, for example `NOT_FOUND`.
Deepsea uses `INTERNAL_ERROR` for bugs and failures of the system.

### Show the exception message

By default, a message uses only the names of the schema. It does not show C# types or the text of an exception.
Set `ErrorDetails = true` to show the exception message:

| Code | `ErrorDetails = false` | `ErrorDetails = true` |
| --- | --- | --- |
| `INTERNAL_ERROR` | `An unexpected error occurred.` | The exception message |
| `DESERIALIZATION_ERROR` | `Bad argument 'id': the value must be of type 'Int'` | The same message, then `Details:` and the exception message |

The message of a `DeepseaException` is always for the client.
You can throw it in a resolver, and also in the constructor of an argument type.

> [!WARNING]
> Set `ErrorDetails = true` only in development. The exception message can show internal data.

### Errors that stop the full query

These errors stop the query before Deepsea calls a resolver. The result is `"data": null`.

| Code | Cause |
| --- | --- |
| `INVALID_QUERY` | The query is not a JSON object, for example `[1, 2]`, or it has the same key two times at the root. The root has `"()"` or a directive, or it has a [`"name=>"`](02-write-queries.md#return-one-value) next to other fields. Two fields at the root use the same key in the result. |
| `MAX_DEPTH_EXCEEDED` | The query is deeper than `MaxDepth`. |

For all the error codes, see [Error codes](08-reference.md#error-codes).

### HTTP status

The endpoint in [Get started](01-get-started.md#send-your-first-query) always returns HTTP 200.
The client finds errors in the `errors` array.
If you want a different status, change the endpoint:

```csharp
var result = await runtime.ExecuteAsync(request, cancellationToken);
return result.Data is null && result.Errors.Count > 0
    ? Results.BadRequest(result)
    : Results.Ok(result);
```

### Cancellation and timeouts

There are two different cases:

| Case | Result |
| --- | --- |
| The caller cancels the token that `ExecuteAsync` got, for example because the client closed the connection | Deepsea starts no more resolvers, and `ExecuteAsync` throws `OperationCanceledException`. |
| One resolver has a timeout, for example in `HttpClient` | That field is `null` with `INTERNAL_ERROR`. The other fields run. |

A resolver that runs already stops only if it uses the token. Give the token to your database and to `HttpClient`.

> [!CAUTION]
> Deepsea does not undo the changes of the resolvers that ran before the cancellation.

## Limit queries

A client can send a very large query. Use limits to protect the server.

### Maximum depth

`MaxDepth` limits the number of levels in a query. The root of the query is level 1.

**Query**

```json
{
  "movie/search": {
    "actors": {
      "gender": {
        "name": true
      }
    }
  }
}
```

This query has a depth of 5: root, `movie/search`, `actors`, `gender`, `name`.

**Result with `MaxDepth = 3`**

```json
{
  "data": null,
  "errors": [
    {
      "code": "MAX_DEPTH_EXCEEDED",
      "message": "Query depth 5 exceeds limit 3.",
      "path": null
    }
  ]
}
```

If the query also has other plan errors, for example `FIELD_NOT_FOUND`, `errors` has them too.

> [!NOTE]
> A group (`"movie": { ... }` or `"info/": { ... }`) adds one level.
> Set `MaxDepth` from the deepest query that your clients use, plus 1 or 2.

### Other limits

Deepsea does not have these limits yet. Add them in your application:

| Risk | Solution |
| --- | --- |
| A very large request body | Set `KestrelServerOptions.Limits.MaxRequestBodySize`. |
| A very large list | Limit `take` in the resolver. See [Search with paging](07-recipes.md#search-with-paging). |
| Lists in lists | Limit `take` at each level. 100 movies with 50 actors each are 5,000 objects, but the depth is small. |
| Queries that you do not know | If only your own applications use the API, accept only the queries that they use. |
| Too many requests | Use the ASP.NET Core rate limiter on the endpoint. |
| A long query | Use a request timeout. Deepsea gives the `CancellationToken` to each resolver. See [Cancellation and timeouts](#cancellation-and-timeouts). |

## Improve performance

To see which resolvers Deepsea does not call, read [Know what the planner does](09-planner.md).

### Use batch fields

An extension field on a list runs one time for each item.
Use a batch field to load the data for all the items in one call, also for a list in a list.
See [Load data in batches](03-define-the-schema.md#load-data-in-batches).
Some queries cause more than one call. See [When Deepsea makes more than one call](03-define-the-schema.md#when-deepsea-makes-more-than-one-call).

### Know how Deepsea runs fields in parallel

- Sibling fields without `@depends` run in parallel, also if they change data. See [Fields that change data](04-use-directives.md#fields-that-change-data).
- `MaxConcurrentTasks` limits the number of sibling fields that run at the same time.
- The items of a list run one after the other.

> [!CAUTION]
> Some services are not thread-safe, for example the Entity Framework Core `DbContext`.
> If two sibling fields use the same scoped `DbContext` at the same time, you get an exception.
> Use one of these solutions:
>
> - Use `IDbContextFactory<T>` and make a new `DbContext` in each resolver.
> - Set `MaxConcurrentTasks = 1`.

### Read only the necessary data

- Use `IResolverContext.GetFields()` to read only the selected columns.
  See [Read the selected fields](03-define-the-schema.md#read-the-selected-fields).
- Tell the clients to select fields by name. Do not use `"field": true` on large types.

### Keep middleware fast

By default, a middleware runs for each field, also for scalar properties.
Deepsea reads a property directly if no directive, middleware, or field gate needs to see it. This is much faster for long lists.
`@include`, `@recurse`, `@depends`, and each `IPlanDirective` do not count, because the planner applies them.
A middleware that runs for properties stops this for all the properties, also if it only calls `next(context)`.

- Set `Scope` to the fields that the middleware needs, for example `MiddlewareScope.Root` or `MiddlewareScope.Resolvers`.
- If the middleware must run for properties, check the field first, and return `next(context)` quickly for the other fields.
- A field gate is different: it stops this only for the fields for which `AppliesTo` returns `true`.

In a test with 1000 objects and 3 properties, one empty middleware changed the time from about 0.35 ms to 1.6 ms.

See [The pipeline](05-use-middleware.md#the-pipeline).

## Security checklist

Do these checks before you deploy:

1. Set `ErrorDetails = false`.
2. Set `MaxDepth`.
3. Limit the size of the request body.
4. Limit the size of lists in the resolvers (`take`).
5. Hide the properties that clients must not see. Use `[Member(ignore: true)]` or `Ignore`, or return a different type.
6. Mark each service parameter with `[FromDI]`, so that a client cannot send its value.
7. Protect the introspection endpoint and `__introspect`, or remove them.
8. Do the authorization on the server, in a middleware or in the resolvers.
   Do not trust the directives. The client controls them.
   To mask data, see [PiiGates](11-pii-gates.md) and [PhiGates](12-phi-gates.md).
9. Add authentication to the endpoint, for example with `RequireAuthorization()`.

```csharp
app.MapPost("/api/deepsea", handler).RequireAuthorization();
```
