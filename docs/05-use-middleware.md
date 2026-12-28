# Use middleware

A *middleware* is code that runs around each resolver call.
Use middleware for tasks that apply to many fields: logs, authorization, measurement, and cache.

## Contents

- [The pipeline](#the-pipeline)
- [Middleware scope](#middleware-scope)
- [Middleware stage](#middleware-stage)
- [Write a middleware](#write-a-middleware)
- [Register a middleware](#register-a-middleware)
- [The middleware context](#the-middleware-context)
- [Return an error](#return-an-error)
- [Change the arguments](#change-the-arguments)
- [Protect values with a field gate](#protect-values-with-a-field-gate)
- [Learn from two field gates](#learn-from-two-field-gates)
- [Examples](#examples)

## The pipeline

Each resolver call goes through this pipeline:

```text
middleware -> directives -> field gates -> resolver
```

The call goes from left to right. The value comes back from right to left: the field gates get the value of the resolver first.

- Deepsea sorts the middleware of each stage by `Order` when you register it. The lowest value runs first.
- A middleware can also run directly before the resolver, for example for a cache. See [Middleware stage](#middleware-stage).
- Batch fields use the same pipeline.
- If no middleware matches the current field, Deepsea skips the middleware chain and runs directives and the resolver directly.

> [!IMPORTANT]
> With the default scope (`MiddlewareScope.All`), a middleware runs for **each field**, not one time for each request.
> Scalar properties are also fields. For the query below, the middleware runs 5 times:
> one time for `movie/byId`, and one time for each of the 4 properties.
>
> ```json
> { "movie/byId": { "()": { "id": 1 }, "id": true, "title": true, "year": true, "description": true } }
> ```
>
> Set `Scope` when the middleware applies only to resolvers or root calls.

## Middleware scope

Implement `Scope` on `IDeepseaMiddleware` to limit which fields run the middleware.
The default value is `MiddlewareScope.All`.

Each field has only one kind:

| Scope | Runs for |
| --- | --- |
| `MiddlewareScope.Root` | Root paths, also in a root group (`"movie": { "byId": ... }`) |
| `MiddlewareScope.Property` | Properties, for example `title` |
| `MiddlewareScope.Extension` | Extension fields that run one time for each parent object |
| `MiddlewareScope.Batch` | Batch fields |

These values are combinations:

| Scope | Runs for |
| --- | --- |
| `MiddlewareScope.Fields` | `Property`, `Extension`, and `Batch`: all the fields without the root paths |
| `MiddlewareScope.Resolvers` | `Root`, `Extension`, and `Batch`: all the methods and delegates |
| `MiddlewareScope.All` | All the kinds (default) |

You can make your own combination, for example `MiddlewareScope.Root | MiddlewareScope.Batch`.
A scope without a kind throws an `ArgumentException` when Deepsea adds the middleware.

> [!NOTE]
> A root path is a C# method, but `Extension` does not include it. To include all the methods, use `Resolvers`.

```csharp
public sealed class ResolverTimingMiddleware(ILogger<ResolverTimingMiddleware> logger) : IDeepseaMiddleware
{
    public int Order => 0;
    public MiddlewareScope Scope => MiddlewareScope.Resolvers;

    public async ValueTask<DeepseaResult> InvokeAsync(IMiddlewareContext context, MiddlewareDelegate next)
    {
        var sw = Stopwatch.StartNew();
        var result = await next(context);
        logger.LogInformation("{Path}: {Elapsed} ms", string.Join(".", context.Path), sw.ElapsedMilliseconds);
        return result;
    }
}
```

## Middleware stage

`Scope` selects the fields. `Stage` selects the position of the middleware in the pipeline.

A middleware has one of these two positions:

```text
Outer (default):  middleware -> directives -> field gates -> resolver
Inner:            directives -> field gates -> middleware -> resolver
```

The call goes from left to right. The value comes back from right to left.
So `await next(context)` gives a different value for each position.
For example, the query has `"name": "@upper"`, and a field gate shows only a part of the name:

| Step | Value |
| --- | --- |
| The resolver returns | `"John Doe"` |
| `next` in an `Inner` middleware returns | `"John Doe"` (the real value) |
| The field gate returns | `"John D***"` |
| The directive `@upper` returns | `"JOHN D***"` |
| `next` in an `Outer` middleware returns | `"JOHN D***"` |

A middleware that does not call `next` skips the steps on its right side.
For example, a cache in the `Inner` position skips only the resolver.

- Use `Inner` for a cache. The gates and the directives run again for each request, with the correct user. See [Cache a root path](#cache-a-root-path).
- Use `Outer` for logs, measurement, and authorization.
- `Order` sorts the middleware in one stage. All the `Outer` middleware runs before the `Inner` middleware.
- An error from an `Inner` middleware is the same as an error in the resolver: the gates and the directives do not get a value.

> [!WARNING]
> An `Inner` middleware gets the value before a field gate can mask or deny it.
> Do not write this value to a log.

## Write a middleware

1. Make a class that implements `IDeepseaMiddleware`.
2. Set `Order`.
3. In `InvokeAsync`, call `next(context)` to run the next step of the pipeline.

```csharp
public sealed class TimingMiddleware(ILogger<TimingMiddleware> logger) : IDeepseaMiddleware
{
    public int Order => 0;

    public async ValueTask<DeepseaResult> InvokeAsync(IMiddlewareContext context, MiddlewareDelegate next)
    {
        var sw = Stopwatch.StartNew();
        var result = await next(context);
        logger.LogInformation("{Path}: {Elapsed} ms", string.Join(".", context.Path), sw.ElapsedMilliseconds);
        return result;
    }
}
```

Output for `movie/byId` with 4 fields:

```text
movie/byId: 3 ms
movie/byId/id: 0 ms
movie/byId/title: 0 ms
movie/byId/year: 0 ms
movie/byId/description: 0 ms
```

## Register a middleware

`DeepseaRuntime` automatically adds all `IDeepseaMiddleware` services from DI when it is created.

You can list the middleware types in `AddDeepsea`. Deepsea adds them to DI as `IDeepseaMiddleware`:

```csharp
builder.Services.AddDeepsea(cfg =>
{
    cfg.Assemblies = [typeof(MovieService).Assembly];
    cfg.GlobalMiddlewares = [typeof(AuthorizationMiddleware), typeof(TimingMiddleware)];
});
```

Or add the middleware to the DI container as `IDeepseaMiddleware` directly:

```csharp
builder.Services.AddScoped<IDeepseaMiddleware, AuthorizationMiddleware>();
builder.Services.AddScoped<IDeepseaMiddleware, TimingMiddleware>();
```

You can also add one middleware directly to a runtime:

```csharp
runtime.UseMiddleware(new TimingMiddleware(logger));
runtime.UseMiddleware<TimingMiddleware>();   // Gets the middleware from DI
```

> [!NOTE]
> `DeepseaRuntime` adds all the middleware from DI when it is created. You do not need to call a method for this.

> [!CAUTION]
> With `cfg.ServiceLifetime = ServiceLifetime.Singleton`, all the requests use the same runtime.
> Do not call `UseMiddleware`, `UseFieldGate`, or `RegisterDirective` in the endpoint: each request changes the runtime for all the others.
> Call them one time, before the first request. This problem does not occur with `Scoped`, the default value.

## The middleware context

`InvokeAsync` gets an `IMiddlewareContext`. It has these members:

| Property | Contents |
| --- | --- |
| `Path` | The location of the field in the query, for example `["movie/search", 0, "title"]` |
| `Member` | The schema member: `Path`, `MemberName`, `OwnerType`, `MemberType`, `Attributes`. It is the field of the real type of the object. |
| `Arguments` | The arguments of the call (read-only) |
| `Target` | The parent object, or the list of parents for a batch field |
| `Items` | A dictionary that all the fields of the request share |
| `ServiceProvider` | The DI scope of the request |
| `Variables` | The variables of the request |
| `CancellationToken` | The token of the request |
| `AddError(error)` | Adds an error. The field continues to run. |
| `WithArguments(args)` | Returns a copy of the context with different arguments |

`Path` and `Member.Path` are different:

| Query | `Path` | `Member.Path` |
| --- | --- | --- |
| `"movie/byId": { ... }` | `["movie/byId"]` | `movie/byId` |
| `"movie": { "byId": ... }` | `["movie", "byId"]` | `movie/byId` |
| `"movie/byId => film": { ... }` | `["film"]` | `movie/byId` |

- Use `Path` only for the location, for example in an error or in a log.
- To find out which field it is, use `Member`.
- To get only the root paths, use [`MiddlewareScope.Root`](#middleware-scope).

> [!CAUTION]
> The client selects the names in `Path`. If a rule for security uses `Path`, a client can go around it with an alias.

The middleware cannot change the other execution state, for example the schema or the query.

## Return an error

To stop a call and return an error, do not call `next`.
Return a `DeepseaResult` with the error:

```csharp
return ValueTask.FromResult(new DeepseaResult(null,
[
    new DeepseaError("FORBIDDEN", "You cannot read this field.", context.Path)
]));
```

The value of the field is `null`. The error is in `errors`. The other fields run.

To add an error and keep the value, call `context.AddError(...)` and then call `next`.

## Change the arguments

To change the arguments before the resolver runs, call `WithArguments` and give the new context to `next`.
`context.Arguments` is read-only, because all the objects of a list share the same arguments. Make a copy, and change the copy.

```csharp
public sealed class PageSizeLimitMiddleware : IDeepseaMiddleware
{
    public int Order => 0;

    public ValueTask<DeepseaResult> InvokeAsync(IMiddlewareContext context, MiddlewareDelegate next)
    {
        if (context.Arguments is { } args && args.TryGetValue("take", out var take) && Convert.ToInt32(take) > 100)
        {
            var limited = new Dictionary<string, object?>(args) { ["take"] = 100 };
            return next(context.WithArguments(limited));
        }

        return next(context);
    }
}
```

> [!NOTE]
> Give `next` the context that you got, or the result of `WithArguments`.
> Do not give `next` an object of your own type. Deepsea returns an `INTERNAL_ERROR` for the field.

## Protect values with a field gate

A *field gate* examines each value after the resolver and before the directives.
Use it if the decision depends on the item, for example on the owner of a record.

| | Middleware | Field gate |
| --- | --- | --- |
| Runs for a batch field | One time for the full list | One time for each item |
| Runs before the resolver | Yes | No |
| Gets the arguments | Yes | No |
| Gets the parent object of each item | No | Yes |

```csharp
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Parameter)]
public sealed class OwnerOnlyAttribute : Attribute;

public record Account(int Id, string OwnerId, [OwnerOnly] string? Phone);

public sealed class CurrentUser { public string? Id { get; set; } }

public sealed class OwnerOnlyGate(CurrentUser user) : IFieldGate
{
    public int Order => 0;

    public bool AppliesTo(DeepseaMember member) => member.HasAttribute<OwnerOnlyAttribute>();

    public ValueTask<FieldGateResult> EvaluateAsync(FieldGateContext context, CancellationToken cancellationToken)
        => new(context.Parent is Account account && user.Id != null && account.OwnerId == user.Id
            ? FieldGateResult.Allow(context.Value)
            : FieldGateResult.Deny("FORBIDDEN", "Only the owner can read this field."));
}
```

```csharp
builder.Services.AddScoped<CurrentUser>();   // Filled from the HTTP user
builder.Services.AddDeepsea(cfg =>
{
    cfg.FieldGates = [typeof(OwnerOnlyGate)];
}, schema => schema.Register("account/all", () => new[]
{
    new Account(1, "john", "111"),
    new Account(2, "jane", "222")
}));
```

**Query**

```json
{
  "account/all": {
    "id": true,
    "phone": true
  }
}
```

**Result for the user `john`**

```json
{
  "data": {
    "account/all": [
      {
        "id": 1,
        "phone": "111"
      },
      {
        "id": 2,
        "phone": null
      }
    ]
  },
  "errors": [
    {
      "code": "FORBIDDEN",
      "message": "Only the owner can read this field.",
      "path": ["account/all", 1, "phone"]
    }
  ]
}
```

A gate returns one of these results:

| Result | Function |
| --- | --- |
| `Allow(context.Value)` | The next gate gets the same value |
| `Replace(value)` | The next gate gets the new value, for example a masked text |
| `Deny(code, message)` | The field is `null` with an error. The next gates and the directives do not run. |
| `default` | The same as `Deny`, with the code `FIELD_DENIED` |

Rules:

- The gate with the lowest `Order` runs first.
- `AppliesTo` must use only the member. Deepsea keeps its result for the member.
- Without `AppliesTo`, the gate runs for each field. Deepsea is then much slower for long lists. See [Keep middleware fast](06-operate.md#keep-middleware-fast).

> [!WARNING]
> In `AppliesTo`, do not compare `member.OwnerType` with the types in your configuration.
> `OwnerType` is the type that declares the field, and your rule can be for a derived type. The gate would then show the real value.
> Compare only the name of the field, and examine `context.Parent` in `EvaluateAsync`.
> An attribute does not have this problem: Deepsea gives `AppliesTo` the attributes of the real type.
> `PhiFieldGate` obeys this rule. See [How the gate works](12-phi-gates.md#how-the-gate-works).

More rules:

- If a gate throws an exception, the field is `null` with `INTERNAL_ERROR`. The error never shows the exception message.
- `AddDeepsea` always registers the gates as `Scoped`. It throws if `cfg.ServiceLifetime` is `Singleton`.
- Fields run in parallel. A gate must be thread-safe, and must not change the parent object.
- A field gate also examines a value that a middleware gives without a call to `next`, for example from a cache.
- A client must select the fields of an object, so the gates can examine each of them.
  For a [JSON value](08-reference.md#json-values), for example a `JsonObject`, the gates examine the field, but not the contents of the JSON.

> [!CAUTION]
> A field gate runs after the resolver. It cannot stop a method that changes data.
> To protect such a method, use a middleware.

> [!WARNING]
> A resolver can read a protected property and return its value in a different field.
> The gate does not know this. Put the attribute on that field also.

### An attribute that needs a gate

If an attribute has no effect without its gate, add `IRequiresFieldGate` to the attribute.
Then `AddDeepsea` throws an exception if a registered field has the attribute and `cfg.FieldGates` does not have the gate.
Without this check, a missing gate would show the real value to the client.

```csharp
[AttributeUsage(AttributeTargets.Property)]
public sealed class SecretAttribute : Attribute, IRequiresFieldGate
{
    public Type GateType => typeof(SecretGate);
}
```

`[PiiField]` uses the same interface. For a full example, see [Write a gate with an attribute and a policy](11-pii-gates.md#write-a-gate-with-an-attribute-and-a-policy).

## Learn from two field gates

Two packages use a field gate to protect data. Use them, or use them as examples for your own gate.
They use only the public API of Deepsea. Each page tells how the gate works, and has the code of a similar gate that you can copy.

| | [PiiGates](11-pii-gates.md) | [PhiGates](12-phi-gates.md) |
| --- | --- | --- |
| Use it if | You can change the model classes | You cannot change the model classes, or a different team controls the list of the fields |
| Where you select the fields | `[PiiField]` on the property | A JSON file |
| Your code | `IPiiPolicy`: show, mask, redact, or deny | `IPhiAccessPolicy`: show or mask |
| Masks | `email`, `phone`, your own masks, and patterns | Patterns |
| If you forget the gate | The application does not start | Deepsea cannot know it. Write a test. |
| What you learn for your own gate | An attribute that needs its gate, and a policy from DI | Rules from a file, and a check of them at the start |

The names tell only the usual purpose: each gate can protect any field. An application can also use the two gates together:

```csharp
cfg.FieldGates = [typeof(PiiFieldGate), typeof(PhiFieldGate)];
```

## Examples

### Log the root path calls

```csharp
public sealed class RootLogMiddleware(ILogger<RootLogMiddleware> logger) : IDeepseaMiddleware
{
    public int Order => 0;
    public MiddlewareScope Scope => MiddlewareScope.Root;

    public ValueTask<DeepseaResult> InvokeAsync(IMiddlewareContext context, MiddlewareDelegate next)
    {
        logger.LogInformation("Call {Member} with {Args}", context.Member?.Path, context.Arguments);
        return next(context);
    }
}
```

### Authorize a field

This middleware blocks the `SSN` field of `Patient` if the user does not have the `PHI` permission.

```csharp
public sealed class PhiAuthorizationMiddleware(CurrentUser user) : IDeepseaMiddleware
{
    public int Order => -100;                                // Run before the other middleware

    public ValueTask<DeepseaResult> InvokeAsync(IMiddlewareContext context, MiddlewareDelegate next)
    {
        // A derived type can have its own SSN field. Do not write OwnerType == typeof(Patient).
        var isPhi = typeof(Patient).IsAssignableFrom(context.Member?.OwnerType)
            && context.Member.MemberName == nameof(Patient.SSN);

        if (isPhi && !user.Permissions.Contains("PHI"))
        {
            return ValueTask.FromResult(new DeepseaResult(null,
            [
                new DeepseaError("FORBIDDEN", "You need the PHI permission to read this field.", context.Path)
            ]));
        }

        return next(context);
    }
}
```

**Result for a user without the permission**

```json
{
  "data": {
    "patient/byMrn": {
      "firstName": "John",
      "ssn": null
    }
  },
  "errors": [
    {
      "code": "FORBIDDEN",
      "message": "You need the PHI permission to read this field.",
      "path": ["patient/byMrn", "ssn"]
    }
  ]
}
```

For the full example, see [Protect patient records](07-recipes.md#protect-patient-records).

### Use attributes to find fields

A middleware can read the attributes of the C# member. This is better than a list of names.

```csharp
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Property)]
public sealed class RequirePermissionAttribute(string permission) : Attribute
{
    public string Permission { get; } = permission;
}

[Root("report")]
public class ReportService
{
    [Member("revenue")]
    [RequirePermission("FINANCE")]
    public decimal Revenue(int year) => ...;
}
```

```csharp
var required = context.Member?.Attributes.OfType<RequirePermissionAttribute>().FirstOrDefault();
if (required != null && !user.Permissions.Contains(required.Permission))
{
    // Return the error
}
```

> [!NOTE]
> `Member.Attributes` has the attributes of methods, delegates, and properties.
> It also has the attributes from the parameters of a positional record, the base types, and the interfaces.
> One attribute type can occur more than one time in the list. The nearest declaration is first.
> See [Use base types and interfaces](03-define-the-schema.md#use-base-types-and-interfaces).

> [!IMPORTANT]
> This middleware blocks the field for all the records. To mask the value, or to decide for each record,
> see [Protect personal data with PiiGates](11-pii-gates.md).

### Cache a root path

```csharp
public sealed class CacheMiddleware(IMemoryCache cache) : IDeepseaMiddleware
{
    public int Order => 10;
    public MiddlewareScope Scope => MiddlewareScope.Root;
    public MiddlewareStage Stage => MiddlewareStage.Inner;

    public async ValueTask<DeepseaResult> InvokeAsync(IMiddlewareContext context, MiddlewareDelegate next)
    {
        if (context.Member?.Path != "movie/count")
            return await next(context);

        var key = $"deepsea:{context.Member.Path}:{JsonSerializer.Serialize(context.Arguments)}";
        if (cache.TryGetValue(key, out DeepseaResult? cached))
            return cached!;

        var result = await next(context);
        if (result.Errors.Count == 0)
            cache.Set(key, result, TimeSpan.FromMinutes(5));
        return result;
    }
}
```

With `MiddlewareStage.Inner`, the cache keeps the value of the resolver.
The key does not need the directives or the field gates, because they run again for each request.

> [!CAUTION]
> - If the resolver uses the current user or the tenant, put them into the key. Deepsea does not know this.
> - The cache has the values before the field gates mask them. Protect the cache as you protect the database.
> - Do not cache a lazy value, for example an `IQueryable`. Do not change a cached object.
> - Do not use the `Outer` stage for a cache. It keeps the value after the gates and the directives of one client,
>   and gives it to other clients.
