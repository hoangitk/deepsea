# Deepsea Core Features

This guide describes the query runtime. Deepsea's core is a .NET library; ASP.NET Core is one possible host, not a requirement for registering a schema or executing a query.

## What is implemented

| Capability | Current behavior | Test coverage |
|---|---|---|
| Schema registration | Register resolver methods and discover members on returned types; registration can use an explicit path/prefix or reflection conventions | `CoreFeaturesTests`, `QueryTests` |
| Query planning and projection | JSON object queries select root members, arguments, nested fields, aliases, returned values, and spreads | `QueryTests`, `QueryComplexTests`, `CoreFeaturesTests` |
| Variables and argument binding | Variables can be passed as `DeepseaVariables` or a serializable object and are resolved in member arguments | `QueryTests`, `ErrorHandlingTests` |
| Collections and batch members | Batch resolvers can map a collection of parent objects to values, avoiding one resolver call per parent in tested collection projections | `QueryTests`, `CoreFeaturesTests` |
| Directives | Built-in `@lower`, `@upper`, `@mask`, `@format`, `@convert`, `@join`, `@count`, `@include`, and `@recurse` are registered by default via `DeepseaConfiguration.Directives` (configurable to `null`/`[]` or custom types) and via `RegisterBuiltInDirectives`; custom directives can also be added on the fly | `CoreFeaturesTests`, `QueryComplexTests`, `MaskDirectiveTests`, `ValueDirectiveTests`, `DirectiveContextTests` |
| Middleware | Ordered `IDeepseaMiddleware` components wrap member resolver execution with configurable `MiddlewareScope` (`Root`, `Property`, `Extension`, `Batch`, `Fields`, `Resolvers`, `All`) and `MiddlewareStage` (`Outer`, `Inner`) and share request state through `IResolverContext.Items` | `MiddlewareTests`, `CoreFeaturesTests` |
| Parallel execution | Sibling selections at the same execution level of an object projection can run concurrently; `MaxConcurrentTasks` bounds concurrency when configured | `ParallelExecutionTests`, `CoreFeaturesTests` |
| Errors and partial data | `DeepseaException` field errors are returned as `DeepseaError` values and successful sibling fields still return data; other exceptions and timeouts give `INTERNAL_ERROR` for that field only | `ErrorHandlingTests`, `CancellationTests` |
| Stateful resolver methods | Resolver methods can perform side effects, but the runtime has no distinct mutation operation or serial sibling-mutation guarantee | `MutationTests` covers the order with `@depends` |
| JSON values | `JsonNode`, `JsonObject`, `JsonArray`, and `JsonElement` can be a result or an argument. The schema shows them as `Json`. | `JsonTypeTests` |
| Hidden members | `[Member(ignore: true)]`, or `Ignore` for a class that you cannot change, removes a member from the queries, the arguments, and the introspection. | `IgnoreTests` |
| Scalars | `true` selects a scalar, or a list or a dictionary of scalars. Deepsea has a table of the .NET types that are scalars. `ScalarTypeMap` adds a C# type to it, for fields and arguments. | `ScalarTypeMapTests`, `ScalarTypeMapGuideTests`, `DotNetTypeTests` |
| Union projections | `__typename` and inline fragments (`...TypeName`) select fields for registered union variants | `UnionTests` |
| Introspection | `DeepseaSchema.Introspect()` returns a schema description. `DeepseaRuntime.Introspect()` also has the directives. | `IntrospectionShapeTests` checks the types, the enums, the scalars, and types with the same name. `IntrospectionClientTests` compares the description with the real behavior. |

These are implemented capabilities with representative tests, not a guarantee that every edge case or production workload has been validated. The test classes are in the source code, which is not public yet.

## Create a schema and execute a query

Register a resolver and the types whose fields you want to project. An explicit prefix gives stable, readable root paths:

```csharp
using System.Text.Json.Nodes;

var schema = new DeepseaSchema();
schema.Register(typeof(MovieService), "movie");

var runtime = new DeepseaRuntime(
    schema,
    new DeepseaExecutionOptions
    {
        MaxDepth = 8,
        MaxConcurrentTasks = 4
    });

var result = await runtime.ExecuteAsync<JsonNode>("""
{
  "movie/byId": {
    "()": { "id": "$id" },
    "title": true
  }
}
""", new { id = 42 });
```

`MovieService.ById` is discovered by schema registration. The variable object is serialized using the schema's JSON options and bound to the resolver parameter. The runtime can also accept a `DeepseaRequest`/`JsonNode` and `DeepseaVariables`; typed execution helpers map the returned data through the configured JSON serializer options.

## Query shape

- Root resolver members can be selected using a dotted key such as `"movie/byId"` or nested groups such as `"movie": { "byId": ... }`.
- Use `"()"` to pass resolver arguments. A string value such as `"$id"` refers to a supplied variable.
- Select scalar fields with regular keys and `true`, or nest another object to project nested members.
- `"title => displayTitle": true` renames a result key.
- `"gender/": { "genderId => id": true }` makes a group: a `gender` object in the result. Two fields cannot use the same place in the result: the object is null with `INVALID_QUERY`.
- `"name=>": true` returns the selected value in place of the object. On a collection of objects, the result is a list of the values. It cannot be together with other fields: the object is null with `INVALID_QUERY`, and its resolvers do not run.
- `"...gender": { "id => genderId": true, "name => genderName": true }` spreads an object: its fields go into the parent object. For only one field, use `"gender": { "name=>": true }`.
- `"__typename": true` returns the runtime type name for a non-null value. Inline fragments are written as keys such as `"...Movie": { "title": true }` for registered union variants.

`true` is only for a scalar, or a list or a dictionary of scalars. A client must select the fields of an object: `"actors": true` gives `UNPROJECTED_NON_SCALAR`, with or without a field gate (`UnprojectedValueTests`).

## Batch members

A batch member is associated with a parent type and receives the collection of parent values. Its result is expected to map each parent object to its corresponding value. During collection projection, Deepsea invokes batch child members one time for the collection rather than invoking the resolver separately for every item. This also applies to nested collections: `movies { actors { gender } }` calls `gender` one time for the actors of all the movies. Nested `@depends` and custom directives that are not `Pure` are an exception; see [When Deepsea makes more than one call](03-define-the-schema.md#when-deepsea-makes-more-than-one-call) and `NestedBatchTests`. The tests verify this behavior for the repository's sample data; applications remain responsible for returning a complete, correctly keyed mapping.

## Directives and middleware

Call `runtime.RegisterBuiltInDirectives()` to register the nine built-ins:

- `@lower` and `@upper` give text. A number or a date becomes text first.
- `@mask` masks values for display with a registered strategy name (`"email"`, `"phone"`) or a pattern with `*` and `?`. It is not a security boundary.
- `@format` gives text for a number, a date, or a time (`InvariantCulture`). `@convert` gives a number or text. `@join` gives one text for a list of single values. `@count` gives the number of items.
- `@include` with `false` skips the selection at plan time. Its key is not in the result. It also works on groups and fragments.
- `@recurse` with a number of levels selects the fields of the object again, to read a tree (`RecurseTests`).
- An application writes such a directive with `IPlanDirective`: it skips the field, replaces its fields, or gives an error. The core knows only this interface, and limits the size of the plan (`SelectionDirectiveTests`).

`@depends` and `@store` are a part of the query syntax, and always work:

- `@depends` runs a field after its siblings.
- `@store` keeps the result of a field, and `"$store$.name.field"` uses it in the arguments of a different field. The planner sets the order and compares the types (`StoreTests`).

The planner checks the directives before execution. An unknown directive name gives `UNKNOWN_DIRECTIVE`. An invalid value, or a text directive (`@upper`, `@lower`, `@mask`) on a list or an object, gives `INVALID_QUERY`; the field is then null and its resolver does not run. `@mask` is a client display transform and does not provide authorization-aware masking. For that, use `PiiFieldGate`. Unconditional formatting/normalization remains a separate concern.

Middleware runs around regular and collection batch member resolution in ascending `Order` (pre-sorted when registered, with a fast-path bypass when no middleware matches the member scope). Implement `IDeepseaMiddleware.Scope` (default `All`) to limit which fields invoke a middleware, and `Stage` to put it around the directives and field gates (`Outer`, the default) or directly around the resolver (`Inner`, for example for a cache). The collection path uses the same middleware/directive pipeline and has regression tests for middleware and directives. Middleware receives `IMiddlewareContext` and may replace resolver arguments through `WithArguments` before calling the next step. `DeepseaRuntime` adds the middleware from DI when it is created.

Field gates (`IFieldGate`) examine each value of each item after the resolver and before the directives, also for batch fields. A gate allows, replaces, or denies the value, and fails closed. Register gates with `DeepseaConfiguration.FieldGates`. See [Protect values with a field gate](05-use-middleware.md#protect-values-with-a-field-gate) and `FieldGateTests`.

`PiiFieldGate` (package `Deepsea.Applications.PiiGates`) is the gate for personal data. It asks an `IPiiPolicy` of the application for each item, and then shows, masks, redacts, or denies the value. `AddDeepsea` throws if a registered field has `[PiiField]` and the gate is not registered. See [Protect personal data with PiiGates](11-pii-gates.md) and `PiiFieldTests`.

## Errors and cancellation

Execution returns `DeepseaResult` with `Data` and an `Errors` list. A resolver that throws `DeepseaException` can produce a field error while sibling fields still succeed. Other exceptions give `INTERNAL_ERROR` for that field, and the sibling fields still succeed. Unexpected exceptions use a generic message by default; `ErrorDetails` opts into exposing exception messages. If the caller cancels the request, no new resolver starts and the caller gets `OperationCanceledException`. A timeout in one resolver is an error of that field.

## Current limits and production gaps

- `MaxDepth` has no limit by default. A value less than 1 throws `ArgumentOutOfRangeException`. It counts nodes in the execution plan, including groups.
- `MaxConcurrentTasks` is unset by default, so sibling work is not concurrency-capped unless the host configures a value.
- Parallel scheduling is implemented for object projections; collection items and their direct child selections are traversed in loops and should not be assumed to have the same concurrency behavior.
- There is no separate mutation root or guaranteed serial execution for sibling state-changing resolver methods. Do not rely on their query order for side-effect ordering. Use `@depends`: see [Fields that change data](04-use-directives.md#fields-that-change-data).
- Collection batch fields do pass through middleware and directives. Directives with `ITransformDirective`, such as `@mask`, run one time for each item. This is for display only and does not provide output authorization.
- There is no limit on query complexity. The planner cannot know the size of a list before the resolver runs. Limit `take` in the resolvers.
- The runtime does not impose an HTTP request-body size limit; that belongs at the hosting/transport boundary.
- Built-in query caching, per-client rate limiting, audit logging, tracing/slow-query alerts, and health checks are not currently provided.
- `AddDeepsea` supports dependency-injection registration. The sample ASP.NET Core endpoint is an adapter example; it is not the core query execution API.

Use application middleware and host controls for deployment-specific authentication, authorization, request limits, and rate limiting. Confirm the limits and error contract against your workload before exposing a production endpoint.
