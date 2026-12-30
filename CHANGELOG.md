# Changelog

The five packages have the same version. All the versions are previews, so the API can change.

## 1.0.0-preview.5

This version supports the unions of C# 15. It has no breaking changes.

- **Unions of C# 15.** A field can return `union Pet(Cat, Dog)`, and a client selects it with fragments. `union Id(int, string)` is a scalar.
  A `closed` class is also a union. The package is still for .NET 10. See [Use the unions of C# 15](docs/03-define-the-schema.md#use-the-unions-of-c-15).
- **Introspection** has the new part `oneOf`, with the types of a union that is a scalar or an argument.
- In .NET 11, the error for a bad argument also tells the name of a field with special characters, for example `it's`.
- **Correction:** a query can now select the fields of a nullable struct, for example a field with the type `Place?`.
  In `preview.4`, this was always the error `FIELD_NOT_FOUND`.
- **The online playground** shows an online shop in a real database. Select SQLite or Postgres at the top of the page. The tab **Calls** shows the SQL.

## 1.0.0-preview.4

This version corrects a security error. It also finds many bad queries that `preview.3` accepted silently.
Many changes can break your code or your queries. Read [Change your code](#change-your-code) and [Change your queries](#change-your-queries).

### Security

> [!WARNING]
> In `preview.1`, `preview.2`, and `preview.3`, a client can call methods that you did not register.
> If clients that you do not trust can send queries to your application, install this version.

Deepsea finds the types that your services return. The old versions also made root paths from the public methods of these types.

```csharp
public class Movie
{
    public int Id { get; set; }
    public string Delete(string path) => ...;
}

schema.Register("shop.movie", (int id) => new Movie { Id = id });   // The old versions use a dot in a path
```

You registered only `shop.movie`, but a client could also call `Delete` with any path:

```json
{
  "movie.delete": {
    "()": {
      "path": "any-file"
    }
  }
}
```

- Now Deepsea adds only the properties of a type that it finds.
- `Dispose`, `DisposeAsync`, and the overrides of the methods of `object`, for example `ToString`, are not root paths of a service.
- An extension field, for example `Movie.actors`, is not a root path.

The old versions also wrote the hidden fields of an argument.
For example, a client could send `"isAdmin": true` to the method `Save(Account account)` of a service:

```csharp
public class Account
{
    public string? Name { get; set; }
    [Member(ignore: true)]
    public bool IsAdmin { get; set; }
}
```

Now this is an error, the same as for a field that does not exist.

If a client must call a method of a type that Deepsea finds, put `[Member]` on it, or register its class.
For `Dispose` and the methods of `object`, only `[Member]` has this effect.

### New functions

- **Field gates.** An `IFieldGate` allows, replaces, or denies each value on the server. See [docs/05-use-middleware.md](docs/05-use-middleware.md).
- **Protection of personal data.** The package `Deepsea.Applications.PiiGates` uses the attribute `[PiiField]`.
  The package `Deepsea.Applications.PhiGates` uses a configuration file. It selects a field with its type (`Patient.ssn`), its path (`patient/all/ssn`), or its name (`**/ssn`).
- **One rule for the patterns of a mask.** `*` hides one or more characters, and `?` hides one character, in `@mask`, in `[PiiField]`, and in the file of `PhiGates`.
  The class `MaskPattern` has the same function for your own mask. See [Write a pattern](docs/04-use-directives.md#write-a-pattern).
- **New directives:** `@mask`, `@format`, `@convert`, `@join`, and `@count`. See [docs/04-use-directives.md](docs/04-use-directives.md).
- **Trees.** `"children": { "@recurse": 5 }` selects the fields of the object again, for 5 levels. See [Read a tree with @recurse](docs/04-use-directives.md#read-a-tree-with-recurse).
- **Your own directives that select fields**, with `IPlanDirective`. See [Select fields with a directive](docs/04-use-directives.md#select-fields-with-a-directive).
- **Results as arguments.** `"@store": "newMovie"` keeps the result of a field, and `"$store$.newMovie.id"` uses it in the arguments of a different field.
  Deepsea runs the fields in the correct order, and compares the types before the query runs.
  See [Use a result in a different field with @store](docs/04-use-directives.md#use-a-result-in-a-different-field-with-store).
- **Groups with your own name.** `"info/": { "title": true }` puts the fields into an object in the result.
- **Spread.** `"...gender": { "id => genderId": true, "name => genderName": true }` puts the fields of an object into its parent object.
- **Inherited fields.** A type also has the fields of its base types.
- **Generic types**, for example `Page<Movie>`, and lists as arguments, for example `List<int>`.
- **Variables** also work in directives, and in the objects and the lists of an argument.
- **Middleware** can select the kinds of fields (`Scope`) and its position (`Stage`).
- **Nested batch fields** get one call for the items of all the parents.
- **Introspection** has only the types that a client can use. It has `enums` and `scalarTypes`, and the names are in a fixed order.
  It also shows the texts of `[Root]`, `[Description]`, and `[Obsolete]`.
  The part `inputs` has the fields of the arguments, and tells which of them are required.
  `DeepseaRuntime.Introspect()` also has the directives.
  `schema.RegisterIntrospection()` adds the root path `__introspect`, so that a client can read the schema with a query.
- **Playground.** The package `Deepsea.Extensions.Playground` has a page to write queries, and to see their plan and their result.
  With `builder.Services.AddDeepseaPlayground()`, it also shows the calls of the resolvers and their time. See [Use the playground](docs/01-get-started.md#use-the-playground).
  It can have your own samples, and send one query as different users. See [Show samples and users](docs/01-get-started.md#show-samples-and-users).
- **The plan of a query** as JSON, with `DeepseaRuntime.Explain`. See [See the plan of your query](docs/09-planner.md#see-the-plan-of-your-query).
- **Your own scalars.** `cfg.ScalarTypeMap<OrderId, long>(...)` makes a C# type a scalar in the schema. Then the type in C# can change, and the queries stay the same.
  See [Map a type](docs/03-define-the-schema.md#map-a-type).
- **More .NET types**, for example `Uri`, `Version`, `IPAddress`, `BigInteger`, `Int128`, and `Half`. Before, many of these types stopped the start of the application, or gave a bad result.
  See [Types with a built-in map](docs/08-reference.md#types-with-a-built-in-map).
- **JSON arguments.** A parameter can be a `JsonObject`, `JsonArray`, `JsonNode`, or `JsonElement`. See [JSON values](docs/08-reference.md#json-values).
- **Dictionaries as arguments**, for example `Dictionary<string, int>`. Before, Deepsea looked for such a parameter in DI.
- **Fields of an interface.** If a method returns an interface, a client can select its properties.
- **Extension fields before their type.** An extension field can be the first registration of a type. Before, the type then lost its properties.
- **Hidden members of a class that you cannot change**, with `Ignore<OldService>(nameof(OldService.DeleteAll))`.
  See [Use a class that you cannot change](docs/03-define-the-schema.md#use-a-class-that-you-cannot-change).
- **A faster start.** Deepsea compiles a member only when a query uses it the first time. With 500 services, `AddDeepsea` takes 0.4 seconds, and not 2.8 seconds.
- **Less memory for lists.** A list of 1000 objects with 3 properties needs about 430 KB. See [What changed after the first run](docs/10-compare-with-graphql-aspnet.md#what-changed-after-the-first-run).
- **Documentation:** a user guide in [docs](docs/README.md), and the XML docs in the packages.

### Change your code

| Before | Now |
| --- | --- |
| `schema.Register("movie.byId", ...)`, and a dot in `[Root]`, in `[Member]`, or in a prefix | `schema.Register("movie/byId", ...)`. A dot stops the start of the application, with the correct path in the message. |
| `"movie.byId"` in your code, for example in `context.Member.Path` | `"movie/byId"` |
| `runtime.UseGlobalMiddlewares()` | Remove the call. The runtime adds `cfg.GlobalMiddlewares` automatically. |
| `IMethodInvocationContext`, or `DeepseaContext` in a resolver | `IResolverContext` |
| `DeepseaContext` in a middleware | `IMiddlewareContext` |
| `DeepseaRequestDelegate` | `MiddlewareDelegate` |
| `ctx.Arguments["x"] = value` in a middleware | `next(ctx.WithArguments(newArguments))` |
| `IDeepseaDirective` with `DirectiveKind.Transform` | `ITransformDirective`, with `ValueTask<object?> TransformAsync(object? value, DirectiveContext dctx)`. It gets the value, and does not call `next()`. |
| `IDeepseaDirective` with a different kind | `IInstructDirective`, with `ValueTask<object?> HandleAsync(DirectiveContext, Func<ValueTask<object?>>)` |
| `ctx.GetStored<T>("key")` in a resolver | A normal parameter. The query gives the value: `"()": { "id": "$store$.key.id" }`. To share a C# object between resolvers, use `ctx.Items`. |
| `Path` in a context, to find out which field it is | `context.Member.Path`. `Path` now has the aliases of the client. |
| `DirectiveContext.Node` | `DirectiveContext.Member` and `DirectiveContext.Argument` |
| `DirectiveKind` | Remove it. The interface tells the kind. If a directive returns `null` without `next()` to remove a field, use `IPlanDirective`. |
| Your own directive with the name `depends` or `store` | A different name. The two names are a part of the query syntax. |
| `PatternMaskStrategy("****0000")` for a value with a different length, for example `Movie 100` -> `****e 100` | `*` hides one or more characters, and a value without the format of the pattern gives `****`. |
| `new PatternMaskStrategy("0000")`, or a pattern with a visible character between two `*` | An `ArgumentException`. See [Write a pattern](docs/04-use-directives.md#write-a-pattern). |
| `IMaskStrategy.Mask(value, DeepseaContext)` | `IMaskStrategy.Mask(value, IResolverContext)` |
| `[MaskDirective]` | `@mask` for the display, or `[PiiField]` for protection on the server |
| `[Member("gender", DeepseaMemberType.Batch)]` | `[Member("gender", typeof(Actor))]` |
| `ExecuteDynamicAsync` in the namespace `Deepsea.Dynamic` | Install the package `Deepsea.Extensions.Dynamic`, and use its namespace `Deepsea.Extensions.Dynamic` |
| `Version` in `[Root]` | Remove it. It had no function. To tell clients that a field will go, use `[Obsolete("...")]`. |
| `MaxComplexity`, and `Complexity` in `[Root]` and `[Member]` | Remove them. They had no function. |
| A JSON converter in `cfg.JsonOptions` for a type with a [built-in map](docs/08-reference.md#types-with-a-built-in-map), for example `BigInteger` | `cfg.ScalarTypeMap`. A map replaces the converter. |
| A class that derives from a class of Deepsea, for example `PhoneMaskStrategy` | The classes are `sealed`. Implement the interface, for example `IMaskStrategy`. You can still derive from `DeepseaException` and `DeepseaRequest`. |
| `DeepseaPlanner`, `DeepseaExecutor`, `FastInvoker`, and the plan nodes | They are internal. Use `DeepseaRuntime`. |

This is a middleware and a directive for the new version:

```csharp
public class TimingMiddleware : IDeepseaMiddleware
{
    public int Order => 0;

    public async ValueTask<DeepseaResult> InvokeAsync(IMiddlewareContext context, MiddlewareDelegate next)
    {
        var watch = Stopwatch.StartNew();
        var result = await next(context);
        Console.WriteLine($"{context.Member?.Path}: {watch.ElapsedMilliseconds} ms");
        return result;
    }
}

public class TrimDirective : ITransformDirective
{
    public string Name => "trim";

    public ValueTask<object?> TransformAsync(object? value, DirectiveContext dctx)
        => new((value as string)?.Trim());
}
```

These cases stop the start of the application, or throw an exception when you register the schema:

- A registered service has a public method that is generic, or that has a `ref` or `out` parameter. Hide the method with `[Member(ignore: true)]`.
- A field replaces a field of a base type, but its parameters or its return type are different.
- A field has a type that JSON cannot contain: `Stream`, `Type`, a delegate, `int[,]`, or `Span<T>`. Hide the field, or map its type.
  See [Types that you must change](docs/08-reference.md#types-that-you-must-change).
- A type is a list of itself, for example `JToken` of Newtonsoft.Json. Before, the start did not end. Use `JsonNode`.
- Two types in one union have the same short name. Give one of them a different name with `[Member("...")]`.
- `MaxDepth` or `MaxConcurrentTasks` is less than 1.

`Introspect()` throws an exception if two types have the same name in `[Member("...")]`.

### Change your queries

**A root path uses `/` in place of a dot.** This changes each query that has a full path:

| Before | Now |
| --- | --- |
| `"movie.byId": { ... }` | `"movie/byId": { ... }` |
| `"movie.byId => first": { ... }` | `"movie/byId => first": { ... }` |
| `"@depends": "movie.create"` | `"@depends": "movie/create"` |
| `"movie": { "byId": { ... } }` | No change |

A path is now the same in C#, in a query, and in the file of `PhiGates`, and it looks like the route of an API.
The key in the result also changes to `movie/byId`. To keep the old key, write an alias: `"movie/byId => movie.byId"`.
An old query gets `MEMBER_NOT_FOUND`, and the message has the correct path.

Deepsea now also reports each of these queries as an error. The other fields of the query still run.
The queries in the next tables have the new `/`.

| Query | Before | Now |
| --- | --- | --- |
| `true` on an object, `"actors": true` or `"...Lab": true` | All the scalar fields. For some types, the full C# object with its hidden fields. | `UNPROJECTED_NON_SCALAR`. Select the fields: `"actors": { "id": true, "name": true }`. |
| An object with only arguments, `"movie/byId": { "()": { "id": 1 } }` | The same | `UNPROJECTED_NON_SCALAR`. Select the fields. |
| `true` on a tuple, on an anonymous type, or on a dictionary with objects | The full C# object | `UNPROJECTED_NON_SCALAR`. Return a record or a list, or map the type to `JsonNode`. |
| `"title": false` or `"title": "x"` | The value of the field | `INVALID_QUERY` |
| A directive that does not exist | The value without a change | `UNKNOWN_DIRECTIVE` |
| An argument that does not exist | Ignored | `UNKNOWN_ARGUMENT` |
| A field in an argument that does not exist, `"filter": { "titel": "x" }` | Ignored | `DESERIALIZATION_ERROR` |
| A field in an argument with `[Member(ignore: true)]`, or without a setter | Written, or ignored | `DESERIALIZATION_ERROR` |
| An argument of the type `Int128` or `UInt128` as a number, `"id": 5` | The value | `DESERIALIZATION_ERROR`. Send a text: `"id": "5"`. |
| A root path in a field of the type `object`, `"data": { "movie/count": true }` | The value of the root path | `FIELD_NOT_FOUND` |
| A root path that does not exist | An empty object | `MEMBER_NOT_FOUND` |
| A group that is not the start of a root path, `"stats": { "movie/count": true }` | An object with the root paths | `MEMBER_NOT_FOUND`. Add a `/`: `"stats/": { "movie/count": true }`. |
| An object that is not a field, `"info": { "title": true }` | An object with the fields | `FIELD_NOT_FOUND`. Add a `/`: `"info/": { "title": true }`. |
| An alias with a slash, `"title => a/b"` | The key `"a/b"` | `INVALID_QUERY` |
| `"gender=>": { ... }` next to other fields | The fields of `gender` in the parent object | `INVALID_QUERY`. Write `"...gender": { ... }`, or for only one field `"gender": { "name=>": true }`. |
| `"name=>": true` next to other fields | The value, and the other fields were lost | `INVALID_QUERY`. `"name=>"` must be alone. |
| Two fields with the same key in the result | One value, and the other value was lost | `INVALID_QUERY`. The object that contains the two fields is `null`. |
| Fields of a dictionary or of a `JsonObject`, `"settings": { "theme": true }` | The full value and `FIELD_NOT_FOUND` | `null` and `FIELD_NOT_FOUND`. Write `"settings": true`. |
| Only fields that do not exist | All the scalar fields | `null` and `FIELD_NOT_FOUND` |
| `@upper` or `@lower` on a list | The name of the C# type | `INVALID_QUERY` |
| A cycle in `@depends` | Ignored | `CIRCULAR_DEPENDENCY` |
| `@store` on a field in a list | The value of only one item | `INVALID_QUERY`. Put `@store` on the list. |
| Two fields with `@store` and the same name | The value of only one field | `INVALID_QUERY` |
| `"()"` at the root | Ignored | `INVALID_QUERY`. The full query stops. |

Some correct queries have a different result. A fragment still uses the short name, for example `...Lab`.

| Query | Before | Now |
| --- | --- | --- |
| `"__typename": true` | The short name, `"Movie"` | The full name, `"Shop.Models.Movie"`. See [Names](docs/03-define-the-schema.md#names). |
| `"title": { "@include": false }` | `"title": null` | The result does not have `title` |
| `"@upper": true, "@lower": true` | The last directive ran first | The directives run in the order of the query |
| A field with `@depends` | The keys are in the order in which the fields ran | The keys are in the order of the query |
| A field of the type `BigInteger`, `Rune`, or `StringBuilder` | An object, for example `{ "isZero": false, ... }` | A text, for example `"5"` |
| A `null` item in a list | An object with empty values | `null` |
| A directive that changes a batch field | No effect | Changes the value of each item |
| A variable with the text `"$name"` | The value of the variable `name` | The text `"$name"`. A variable cannot use a different variable. |

### Errors

- An exception in one field gives an error only for that field. Before, the data of the full query was `null`.
- Each error of a field has a `path`, for example `["m/one", "title"]`.
  It has the alias of a field, so it is the same location as in the result: `"movie/byId => second"` is `["second"]`, and not `["movie/byId"]`.
- If the target of `@depends` fails, the field does not run, and gets `DEPENDENCY_FAILED`.
- A message uses only the names of the schema. The message of a `DESERIALIZATION_ERROR` had the names of C# types and the text of the exception.
  Now you see the text of the exception only with `ErrorDetails`.
- If the constructor of an argument type throws a `DeepseaException`, the client gets its code and its message. Before, the full query stopped with the exception.
- A timeout in one field does not stop the other fields.
- The code `UNPROJECTED_NON_SCALAR` occurs only with a field gate: the client must select the fields of each object.
- The codes `CIRCULAR_REFERENCE` and `MAX_COMPLEXITY_EXCEEDED` do not exist now.

All the codes are in [docs/08-reference.md](docs/08-reference.md).

### Change your client code

The `path` of an error has the aliases. See [Find the location of an error](docs/06-operate.md#find-the-location-of-an-error).

If a tool reads `Introspect()`, the notation of these types is different:

| C# type | Before | Now |
| --- | --- | --- |
| `Movie` | `Movie` | `Shop.Models.Movie` |
| `Dictionary<string, int>` | `Dictionary` | `{Int}` |
| `List<Movie>` | `List` | `[Shop.Models.Movie]` |
| `Page<Movie>` | `Page` | `Shop.Models.Page<Shop.Models.Movie>` |
| `byte[]` | `[Byte]` | `Bytes` |
| `JsonNode`, `JsonElement` | `JsonNode`, `JsonElement` | `Json` |
| `JsonObject` | `JsonObject` | `{Json?}` |
| `JsonArray` | `JsonArray` | `[Json?]` |
| `Task` and `ValueTask` without a value | `Task` and `ValueTask` | `Void` |

The name of a type is always its full name, so two types can have the same short name. Before, `types` had only one of them.
To keep the short name, write `[Member("Movie")]` on the class. A derived class does not get this name from its base class.

The `?` now follows the C# type at each part: `List<string?>` is `[String?]`, and not `[String]?`.
If C# does not tell it, for example for a lambda without a return type, a reference type has a `?`. A batch field always has a `?`.
See [Values that can be null](docs/03-define-the-schema.md#values-that-can-be-null).

In `unions`, a union is an object, and not a list: `"Order": ["Lab"]` is now `"Shop.Models.Order": { "Lab": "Shop.Models.Lab" }`.
A service with a public property is in `types` only if a field returns it.

If a service has a description in `[Root]`, its prefix has the new key `(self)`. This key is not a root path.

## 1.0.0-preview.3

- Union types
