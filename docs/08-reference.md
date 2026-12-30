# Reference

This section is for quick lookup.

## Contents

- [Query cheatsheet](#query-cheatsheet)
- [API](#api)
- [C# types and JSON](#c-types-and-json)
- [Error codes](#error-codes)
- [Glossary](#glossary)
- [FAQ](#faq)

## Query cheatsheet

### Request

```json
{
  "query": { ... },
  "variables": {
    "name": value
  }
}
```

### Response

```json
{
  "data": { ... },
  "errors": [
    {
      "code": "...",
      "message": "...",
      "path": ["..."]
    }
  ]
}
```

### Keys

| Syntax | Function | Example |
| --- | --- | --- |
| `"prefix/member"` | Call a root path | `"movie/byId": { ... }` |
| `"prefix": { "member": ... }` | Group root paths with the same prefix | `"movie": { "byId": ..., "count": true }` |
| `"field": true` | Select a scalar | `"title": true` |
| `"field": { ... }` | Select child fields | `"actors": { "name": true }` |
| `"()": { ... }` | Arguments | `"()": { "id": 1 }` |
| `"$name"` | Variable (in `"()"` and in directive values) | `"()": { "id": "$id" }` |
| `"$store$.name"`, `"$store$.name.field"` | The result of a field with `@store` (only in `"()"`). Write `name?` if it can be `null`. | `"()": { "id": "$store$.newMovie.id" }` |
| `"field => alias"` | Rename | `"title => name": true` |
| `"field=>"` | Return the value of the field in place of the object. It must be alone. | `"name=>": true` |
| `"...field"` | Spread: put the fields of the object into its parent | `"...gender": { "id => genderId": true, "name => genderName": true }` |
| `"name/": { ... }` | Group fields or root paths in an object with your own name | `"info/": { "year": true }` |
| `"member => a"`, `"member => b"` | Call a member two times | `"movie/byId => first": { ... }` |
| `"__typename": true` | Type name | `"__typename": true` |
| `"...Type": { ... }` | Fields of one type in a union | `"...Lab": { "specimenType": true }` |
| `"field": "@name"` | Directive without a value | `"title": "@upper"` |
| `"field": { "@name": value }` | Directive with a value | `"year": { "@include": false }` |

### Directives

| Directive | Value | Function |
| --- | --- | --- |
| `@upper` | - | Upper case |
| `@lower` | - | Lower case |
| `@mask` | `"email"`, `"phone"`, or a [pattern](04-use-directives.md#write-a-pattern) | Display mask (not a security control) |
| `@format` | .NET format | A number, a date, or a time as text |
| `@convert` | `"number"` / `"text"` | The value as a number or as text |
| `@join` | separator, or no value | A list of single values as one text |
| `@count` | - | The number of items in a list |
| `@include` | `true` / `false` | Get the field, or remove it from the result. Also works on groups and fragments. |
| `@recurse` | number of levels, 1 to 10 | Select the fields of the object again in a field with the same type. See [Read a tree](04-use-directives.md#read-a-tree-with-recurse). |
| `@store` | name | Keep the result for `"$store$.name"` in the arguments of other fields |
| `@depends` | name or `[names]` | Run after sibling fields, if they do not fail |

### Return and spread

| Query | Result |
| --- | --- |
| `"actors": { "name=>": true }` | `"actors": ["Hàn Lập", "Nam Cung Uyển"]` |
| `"gender": { "name=>": true }` | `"gender": "Male"` |
| `"...gender": { "id => genderId": true, "name => genderName": true }` | `"genderId": 1, "genderName": "Male"` in the parent object |
| `"movie/byId=>": { "title": true }` | `"data": { "title": "..." }` |

## API

### Configuration

| API | Function |
| --- | --- |
| `services.AddDeepsea(cfg => { }, schema => { })` | Registers Deepsea in DI. Scans `cfg.Assemblies` for `[Root]` classes. |
| `DeepseaConfiguration.Assemblies` | The assemblies to scan |
| `DeepseaConfiguration.ServiceLifetime` | The lifetime of the runtime and the services (default `Scoped`) |
| `DeepseaConfiguration.JsonOptions` | JSON options for arguments. Each configuration has its own copy of the defaults. |
| `DeepseaConfiguration.Ignore<T>(params string[])` | Hides members of a class that you cannot change. See [Use a class that you cannot change](03-define-the-schema.md#use-a-class-that-you-cannot-change). |
| `DeepseaConfiguration.ScalarTypeMap<TClr, TSchema>(toClient, fromClient?)` | Makes a C# type a scalar in the schema. See [Map a type](03-define-the-schema.md#map-a-type). |
| `DeepseaConfiguration.ExecutionOptions` | `MaxDepth`, `MaxConcurrentTasks`, `ErrorDetails` |
| `DeepseaConfiguration.GlobalMiddlewares` | Middleware types to add to DI as `IDeepseaMiddleware`. See [Register a middleware](05-use-middleware.md#register-a-middleware). |
| `DeepseaConfiguration.Directives` | Directive types to add to DI. Defaults to `DeepseaConfiguration.BuiltInDirectives`. Set to `null` or `[]` for none. |
| `DeepseaConfiguration.FieldGates` | Field gate types to add to DI as `IFieldGate`, always as `Scoped`. The lifetime of the runtime cannot be `Singleton`. |
| `DeepseaConfiguration.BuiltInDirectives` | The 9 default built-in directive types. `@depends` and `@store` are not in the list, because they always work. |

### `DeepseaSchema`

| Method | Function |
| --- | --- |
| `Register<TService>(prefix?)` | Registers the public methods of a service as root paths |
| `Register(Type, prefix?)` | The same, with a `Type` |
| `Register(path, Delegate, memberType?)` | Registers a delegate as a root path, for example `"health/ping"` |
| `Register<T>(name, Delegate, memberType?)` | Adds a field to the type `T`. Use `DeepseaMemberType.Batch` for a batch field. |
| `Ignore<T>(params string[])` | The same as `DeepseaConfiguration.Ignore`. Call it before `Register`. |
| `ScalarTypeMap<TClr, TSchema>(toClient, fromClient?)` | The same as `DeepseaConfiguration.ScalarTypeMap`, for a schema without `AddDeepsea`. Call it before `Register`. |
| `RegisterUnion<TBase>(params Type[])` | Registers a union |
| `Introspect()` | Returns a description of the schema, without the directives. See [Read the schema](03-define-the-schema.md#read-the-schema). |
| `RegisteredTypes` | All the C# types in the schema, also the services and the types that a client cannot select |
| `RegisterIntrospection()` | Adds the root path `__introspect`. See [Read the schema with a query](03-define-the-schema.md#read-the-schema-with-a-query). |

### `DeepseaRuntime`

| Method | Function |
| --- | --- |
| `ExecuteAsync(DeepseaRequest, ct)` | Runs a query |
| `ExecuteAsync(string query, ct)` | Runs a query from a JSON string |
| `ExecuteAsync(string query, object variables, ct)` | Runs a query with variables from an object, for example `new { id = 1 }` |
| `ExecuteAsync<T>(...)` | Runs a query and converts `Data` to `T` |
| `ExecuteAnonymousAsync(query, variables?, anonymousType)` | The same, with the type of an anonymous object, for example `new { count = 0 }` |
| `RegisterBuiltInDirectives()` | Adds any missing built-in directives (`@upper`, `@lower`, `@include`, `@recurse`, `@mask`, `@format`, `@convert`, `@join`, `@count`). Idempotent; `AddDeepsea` wires `cfg.Directives` automatically. |
| `RegisterDirective(IDeepseaDirective)` | Adds a directive |
| `Introspect()` | Returns a description of the schema and the directives. See [Read the schema](03-define-the-schema.md#read-the-schema). |
| `Explain(request)` | Returns the plan of a query, without a call to a resolver. See [See the plan of your query](09-planner.md#see-the-plan-of-your-query). |
| `UseMiddleware<T>(instance?)` | Adds one middleware. The runtime already has the middleware from DI. |
| `UseFieldGate<T>(instance?)` | Adds one field gate. The runtime already has the field gates from DI. |
| `Schema` | The schema |

Example with a typed result:

```csharp
var (data, errors) = await runtime.ExecuteAsync<JsonNode>(
    """{ "movie/byId": { "()": { "id": "$id" }, "title": true } }""",
    new { id = 1 });

var title = data!["movie/byId"]!["title"]!.GetValue<string>();
```

### Attributes

| Attribute | Target | Function |
| --- | --- | --- |
| `[Root("path")]` | Class | Sets the root prefix. `AddDeepsea` registers the class. |
| `[Root("path", "description")]` | Class | Also describes the service in the introspection |
| `[Description("text")]` (.NET) | Method, property, parameter | Describes it in the introspection |
| `[Obsolete("text")]` (.NET) | Method, property | Marks it as `deprecated` in the introspection. It still runs. |
| `[Member("name")]` | Method, property, type | Sets the name in the schema |
| `[Member(ignore: true)]` | Method, property, parameter | Removes the member from the schema. A query cannot read it, and an argument cannot have it. |
| `[Member("name", BatchType = typeof(T))]` | Method | Makes a batch field on the type `T` |
| `[Member(path: "Name", unionTypes: [...])]` | Base type | Makes a union |
| `[FromDI]` | Parameter | Gets the value from DI. The parameter is not an argument. |

### Types

| Type | Function |
| --- | --- |
| `DeepseaRequest(JsonNode Query, DeepseaVariables? Variables)` | A request |
| `DeepseaResult(object? Data, IReadOnlyList<DeepseaError> Errors)` | A response |
| `DeepseaError(string Code, string Message, IReadOnlyList<object>? Path)` | An error. See [Find the location of an error](06-operate.md#find-the-location-of-an-error). |
| `DeepseaException(code, message, path?)` | Throw it to return an error for a field |
| `DeepseaVariables` | A `Dictionary<string, JsonNode?>` of variables |
| `IResolverContext` | The context in a resolver: `Path`, `Arguments`, `GetFields()`, `Items`, `Variables`, `ServiceProvider`, `CancellationToken` |
| `IMiddlewareContext` | The context in a middleware: `IResolverContext`, `Member`, `Target`, `AddError()`, `WithArguments()` |
| `DirectiveContext` | The data of a directive: `Name`, `Argument`, `Context` (`IResolverContext`), `Member`, `Target` |
| `IDeepseaMiddleware` | A middleware: `Order`, `Scope` (default `MiddlewareScope.All`), `Stage` (default `MiddlewareStage.Outer`), `InvokeAsync(context, next)` |
| `MiddlewareScope` | The kinds of fields for which a middleware runs: `Root`, `Property`, `Extension`, `Batch`, and the combinations `Fields`, `Resolvers`, `All` |
| `MiddlewareStage` | The position of a middleware: `Outer` (around the directives and the field gates) or `Inner` (around the resolver) |
| `IFieldGate` | A field gate: `Order`, `AppliesTo(member)` (optional), `EvaluateAsync(context, ct)` |
| `FieldGateContext` | The value for a field gate: `Member`, `Parent`, `Value`, `Path`, `Alias`, `RequestContext` |
| `FieldGateResult` | The decision of a field gate: `Allow`, `Replace`, or `Deny` (default) |
| `IRequiresFieldGate` | For an attribute that has no effect without its field gate: `GateType`. See [An attribute that needs a gate](05-use-middleware.md#an-attribute-that-needs-a-gate). |
| `IDeepseaDirective` | The part that all the directives have: `Name`, and the optional `Usages`, `Validate(argument)`, and `ValidateField(context)`. Implement one of the next three interfaces. See [Directive kinds](04-use-directives.md#directive-kinds). |
| `ITransformDirective` | A directive that changes the value: `TransformAsync(value, dctx)`, and the optional `Traits` and `GetResultType(context)` |
| `IInstructDirective` | A directive that works with the call: `HandleAsync(dctx, next)`, and the optional `Traits` |
| `IPlanDirective` | A directive that changes the selected fields: `Select(context)`. See [Select fields with a directive](04-use-directives.md#select-fields-with-a-directive). |
| `DirectiveSelection` | The result of `Select`: `Keep`, `Skip`, `Replace(fields)`, or `Error(message)` |
| `DirectiveSelectionContext` | The place of the directive in the query: `Argument`, `Name`, `Member`, `ItemType`, `ItemFields`, `HasFields`, `HasKey`, `ParentSelection`, `ParentType`, `Level` |
| `DirectiveUsage` | One way to write a directive, for the introspection: `Value` or `ValueType`, and `ResultType`. See [Describe the directive](04-use-directives.md#describe-the-directive). |
| `DirectiveTraits` | What a directive is: `None` (default) or `Pure`. See [Batch fields in nested lists](04-use-directives.md#batch-fields-in-nested-lists). |
| `DirectiveValidationContext` | The data to check a field: `Argument`, `Member`, `FieldType` |
| `IMaskStrategy` | A mask: `EmailMaskStrategy`, `PhoneMaskStrategy`, `PatternMaskStrategy` |
| `MaskPattern` | A pattern with `*` and `?`: `Mask(value)`, `Validate(text)`. See [Write a pattern](04-use-directives.md#write-a-pattern). |

### `Deepsea.Applications.PiiGates`

These types are in the package and the namespace `Deepsea.Applications.PiiGates`.

| Type | Function |
| --- | --- |
| `PiiFieldGate` | The field gate for personal data. It needs an `IPiiPolicy` in DI. See [Protect personal data with PiiGates](11-pii-gates.md). |
| `[PiiField(strategy)]` | Marks a field with personal data: `Strategy`, `Permission`, `RedactedValue` |
| `IPiiPolicy` | Your policy: `AppliesTo(member)` (optional), `EvaluateAsync(context, metadata, ct)` |
| `PiiDecision` | The decision of the policy: `Allow`, `Mask`, `Redact`, or `Deny` (default) |

### `Deepsea.Applications.PhiGates`

These types are in the package and the namespace `Deepsea.Applications.PhiGates`.
See [Protect the fields of a file with PhiGates](12-phi-gates.md).

| Type | Function |
| --- | --- |
| `PhiFieldGate` | The field gate for the fields of a `PhiFieldMap`. It needs a `PhiFieldMap` and an `IPhiAccessPolicy` in DI. |
| `PhiFieldMap` | The fields and their patterns: `Parse(json)`, `Validate(schema)` |
| `IPhiAccessPolicy` | Your policy: `CanReadAsync(context, ct)` returns `true` to show the real value |

### Read a result as `dynamic`

The package `Deepsea.Extensions.Dynamic` adds `ExecuteDynamicAsync` to `DeepseaRuntime`. The `Data` of the result is a C# `dynamic` object.
Use it for tests and scripts. The compiler does not check the names.

```csharp
using Deepsea.Extensions.Dynamic;

var (data, errors) = await runtime.ExecuteDynamicAsync("""
{
  "movie/byId => movie": {
    "()": { "id": 1 },
    "title": true
  }
}
""");

string title = data!.movie.title;
```

## C# types and JSON

Deepsea supplies the values, and `System.Text.Json` writes the response. So a field needs a type that the two know.
The tables are for the default options. Your `cfg.JsonOptions` can change the JSON.

A client writes `true` for a scalar, and for a list or a dictionary of scalars. It must select the fields of all the other types.

### Scalars

You can use these types for a field and for an argument.

| C# | Name in the schema | JSON |
| --- | --- | --- |
| `bool` | `Boolean` | `true` |
| `int` | `Int` | `1` |
| `byte`, `sbyte` | `Byte`, `SByte` | `1` |
| `short`, `ushort` | `Int16`, `UInt16` | `1` |
| `uint` | `UInt32` | `1` |
| `long`, `ulong` | `Int64`, `UInt64` | `9223372036854775807` |
| `float`, `double` | `Single`, `Double` | `1.5` |
| `decimal` | `Decimal` | `1.50` |
| `string`, `char` | `String`, `Char` | `"a"` |
| `Guid` | `Guid` | `"00000000-0000-0000-0000-000000000000"` |
| `DateTime` | `DateTime` | `"2020-10-20T09:05:00Z"` |
| `DateTimeOffset` | `DateTimeOffset` | `"2020-10-20T09:05:00+07:00"` |
| `DateOnly` | `DateOnly` | `"2020-10-20"` |
| `TimeOnly` | `TimeOnly` | `"09:05:00"` |
| `TimeSpan` | `TimeSpan` | `"01:00:00"` |
| `byte[]` | `Bytes` | `"AQI="` (base64) |
| `JsonNode`, `JsonValue`, `JsonElement`, `JsonDocument` | `Json` | Any JSON. See [JSON values](#json-values). |
| An `enum` | Its full name | `1`, or `"Monday"` with a `JsonStringEnumConverter` |
| `int?` | `Int?` | `1` or `null` |

> [!NOTE]
> JavaScript cannot keep each `long`. It reads `9007199254740993` as `9007199254740992`.
> For a large number, select the field with `"@convert": "text"`, or map `long` to `string` for all the fields.

### Lists and dictionaries

| C# | Name in the schema | JSON | As an argument |
| --- | --- | --- | --- |
| `int[]`, `List<int>`, `IReadOnlyList<int>`, `HashSet<int>`, `ImmutableArray<int>` | `[Int]` | `[1]` | Yes |
| `int[][]` | `[[Int]?]` | `[[1]]` | Yes |
| `FrozenSet<int>` | `[Int]` | `[1]` | No (`DESERIALIZATION_ERROR`) |
| `Dictionary<string, int>`, `ImmutableDictionary<string, int>` | `{Int}` | `{ "a": 1 }` | Yes |

A client cannot select fields in the values of a dictionary, or in a list of lists. So `Dictionary<string, Movie>` and `List<List<Movie>>`
give `UNPROJECTED_NON_SCALAR`. Return a list of a class or a record.

### Objects

| C# | Result |
| --- | --- |
| Your class, record, struct, or interface | An object. The client selects its fields. |
| `object` | The client writes `true`. If the value is an object with fields, the client gets `UNPROJECTED_NON_SCALAR`. As an argument, it is a `JsonElement`. |
| `ExpandoObject`, `Dictionary<string, object>` | The same as `object`, for each of the values |
| A `union` of C# 15 | The value in the union. See [Use the unions of C# 15](03-define-the-schema.md#use-the-unions-of-c-15). |
| A tuple, an anonymous type | `UNPROJECTED_NON_SCALAR`. Return a record. |

### JSON values

| C# | Name in the schema | JSON |
| --- | --- | --- |
| `JsonNode`, `JsonValue`, `JsonElement`, `JsonDocument` | `Json` | Any JSON |
| `JsonObject` | `{Json?}` | `{ "a": 1, "b": { "c": true } }` |
| `JsonArray` | `[Json?]` | `[1, "a", { "b": 2 }]` |

- You can use these types for a field and for an argument.
- The schema does not know the fields of the value. So the client gets the full value with `true`. If the client selects fields in it, it gets `FIELD_NOT_FOUND`.
- If the application has a field gate, the client also gets the full value. A gate can protect the field, but not a part of the JSON.

For example, a form has its configuration in a text column of the database. This extension field gives it as JSON, and not as a text:

```csharp
public class FormTemplate
{
    public int Id { get; set; }
    public string JsonData { get; set; } = "{}";
}

schema.Register<FormTemplate>("jsonData", (FormTemplate form) => JsonNode.Parse(form.JsonData));
```

**Request**

```json
{
  "formTemplate": {
    "byId": {
      "()": {
        "id": 1
      },
      "id": true,
      "jsonData": true
    }
  }
}
```

**Result**

```json
{
  "data": {
    "formTemplate": {
      "byId": {
        "id": 1,
        "jsonData": {
          "theme": "dark",
          "columns": 2
        }
      }
    }
  },
  "errors": []
}
```

> [!WARNING]
> Do not change an object with protected or hidden fields to JSON, for example with `JsonSerializer.SerializeToNode(patient)`.
> Deepsea does not know the fields in the JSON, so the client gets all of them.

### Types with a built-in map

In the schema, these types are one of the [scalars](#scalars). You can use them for a field and for an argument.

| C# | Name in the schema | JSON |
| --- | --- | --- |
| `Uri` | `String` | `"https://example.com/a"` |
| `Version` | `String` | `"1.2"` |
| `IPAddress` | `String` | `"127.0.0.1"` |
| `Rune`, `StringBuilder` | `String` | `"a"` |
| `BigInteger`, `Int128`, `UInt128` | `String`, because JavaScript cannot keep these numbers | `"5"` |
| `Half` | `Single` | `1.5` |
| `nint`, `nuint` | `Int64`, `UInt64` | `1` |
| `Memory<byte>`, `ReadOnlyMemory<byte>` | `Bytes` | `"AQI="` (base64) |

To change a built-in map, or to add a map for your own type, see [Map a type](03-define-the-schema.md#map-a-type).

### Types that you must change

| C# | Problem |
| --- | --- |
| `Span<T>`, `ReadOnlySpan<T>`, a `ref` value, a pointer | The application does not start. A map is not possible. |
| `int[,]`, `Stream`, `Type`, a delegate | The application does not start, because JSON cannot contain the value. A map is possible. |
| A list of itself (`class Node : IEnumerable<Node>`), for example `JToken` and `JObject` of Newtonsoft.Json | The application does not start, because the schema cannot describe the items. For JSON, use `JsonNode`. A map is possible. |
| `double.NaN` and the infinities | The JSON serializer throws an exception when it writes the response. **The client gets no data**, also not for the other fields. |
| `(int, string)`, `Vector2` | The client gets `UNPROJECTED_NON_SCALAR`, and has no fields to select. Their values are fields of C#, and Deepsea reads only properties. |

These are the solutions:

| Solution | Use it if |
| --- | --- |
| [Map the type](03-define-the-schema.md#map-a-type) | Many fields have this type |
| Change the type of the property. For example, use a record and not a tuple. | The class is yours |
| Add an extension field that casts the value | Only one field needs a different type |
| `[Member(ignore: true)]` or [`Ignore`](03-define-the-schema.md#use-a-class-that-you-cannot-change) | The client does not need the value |

This extension field has the name of a hidden property:

```csharp
public class Report
{
    [Member(ignore: true)]
    public ReadOnlySpan<byte> Data => [1, 2];
}

schema.Register<Report>("data", (Report r) => r.Data.ToArray());
```

```json
{
  "report/last": {
    "data": "AQI="
  }
}
```

- Hide a `Span<T>` with `ignore`. If not, the application does not start, also if there is an extension field.

### Do not use a directive to correct a type

`@convert` cannot help with the types in the last section. These are the reasons:

- The planner examines the type of the field before the query runs. It accepts `@convert` only for a scalar.
- The client writes the directive. If the client forgets it, the problem comes back.

Use `@convert` and `@format` only if the type is correct, but the client wants a different notation: a `long` as text, or a date as `20/10/2020`.

## Error codes

The codes are in `DeepseaErrorCodes`.

| Code | When | Cause | Result |
| --- | --- | --- | --- |
| `INVALID_QUERY` | Plan or run | The query is not a JSON object, or has the same key two times at the root (full query stops). The root has `"()"` or a directive (full query stops). An object in the query has the same key two times, a directive is not valid or cannot use the type of the field, `"()"` is not an object, or the value of a field is not `true`, an object, or a directive (field is `null`). An alias is not valid (field is not in the result). Two fields use the same key in the result, or `"name=>"` has other fields next to it (the object is `null`). `@store` is in a list, two fields store the same name, or a text with `$store$` is not correct (field is `null`). `"...name"` is on a value that is not an object (it adds nothing to the result). | See the cause |
| `MEMBER_NOT_FOUND` | Plan | The root path, or the name of a group, does not exist. | Field is not in the result |
| `FIELD_NOT_FOUND` | Plan | The field does not exist on the type. Or the query does not select the field in `"$store$.name.field"` (then the value is `null`). | Field is not in the result. If all the selected fields are bad, the object is `null`. |
| `MISSING_ARGUMENT` | Plan or run | A required argument is not in `"()"`, or its value is `null`. Or a name in `"$store$.name.field"` is `null` and has no `?`. | Field is `null` |
| `UNKNOWN_ARGUMENT` | Plan | `"()"` has an argument that the member does not have. | Field is `null` |
| `DESERIALIZATION_ERROR` | Plan or run | Deepsea cannot convert the value to the parameter type, an object in the argument has a field that the server does not read, or the constructor of the type threw an exception that is not `DeepseaException`. The message has the place of the error, for example `the value of 'filter.year'`. | Field is `null` |
| `VARIABLE_NOT_FOUND` | Plan | `"$name"` is not in `variables`. | Field is `null` |
| `UNKNOWN_DIRECTIVE` | Plan | The directive is not registered. | Field is `null` |
| `INVALID_FRAGMENT` | Plan | The name in `"...Name"` is not a field and not a type of the union, or it is the two of them. | Fragment is ignored |
| `DEPENDS_NOT_FOUND` | Plan | The field in `@depends` is not in the query at the same level. | Field is `null` |
| `DEPENDENCY_FAILED` | Plan or run | A field in `@depends`, or a field that gives a value for `$store$`, failed, for example because it does not exist in the schema. | Field is `null`, and Deepsea does not run it |
| `STORE_NOT_FOUND` | Plan | No field of the query has `@store` with the name in `"$store$.name"`. | Field is `null` |
| `CIRCULAR_DEPENDENCY` | Plan | Fields depend on each other, or on themselves, with `@depends` or `$store$`. | Fields are `null` |
| `MAX_DEPTH_EXCEEDED` | Plan | The query is deeper than `MaxDepth`. | Full query stops |
| `UNPROJECTED_NON_SCALAR` | Plan or run | The client did not select fields, for example `"actors": true`, and the value is not a [scalar](#scalars), or a list or a dictionary of scalars. | Field is `null` |
| `FIELD_DENIED` | Run | A field gate denied the value, and did not give its own code. | Field is `null` |
| `FORBIDDEN` | Run | The policy of `PiiFieldGate` denied the value, and did not give its own code. | Field is `null` |
| `INTERNAL_ERROR` | Run | A resolver, directive, or middleware threw an exception that is not `DeepseaException`, or a field gate threw an exception. | Field is `null` |

You can also use your own codes in `DeepseaException` and in middleware, for example `NOT_FOUND`.

## Glossary

These terms have one meaning in the docs.

| Term | Meaning |
| --- | --- |
| Argument | A value in `"()"` that the client sends to a member |
| Batch field | A field that Deepsea calls one time for many parents, also from many lists. It prevents the N+1 problem. |
| Client | The application that sends the query |
| Directive | A key that starts with `@`. It changes how Deepsea gets or returns a field. |
| Extension field | A field that you add to a type with `Register<T>(name, delegate)` |
| Field | A member of a type that a client can select |
| Return | Give the value of one field in place of the object, with `"name=>"` |
| Spread | Put the fields of an object into its parent, with `"...name"` |
| Fragment | A `"...Type"` key that selects the fields of one type in a union |
| Group | An object in the result that has no resolver, for example `"info/": { ... }` or `"movie": { ... }` |
| Level | The order in which sibling fields run. `@depends` and `$store$` set it. |
| Member | A method or a property in the schema |
| Middleware | Code that runs around each resolver call |
| Parameter | A parameter of a C# method |
| Partial result | A response that has data and errors |
| Plan | The tree that Deepsea makes from the query before it runs the query |
| Projection | The fields that the client selects |
| Query | The JSON object that the client sends |
| Resolver | The C# method, property, or delegate that gives the value of a member |
| `path` | The location of a field in the query and in its result, with the aliases, for example `["films", 0, "title"]` |
| Root path | A member that a query can call at the top level, for example `movie/byId` |
| Scalar | A value without fields: a number, a text, a date, a Boolean, an enum, or JSON. The client selects it with `true`. See [Scalars](#scalars). |
| Schema | The list of root paths, types, and fields |
| Sibling | A field at the same level in the same object |
| Union | A field that can return different types |
| Variable | A value in `variables` that the query refers to with `"$name"` |

## FAQ

### Can I use Deepsea with Entity Framework Core?

Yes. Use the `DbContext` in your services as usual.
Sibling fields run in parallel, and `DbContext` is not thread-safe.
Use `IDbContextFactory<T>`, or set `MaxConcurrentTasks = 1`.
See [Improve performance](06-operate.md#improve-performance).

### Why is my field not in the schema?

Examine these causes:

- The member has `[Member(ignore: true)]`, or `Ignore` hides it.
- The member is static and does not have `[Member]`.
- The type is in a `System.*` namespace. Deepsea does not read the fields of .NET types.
- The class does not have `[Root]`, and you did not call `Register<T>()`.

### Why does a field return `null` without an error?

- The resolver returned `null`. For example, `byId` did not find the item.
- A batch resolver did not return a value for that item in the dictionary.

### Why does Deepsea call a batch field more than one time?

See [When Deepsea makes more than one call](03-define-the-schema.md#when-deepsea-makes-more-than-one-call).

### Why does my query return `"data": null`?

The full query stopped. Examine `errors`:

- `INVALID_QUERY`: the query is not a JSON object, or it has the same key two times at the root.
  Or the root has `"()"`, a directive, or a field with `=>` next to other fields.
  Or two fields at the root use the same key in the result.
- `MAX_DEPTH_EXCEEDED`: the query is too deep.

### Why do I get `INTERNAL_ERROR`?

A resolver, a directive, or a middleware threw an exception that is not `DeepseaException`.
Only that field is `null`. Set `ErrorDetails = true` in development to see the exception message.

### Why do I get `UNKNOWN_DIRECTIVE`?

The directive is not registered. Examine these causes:

- You did not call `RegisterBuiltInDirectives()` or `RegisterDirective(...)`.
- The name is not correct. The `Name` property does not have `@`.

### Can I send a mutation?

Yes. A mutation is a normal method, for example `movie/create`.
Fields run in parallel, also if they change data. Use `@depends` if a different field must run after it.
See [Fields that change data](04-use-directives.md#fields-that-change-data) and [Create, then read](07-recipes.md#create-then-read).

### Can I use Deepsea without ASP.NET Core?

Yes. See [Use Deepsea without a web host](01-get-started.md#use-deepsea-without-a-web-host).
