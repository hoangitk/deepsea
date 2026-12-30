# Define the schema

This section tells you how to expose your C# code to clients.
The *schema* is the list of root paths, types, and fields that clients can query.

Deepsea makes the schema from your code with reflection.
You do not write a schema file.

## Contents

- [How Deepsea reads your code](#how-deepsea-reads-your-code)
- [Register services](#register-services)
- [Use base types and interfaces](#use-base-types-and-interfaces)
- [Map a type](#map-a-type)
- [Hide a member](#hide-a-member)
- [Use a class that you cannot change](#use-a-class-that-you-cannot-change)
- [Get values from DI](#get-values-from-di)
- [Add a field to a type](#add-a-field-to-a-type)
- [Load data in batches](#load-data-in-batches)
- [Read the selected fields](#read-the-selected-fields)
- [Use the request context](#use-the-request-context)
- [Register unions](#register-unions)
- [Read the schema](#read-the-schema)

## How Deepsea reads your code

| C# code | Schema |
| --- | --- |
| A service class | A root prefix, for example `movie` |
| A public method of the service | A root path, for example `movie/byId` |
| A parameter of the method | An argument in `"()"` |
| The return type of the method | A type, for example `Movie` |
| A public property of the type | A field, for example `title` |

Deepsea finds the return types automatically, also the nested types.
You register only the services.

From a type that Deepsea finds, a client can use only the properties. For example, `Order.Delete()` is not a root path.
A method of such a type becomes a root path only if you put `[Member]` on it, or register the class.

In a service, Deepsea does not add `Dispose`, `DisposeAsync`, and the overrides of the methods of `object`, for example `ToString`.
To add one of them, put `[Member]` on it.

A path has `/` between its names, the same as the route of an API: `movie/byId`. Use the same path in C#, in a query, and in the file of `PhiGates`.

- A dot in a path stops the start of the application, so that `Register("movie.byId", ...)` is not a field with the name `movie.byId`.
- Only a root path can have `/`. The name of a field cannot have it.

## Register services

There are three ways to register a service.

### Use the `[Root]` attribute

This is the recommended way.

```csharp
[Root("movie")]
public class MovieService(Db db)
{
    [Member("byId")]
    public Task<Movie?> ByIdAsync(int id, CancellationToken cancellationToken = default)
        => Task.FromResult(db.Movies.FirstOrDefault(m => m.Id == id));

    [Member("search")]
    public Task<IEnumerable<Movie>> SearchAsync(Filter? filter = default, CancellationToken cancellationToken = default)
        => ...;

    [Member("MovieFilter")]               // The type name in the schema
    public record Filter(string? Title = default);
}
```

```csharp
builder.Services.AddScoped<Db>();
builder.Services.AddDeepsea(cfg =>
{
    cfg.Assemblies = [typeof(MovieService).Assembly];
});
```

`AddDeepsea` finds each class with `[Root]` in `cfg.Assemblies`.
It registers the class in the schema and in the DI container.

### Use `Register<T>()` without attributes

Use this way for a class that you cannot change.

```csharp
builder.Services.AddScoped<BookService>();
builder.Services.AddDeepsea(cfg => { }, schema =>
{
    schema.Register<BookService>();            // bookService/byId
    schema.Register<LibraryService>("lib");    // lib/books
});
```

- Without a prefix, Deepsea uses the class name in camel case: `bookService`.
- Without `[Member]`, Deepsea uses the method name in camel case: `byId`.

> [!CAUTION]
> If you register a service with `Register<T>()`, you must also add the service to the DI container.
> `AddDeepsea` adds only the classes that have `[Root]`.

### Use a delegate

Use this way for a small member that does not need a service class.

```csharp
schema.Register("health/ping", () => "OK");
schema.Register("movie/latest", (Db db) => db.Movies.MaxBy(m => m.Year));
schema.Register("movie/byYears", (YearRange years, Db db) =>
    db.Movies.Where(m => m.Year >= years.From && m.Year <= years.To));

public record YearRange(int From, int To);
```

DI supplies `db`. The client sends `years`, because `YearRange` is not in the DI container.

**Query**

```json
{
  "movie/byYears": {
    "()": {
      "years": {
        "from": 2021,
        "to": 2023
      }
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
    "movie/byYears": [
      {
        "title": "Vĩnh Sinh",
        "year": 2022
      }
    ]
  },
  "errors": []
}
```

> [!CAUTION]
> Add your services to the DI container before you call `AddDeepsea`, or mark the parameter with [`[FromDI]`](#use-fromdi).
> If you do not, Deepsea shows the service as an argument, and a client can send a value for it.

### Names

| C# | Default name | With `[Member("...")]` |
| --- | --- | --- |
| `class MovieService` | `movieService` | `[Root("movie")]` gives `movie` |
| `ByIdAsync(int id)` | `byIdAsync` | `[Member("byId")]` gives `byId` |
| `record Filter` in the namespace `Shop.Models` | `Shop.Models.Filter` | `[Member("MovieFilter")]` gives `MovieFilter` |

The name of a type is always the full name of C#: the namespace, the outer class, and the class, for example `Shop.Models.Order.Line`.
A generic type also has its type arguments: `Shop.Models.Page<Shop.Models.Order>`.
So two types can have the same short name in different places. The simple types have short names: `Int`, `String`.

The introspection, `__typename`, the error messages, and the rules of `PhiFieldMap` for a type use this name. A query does not need it.

> [!NOTE]
> If you move a class to a different namespace, its name changes for the clients.
> If your clients use the name, or if you do not want to show your namespaces, set a name with `[Member("Order")]`.

### Return types

A method can return `T`, `Task<T>`, or `ValueTask<T>`.
If `T` is a collection (`IEnumerable<T>`, `List<T>`, or an array), the result is a JSON array.

A `null` item in a list stays `null` in the result. Deepsea does not call a resolver for that item.

Deepsea does not read the fields of an anonymous type (`new { ... }`), and a client gets `FIELD_NOT_FOUND`. Return a record or a class.

### List arguments

A parameter can be a list: `T[]`, `List<T>`, `IEnumerable<T>`, `IReadOnlyList<T>`, or `HashSet<T>`.

```csharp
[Member("byIds")]
public IEnumerable<Movie> ByIds(List<int> ids) => db.Movies.Where(m => ids.Contains(m.Id));
```

```json
{
  "movie/byIds": {
    "()": {
      "ids": [1, 2]
    },
    "title": true
  }
}
```

If `T` is a type in the DI container, the list is not an argument. Deepsea supplies all the registered services.

## Use base types and interfaces

A type also has the fields of its base types.

```csharp
public class Person
{
    public int Id { get; set; }
    public virtual string? Name { get; set; }
}

public class Doctor : Person
{
    public string? Department { get; set; }
}

schema.Register("doctor/first", () => new Doctor { Id = 1, Name = "John", Department = "ICU" });
```

**Query**

```json
{
  "doctor/first": {
    "id": true,
    "name": true,
    "department": true
  }
}
```

**Result**

```json
{
  "data": {
    "doctor/first": {
      "id": 1,
      "name": "John",
      "department": "ICU"
    }
  },
  "errors": []
}
```

Rules:

- The client selects the fields of `Person` and of `Doctor` in the same way.
- If a derived type declares a property again, the derived property replaces the base property.
  See [Replace a field in a derived type](#replace-a-field-in-a-derived-type).
- An extension field of `Person` is also a field of `Doctor`.
- If a field gives an interface, the client can select the properties of the interface.
- Deepsea does not add the properties of the framework types (`System.*` and `Microsoft.*`), for example `IdentityUser.PasswordHash`.
- Deepsea does not add the methods of a base class. Only the methods that a service declares are root paths.

A property or a method also gets the attributes of its other declarations.
Deepsea reads them in this order:

1. The property or the method
2. The parameter of a positional record
3. The base types
4. The interfaces

The nearest `[Member]` sets the name or hides the member. `Member.Attributes` has all the other attributes.

Deepsea throws an `InvalidOperationException` at startup if the attributes are not clear:

- The parameter and the property of a record have the same attribute with different values.
- The parameter of a record has an attribute, but the record has no public property with that name.
- Two interfaces give different `[Member]` attributes to a member, and the class does not have its own.

> [!WARNING]
> Deepsea also exposes the public properties of your base types and of the base types in other packages.
> Examine each base type before you return a derived type.

## Map a type

Each type in the schema is a *scalar*, or a type with fields. A client gets a scalar with `true`, and it selects the fields of the other types.
Deepsea has a table of [the .NET types that are scalars](08-reference.md#scalars).

`ScalarTypeMap` adds your own C# type to this table. The client sees only the scalar.
So you can change the type in C#, and the queries of the clients stay the same.

```csharp
public readonly record struct OrderId(long Value);

builder.Services.AddDeepsea(cfg =>
{
    cfg.Assemblies = [typeof(OrderService).Assembly];
    //                C#      schema
    cfg.ScalarTypeMap<OrderId, long>(id => id.Value, value => new OrderId(value));
});
```

- The first function changes the value of a field for the client.
- The second function changes an argument of the client to the C# type. It is optional.
  Without it, the application does not start if the type is in an argument.
- The type of the schema must be [a scalar](08-reference.md#scalars), for example `string`, `long`, `DateTime`, or `JsonNode`.

Some types have a map already, for example `Uri` and `BigInteger`. See [Types with a built-in map](08-reference.md#types-with-a-built-in-map).
Your map replaces the built-in map.

### Write a value as text

A type with two or more parts can be one text for the client. This is `Money` as `"$1.99"`:

```csharp
public record Money(char Symbol, decimal Price)
{
    public override string ToString() => string.Create(CultureInfo.InvariantCulture, $"{Symbol}{Price}");

    public static Money Parse(string text)
        => new(text[0], decimal.Parse(text.AsSpan(1), NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture));
}

public record Product(string Name, Money Price);

public class ProductFilter
{
    public Money? MaxPrice { get; set; }
}

cfg.ScalarTypeMap<Money, string>(money => money.ToString(), Money.Parse);
```

**Request**

```json
{
  "query": {
    "product/search": {
      "()": {
        "filter": {
          "maxPrice": "$max"
        }
      },
      "name": true,
      "price": true
    }
  },
  "variables": {
    "max": "$1.99"
  }
}
```

**Result**

```json
{
  "data": {
    "product/search": [
      {
        "name": "Pen",
        "price": "$1.99"
      }
    ]
  },
  "errors": []
}
```

- Use `CultureInfo.InvariantCulture`. If not, the text depends on the language of the server: `1.99` or `1,99`.
- If `Parse` throws an exception, the client gets `DESERIALIZATION_ERROR`: `Bad argument 'filter': the value of 'maxPrice' is not valid`.
  To write your own message, throw a `DeepseaException`.

> [!NOTE]
> A text that starts with `$` is a variable. So the client must put `"$1.99"` in `variables`, and not in the query.
> See [Use variables](02-write-queries.md#use-variables).

### Select text or an object

Without a map, `Money` is an object, in the result and in an argument:

```json
{
  "symbol": "$",
  "price": 1.99
}
```

| Use | If |
| --- | --- |
| Text, with a map | The client shows the value and does not calculate with it |
| An object, without a map | The client needs the parts, for example to sort the products by price |

Select one of the two for each type. Then the schema tells the client exactly what to send.

### Give a class as JSON

A client must select the fields of a class. For some classes, the client always needs the full value, for example the configuration of a form.
Map such a class to `JsonNode`:

```csharp
public record FormConfig(string Theme, int Columns);
public record Form(int Id, FormConfig Config);

var options = DeepseaSchema.DefaultJsonOptions;
cfg.ScalarTypeMap<FormConfig, JsonNode>(
    config => JsonSerializer.SerializeToNode(config, options)!,
    json => json.Deserialize<FormConfig>(options)!);
```

**Query**

```json
{
  "form/first": {
    "id": true,
    "config": true
  }
}
```

**Result**

```json
{
  "data": {
    "form/first": {
      "id": 1,
      "config": {
        "theme": "dark",
        "columns": 2
      }
    }
  },
  "errors": []
}
```

> [!WARNING]
> The client gets all the properties of the class, also the properties with `[Member(ignore: true)]`.
> The field gates examine the field, but not the contents of the JSON. Do not map a class with protected data to JSON.

### Accept text and an object

An argument can also have the two forms, for example `"1.75m"` and `{ "value": 1.75, "unit": "m" }`.
For this, write a `JsonConverter`, and not a map. In the result, the value is always an object.

```csharp
[JsonConverter(typeof(HeightConverter))]
public record Height(decimal Value, string Unit)
{
    public static Height Parse(string text)
    {
        var end = text.TakeWhile(c => char.IsAsciiDigit(c) || c == '.').Count();
        return new(decimal.Parse(text.AsSpan(0, end), NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture), text[end..]);
    }
}

public class HeightConverter : JsonConverter<Height>
{
    // Height has this converter, so the converter needs a different type to read the object
    private sealed record HeightObject(decimal Value, string Unit);

    public override Height Read(ref Utf8JsonReader reader, Type type, JsonSerializerOptions options)
    {
        if (reader.TokenType == JsonTokenType.String)
            return Height.Parse(reader.GetString()!);

        var height = JsonSerializer.Deserialize<HeightObject>(ref reader, options)!;
        return new(height.Value, height.Unit);
    }

    public override void Write(Utf8JsonWriter writer, Height height, JsonSerializerOptions options)
        => JsonSerializer.Serialize(writer, new HeightObject(height.Value, height.Unit), options);
}
```

> [!NOTE]
> `Introspect()` cannot show what a converter accepts, so it does not have `Height` in `inputs`.
> Write the two forms in a `[Description]` on the parameter. See [Describe the schema](#describe-the-schema).

### Rules for maps

- The map is also for `OrderId?`, for the items of a list (`List<OrderId>` is `[Int64]`), and for the values of a dictionary.
- Deepsea uses the map directly after the resolver. So directives, field gates, middleware, and `@store` get the value of the schema.
- For a field of the type `object`, Deepsea uses the map of the real type of the value.
- A map does not use a different map. With a map for `long`, `OrderId` stays a `long`.
- A map replaces a converter in `cfg.JsonOptions` for the same type.
- A map is for all the fields with this type. If only one field needs a different type, [add a field to the type](#add-a-field-to-a-type).
- If a class has a field with `[PiiField]`, you cannot map the class, because the protection would have no effect.
  Put the attribute on the fields that have this type.

## Hide a member

To remove a method or a property from the schema, use `[Member(ignore: true)]`.

```csharp
public record Movie(int Id, string? Title, int? Year)
{
    [Member(ignore: true)]
    public string? InternalCode { get; set; }
}

public record Actor(int Id, string Name, [Member(ignore: true)] int? GenderID);
```

- If a client selects a hidden field, the client gets `FIELD_NOT_FOUND`.
- If a client sends a hidden field in an argument, the client gets `DESERIALIZATION_ERROR`. The message is the same as for a field that does not exist.
- C# cannot make an argument without a `required` property. So a client can send this property, also if it is hidden.
  Do not hide such a property. Use a different type for the argument.

> [!WARNING]
> If a class has its own `[JsonConverter]`, or `cfg.JsonOptions` has a converter for it, the converter reads the JSON of the argument.
> Then Deepsea does not know the fields, and `[Member(ignore: true)]` has no effect on the argument.
> The converter must reject the hidden fields.

> [!WARNING]
> Deepsea exposes each public property of a returned type.
> Do not return an entity that has secret data, for example a password hash.
> Hide the property, or return a different type.

## Use a class that you cannot change

A service or a model can be in a different library. Then you cannot write `[Member(ignore: true)]` on its members.

```csharp
public class OldService
{
    public OldModel ById(int id) => new() { Id = id };
    public void DeleteAll() { }
}

public class OldModel
{
    public int Id { get; set; }
    public string Secret { get; set; } = "secret";
}
```

### Hide its members

Use `Ignore` with the C# names of the methods and the properties:

```csharp
builder.Services.AddDeepsea(
    cfg => cfg.Ignore<OldModel>(nameof(OldModel.Secret)),
    schema => schema
        .Ignore<OldService>(nameof(OldService.DeleteAll))
        .Register<OldService>("old"));
```

- `cfg.Ignore` and `schema.Ignore` do the same. For a class that Deepsea finds in `cfg.Assemblies`, use `cfg.Ignore`.
- The effect is the same as with `[Member(ignore: true)]`: a query cannot read the member, and an argument cannot have it. The derived classes also hide it.
- `Ignore` is stronger than a different `[Member]` on the same member.
- If a method has overloads, `Ignore` hides all of them.

These errors stop the start of the application:

| Error | Solution |
| --- | --- |
| The class has no public member with this name | Correct the name. The property names are the names in C# (`Secret`), not in the schema (`secret`). |
| The member is from a base class or an interface | Use `Ignore` for the type in the message. If not, a client can read the member from the base class. |
| The schema already has the class | Call `Ignore` before `Register` |

### Show only some of its methods

`Ignore` shows all the methods but the hidden ones. If a new version of the library adds a public method, the clients can call it.
For a service of a different library, it is safer to write the methods that the clients can call:

```csharp
schema.Register("old/byId", ([FromDI] OldService old, int id) => old.ById(id));
```

You can also register an interface. Then only the methods of the interface are root paths:

```csharp
public interface IOldQueries
{
    OldModel ById(int id);
}

public class OldServiceAdapter : OldService, IOldQueries;

builder.Services.AddScoped<IOldQueries, OldServiceAdapter>();

schema.Register<IOldQueries>("old");
```

The two ways do not hide the properties of the returned objects. For `OldModel.Secret`, you must use `Ignore`, or return a different type.

## Get values from DI

A method can have parameters that the client does not send.
Deepsea supplies these values. It examines each parameter in this order:

| Order | Parameter | Value |
| --- | --- | --- |
| 1 | `CancellationToken` | The token of the request |
| 2 | `IResolverContext` | The context of the call. See [Use the request context](#use-the-request-context). |
| 3 | The parent type (in an extension field) | The parent object |
| 4 | A name in `"()"` | The argument from the client |
| 5 | A type in the DI container | The service from DI |
| 6 | A parameter with a default value | The default value |
| 7 | A nullable parameter, for example `MovieFilter? filter` | `null` |

If Deepsea cannot find a value for a parameter, the client gets `MISSING_ARGUMENT`.
The planner finds this error before a resolver runs, also for a class such as `MovieFilter`.

### Use `[FromDI]`

Deepsea does not show DI services as arguments if they are in the DI container when you call `AddDeepsea`.
If you register a service after `AddDeepsea`, mark the parameter with `[FromDI]`.

```csharp
[Member("now")]
public string Now([FromDI] Clock clock) => clock.Today.ToString("yyyy-MM-dd");
```

With `[FromDI]`, the parameter is not an argument.
If a client sends it in `"()"`, the client gets `UNKNOWN_ARGUMENT`.

> [!WARNING]
> Without `[FromDI]`, a class parameter that is not in DI at startup is an argument.
> This is also true for a list of a class, for example `IEnumerable<Plugin>`.
> A client can then send its value. Use `[FromDI]` for each service parameter that the client must not control.

> [!NOTE]
> Do not change an argument that is an object. All the items of a list get the same argument object, so the next item would see the change.

## Add a field to a type

You can add a field to a type without a change to the type.
This is useful to join data from a different table or service.

```csharp
builder.Services.AddDeepsea(cfg => { ... }, schema =>
{
    // Movie.actors
    schema.Register<Movie>("actors", (Movie movie, Db db) =>
        (from a in db.Actors
         from am in db.ActorMovies
         where a.Id == am.ActorId && am.MovieId == movie.Id
         select a).ToList());
});
```

- The first type argument (`Movie`) is the type that gets the field.
- The `Movie movie` parameter gets the parent object.
- The other parameters come from DI or from `"()"`.

Clients use the field as a normal field:

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "actors": {
      "name": true
    }
  }
}
```

### Replace a field in a derived type

A derived type can have its own field with the same name. It replaces the field of the base type, as `override` does in C#.

```csharp
schema.Register<OrderItem>("label", (OrderItem o) => $"Order {o.OrderCode}");
schema.Register<LabOrder>("label", (LabOrder o) => $"Lab {o.SpecimenType}");
```

**Query**

```json
{
  "order/search": {
    "label": true
  }
}
```

**Result**

```json
{
  "data": {
    "order/search": [
      {
        "label": "Lab Blood"
      },
      {
        "label": "Order IMG001"
      },
      {
        "label": "Order PROC001"
      }
    ]
  },
  "errors": []
}
```

The client does not need to know which type has its own field.
The result is the same if the query also selects `label` in the fragment `"...Lab"`.

Rules:

- Deepsea uses the type of the object, not the return type of the resolver.
- An extension field replaces the properties with the same name, also the properties of the derived types.
  So a derived type with an `override` property does not show a value that your extension field hides.
- If there is no extension field, the property of the nearest type is used, also if it is a `new` property.
- An extension field of an interface replaces the property in the classes, but it does not add a field to them.
- The new field also has the attributes of the field that it replaces, for example `[PiiField]`.
- A batch field can replace a normal field, and a normal field can replace a batch field.

The two fields must have the same parameters. The return type must be the same, or a derived type.
If not, Deepsea throws an `InvalidOperationException` at startup. Then use a different name.

> [!NOTE]
> Two properties can have different types, for example `int Size` and `new string Size`. Deepsea cannot use one in place of the other.
> The base type keeps its own property. If a query selects the two properties with the same key, the client gets `INVALID_QUERY`.

## Load data in batches

### Problem

An extension field runs one time for each parent object.
If a query gets 100 movies with their actors, Deepsea calls the `actors` resolver 100 times.
If each call reads the database, you have 100 database queries.
This is the *N+1 problem*.

### Solution

Use a *batch field*. Deepsea calls a batch field one time for all the parent objects, also if they are in many lists.
The resolver gets all the parent objects and returns a dictionary.

1. Write a resolver that has an `IEnumerable<T>` parameter for the parents.
2. Return a `Dictionary<T, TValue>`. The key is the parent object.
3. Register the resolver with `DeepseaMemberType.Batch`.

```csharp
// Actor.gender, as a batch field
schema.Register<Actor>("gender", (IEnumerable<Actor> actors, Db db) =>
{
    var ids = actors.Select(a => a.GenderID).OfType<int>().ToHashSet();
    var genders = db.Genders                    // One database query for all the actors
        .Where(g => ids.Contains(g.Id))
        .ToDictionary(g => g.Id);

    return actors.ToDictionary(
        a => a,
        a => a.GenderID is int id && genders.TryGetValue(id, out var g) ? g : null);
}, DeepseaMemberType.Batch);
```

You can also write a batch field in a service class. Set `BatchType` to the parent type:

```csharp
[Root("author")]
public sealed class AuthorService(Db db)
{
    // Movie.authors, as a batch field
    [Member("authors", BatchType = typeof(Movie))]
    public ValueTask<Dictionary<Movie, Author[]>> BatchAuthors(
        IEnumerable<Movie> movies,
        Filter? filter = default,
        CancellationToken cancellationToken = default)
    {
        var movieIds = movies.Select(m => m.Id).ToHashSet();
        var rows = (from a in db.Authors
                    from am in db.AuthorMovies
                    where a.Id == am.AuthorId && movieIds.Contains(am.MovieId ?? 0)
                    select new { am.MovieId, Author = a }).ToArray();

        return ValueTask.FromResult(movies.ToDictionary(
            m => m,
            m => rows.Where(r => r.MovieId == m.Id).Select(r => r.Author).ToArray()));
    }
}
```

The client does not see a difference. A batch field can also have arguments (`filter`).

### Result

For the query `movie/search { actors { name } }` with 2 movies:

| Field type | Calls to the resolver |
| --- | --- |
| Normal (`Movie.actors`) | 2 (one for each movie) |
| Batch (`Movie.authors`) | 1 (one for the list) |

> [!CAUTION]
> The dictionary must use the same objects that the resolver received as keys.
> If a key is not in the dictionary, the value for that item is `null`.

### Batch fields in a list in a list

The parent objects can be in many lists. Here, each movie has its own list of actors:

```json
{
  "movie/search": {
    "actors": {
      "name": true,
      "gender": {
        "name": true
      }
    }
  }
}
```

Deepsea first gets the actors of all the movies. Then it calls `gender` one time for all of them.
An actor in two movies is in the list one time.
This also applies to a batch field in a nested object, in a fragment, or in the value of a different batch field.

### When Deepsea makes more than one call

| Case | Calls | Why |
| --- | --- | --- |
| A field in the nested list or object, or next to the batch field in a group (`"info/"`), uses `@depends` or a custom directive that is not `Pure` | One for each parent of the nested list or object | These fields can share a value for one parent. Deepsea completes one parent before it starts the next one. See [Batch fields in nested lists](04-use-directives.md#batch-fields-in-nested-lists). |
| The query selects the batch field in two places, for example under two root paths or with two aliases | One for each place | Each place can have different arguments and directives. |
| Two objects are equal but not the same, because your `Equals` method compares only some of the fields | One more for the second object | The dictionary can have only one value for equal keys. A `record` with the default `Equals` does not have this problem. |
| An item has a derived type with more attributes on the field, for example `[PiiField]` | One more for this type | The middleware must see the attributes of the type. |
| An item has a derived type with its own batch field | One more for this type | The derived type replaces the field. |

For example, `@depends` in this query causes one call to `gender` for each movie:

```json
{
  "movie/search": {
    "actors": {
      "name": true,
      "gender": {
        "@depends": "name",
        "name": true
      }
    }
  }
}
```

The result is the same. Only the number of calls is different.
The other built-in directives do not cause more calls.

If you put `@depends` next to `actors`, on a field of the movie, there is still one call.
But `@depends` on `actors` itself causes one call for each movie.

### If the call fails

An error in the resolver is for all the items of the call. `errors` has one error, and its `path` does not have the positions in the lists:

```json
{
  "code": "INTERNAL_ERROR",
  "message": "An unexpected error occurred.",
  "path": ["movie/search", "actors", "gender"]
}
```

An error for only one item, for example from a field gate, has the full `path`: `["movie/search", 0, "actors", 1, "gender"]`.
If the item is in two lists, there is one error for each place.

## Read the selected fields

A resolver can read the fields that the client selected.
Use this to read only the necessary columns from the database.

Add an `IResolverContext` parameter. Then call `GetFields()`.

```csharp
[Member("books")]
public IEnumerable<Book> Books(int take, IResolverContext ctx)
{
    foreach (var f in ctx.GetFields())
        Console.WriteLine($"{f.MemberName} / {f.Field} / {f.Alias}");

    return db.Books.Take(take);
}
```

For the query `{ "lib/books": { "()": { "take": 1 }, "title": true, "year => y": true } }`, the output is:

```text
Title / title / title
Year / year / y
```

| Property | Contents |
| --- | --- |
| `MemberName` | The name of the C# member |
| `Field` | The field name in the query |
| `Alias` | The key in the result |

Rules:

- The list has only the fields that Deepsea runs.
  It does not have fields with an error, or fields with `"@include": false`.
- If the field is a scalar, the client cannot select fields, so the list is empty.
- `GetFields()` also works in a batch resolver.

### Use the request context

`IResolverContext` has the call data and the request data:

| Property | Contents |
| --- | --- |
| `Path` | The location of the field in the query. See [Find the location of an error](06-operate.md#find-the-location-of-an-error). |
| `Arguments` | The arguments of the call (read-only) |
| `GetFields()` | The fields that the client selected and that Deepsea runs |
| `Items` | A dictionary that all the fields of the request share |
| `Variables` | The variables of the request |
| `ServiceProvider` | The DI scope of the request |
| `CancellationToken` | The token of the request |

Add an `IResolverContext` parameter to get it. The parameter is not an argument.

```csharp
schema.Register("user/save", (string name, IResolverContext ctx) =>
{
    ctx.Items["user"] = name;      // For the resolvers that run later
    return true;
});
schema.Register("user/hello", (IResolverContext ctx) =>
    ctx.Items.TryGetValue("user", out var name) ? $"Hello {name}" : "Hello");
```

The client must use `@depends`, so that `user/hello` runs after `user/save`.
If the client can send the value as an argument, use a normal parameter.
Then the client can also take the value from a different field. See [Use a result in a different field with @store](04-use-directives.md#use-a-result-in-a-different-field-with-store).

## Register unions

A union is a field that can return different types.
In C#, a union is a base type and its derived types.

1. Put `[Member]` with `unionTypes` on the base type.
2. Put `[Member]` with a name on each derived type.

```csharp
[Member(path: "Order", unionTypes: [typeof(LabOrder), typeof(ImagingOrder), typeof(ProcedureOrder)])]
public abstract record OrderItem(int Id, string OrderCode, DateTime RequestedOn, OrderType OrderType);

[Member(path: "Lab")]
public record LabOrder(int Id, string OrderCode, DateTime RequestedOn, string SpecimenType)
    : OrderItem(Id, OrderCode, RequestedOn, OrderType.Lab);

[Member(path: "Imaging")]
public record ImagingOrder(int Id, string OrderCode, DateTime RequestedOn, string Modality)
    : OrderItem(Id, OrderCode, RequestedOn, OrderType.Imaging);

[Member(path: "Procedure")]
public record ProcedureOrder(int Id, string OrderCode, DateTime RequestedOn, string ProcedureName)
    : OrderItem(Id, OrderCode, RequestedOn, OrderType.Procedure);
```

If you cannot change the types, use `RegisterUnion`:

```csharp
schema.RegisterUnion<OrderItem>(typeof(LabOrder), typeof(ImagingOrder), typeof(ProcedureOrder));
```

The name in a fragment is the short name of the class, or the name in `[Member("...")]`: `"...Lab"`.
`__typename` gives the [name of the type](#names), for example `Shop.Models.Lab`. If the class has `[Member("Lab")]`, the two names are `Lab`.

Two unions can use the same name for different types. The place in the query tells the union:

```json
{
  "shop/orders": {
    "...Lab": {
      "sample": true
    }
  },
  "clinic/orders": {
    "...Lab": {
      "doctor": true
    }
  }
}
```

Here, the first `Lab` is `Shop.Models.Lab`, and the second one is `Clinic.Models.Lab`. `__typename` gives these names.
In one union, each name must be different. If two types have the same name, `RegisterUnion` throws an exception.

The clients use the names `Lab`, `Imaging`, and `Procedure` in fragments: `"...Lab": { ... }`.
For the query syntax, see [Query a union](02-write-queries.md#query-a-union).

### Use the unions of C# 15

C# 15 (.NET 11) has the keyword `union`. Deepsea finds these unions, so you do not register them.
The package is for .NET 10, and an application for .NET 11 uses the same package.

```csharp
public record Cat(string Name, int Lives);
public record Dog(string Name, string Breed);
public union Pet(Cat, Dog);

schema.Register("pet/all", () => new List<Pet> { new Cat("Mi", 9), new Dog("Rex", "Labrador") });
```

```json
{
  "pet/all": {
    "__typename": true,
    "...Cat": {
      "lives": true
    },
    "...Dog": {
      "breed": true
    }
  }
}
```

**Result**

```json
{
  "data": {
    "pet/all": [
      {
        "__typename": "Cat",
        "lives": 9
      },
      {
        "__typename": "Dog",
        "breed": "Labrador"
      }
    ]
  },
  "errors": []
}
```

The client, the field gates, the middleware, and the directives get the `Cat` or the `Dog`, and not the `Pet`. So:

- A field outside a fragment gives `FIELD_NOT_FOUND`, also if all the types have it. A `union` has no common fields. Use a base type for them.
- The properties of the union itself are not in the schema. Add an extension field to `Cat` and `Dog`, and not to `Pet`.
- The value of `default(Pet)` is `null`, also if the type in the introspection has no `?`.

The types in the union tell how a client selects it:

| Union | In a query |
| --- | --- |
| `union Pet(Cat, Dog)`: only objects | Fragments |
| `union Id(int, string)`: only scalars, and lists or dictionaries of scalars | `true` |
| `union Result(Cat, string)`: objects and scalars | The application does not start. Put the scalar into a record, or map the union with [ScalarTypeMap](08-reference.md#types-that-you-must-change). |

A type that has a `ScalarTypeMap`, for example `Uri`, cannot be in the union of a field.

#### Unions in an argument

The form of the JSON tells the type: a text, a number, `true` or `false`, a list, or an object. An argument can also have a union of objects and scalars:

```csharp
public record Filter(string Name);
public union Search(string, Filter);

schema.Register("pet/find", (Search by) => ...);
```

A client can send `"by": "Mi"` or `"by": { "name": "Mi" }`.

If two types have the same form, for example `union Pet(Cat, Dog)` or `union Key(string, Guid)`, the application does not start.
Use one parameter for each type. If you need the union, tell how to find the type: put `[JsonConverter]` on the union, or `[JsonUnion]` with a `TypeClassifier` (.NET 11).

### Use closed classes

A `closed` class of C# 15 tells all its derived types, so it is also a union. You do not register it:

```csharp
public closed record Shape(string Name);
public record Circle(string Name, int Radius) : Shape(Name);
public record Square(string Name, int Side) : Shape(Name);
```

A client can select `name` outside a fragment, and `"...Circle": { "radius": true }`. Without `closed`, a client gets only the fields of `Shape`.

> [!CAUTION]
> If you add `closed` to a class, a client can read the public properties of all its derived types.
> Hide a property with `[Member(ignore: true)]`.

To select the types yourself, use `unionTypes`: `[Member("Shape", [typeof(Circle)])]`.

## Read the schema

`Introspect()` returns a description of the schema.
Use it to make documentation, to make client code, or to check a deployment.

| Method | Contents |
| --- | --- |
| `DeepseaRuntime.Introspect()` | The schema, and the directives of the runtime. Use it for the clients. |
| `DeepseaSchema.Introspect()` | Only the schema. Use it if you do not have a runtime. |

To expose it at an endpoint:

```csharp
app.MapGet("/api/deepsea/introspection", (DeepseaRuntime runtime) => Results.Ok(runtime.Introspect()));
```

For example, this is a service with its types:

```csharp
namespace Cinema;

[Root("movie")]
public class MovieService
{
    public Movie? ById(int id) => ...;
    public List<Movie> Search(Filter? filter) => ...;
    public Dictionary<string, int> CountByGenre() => ...;
}

public record Movie(int Id, string? Title, Genre Genre, DateOnly Released);
public record Filter
{
    public required string Text { get; init; }
    public int? Year { get; init; }
}

public enum Genre { Action, Drama }
```

This is the result, without the part `directives`:

```json
{
  "version": "1.0",
  "schema": {
    "movie": {
      "byId": {
        "type": "Cinema.Movie?",
        "parameters": [
          {
            "name": "id",
            "type": "Int",
            "required": true
          }
        ]
      },
      "countByGenre": {
        "type": "{Int}"
      },
      "search": {
        "type": "[Cinema.Movie]",
        "parameters": [
          {
            "name": "filter",
            "type": "Cinema.Filter?"
          }
        ]
      }
    }
  },
  "types": {
    "Cinema.Movie": {
      "genre": {
        "type": "Cinema.Genre"
      },
      "id": {
        "type": "Int"
      },
      "released": {
        "type": "DateOnly"
      },
      "title": {
        "type": "String?"
      }
    }
  },
  "inputs": {
    "Cinema.Filter": {
      "text": {
        "type": "String",
        "required": true
      },
      "year": {
        "type": "Int?"
      }
    }
  },
  "unions": {},
  "enums": {
    "Cinema.Genre": {
      "Action": 0,
      "Drama": 1
    }
  },
  "scalarTypes": [
    "DateOnly",
    "Int",
    "String"
  ],
  "oneOf": {}
}
```

| Part | Contents |
| --- | --- |
| `schema` | The root paths, grouped by prefix |
| `types` | The fields of each type that a query can select |
| `inputs` | The fields of each type that a client sends in an argument |
| `unions` | The names in the fragments of each union, with their names in `types`: `"Shop.Models.Order": { "Lab": "Shop.Models.Lab" }` |
| `enums` | The names of each enum, and the value that a client sends in an argument |
| `scalarTypes` | The scalars that the schema uses, without the enums |
| `oneOf` | The types of each [union of C#](#use-the-unions-of-c-15) that is a scalar or an argument: `"Shop.Models.Id": ["Int", "String"]` |
| `directives` | The directives of the runtime. See [Directives in the introspection](#directives-in-the-introspection). |

This is the notation of a type:

| Notation | JSON |
| --- | --- |
| `[Movie]` | A list |
| `{Int}` | An object with any keys, from a C# dictionary. Each value is an `Int`. A client cannot select fields in it. |
| `Movie?` | The value can be `null` |
| `Bytes` | A text in base64, from a `byte[]` |
| `Json` | Any JSON, for example from a `JsonNode`. A client cannot select fields in it. See [JSON values](08-reference.md#json-values). |

For all the C# types and their JSON, see [C# types and JSON](08-reference.md#c-types-and-json).

- The value of an enum is a number, or a text if `cfg.JsonOptions` has a `JsonStringEnumConverter`.
  The application writes the response with its own JSON options, so use the same converter there.
- The description has only the types that a client can use, starting from the root paths. A type that no root path leads to is not in it,
  for example a type of a public property of a service.
- The names are in a fixed order, so you can compare the introspection of two versions as text.
- If you give two types the same name with `[Member("...")]`, `Introspect()` throws an exception.
- If a type is not in `types`, `inputs`, `enums`, `scalarTypes`, or `oneOf`, Deepsea does not know its shape, for example `Object`.
- A field with an error is `null`, also if its type has no `?`.

#### Values that can be `null`

The `?` follows the C# type, at each part of the type:

| C# type | Introspection | Can be `null` |
| --- | --- | --- |
| `string`, `int` | `String`, `Int` | - |
| `string?`, `int?` | `String?`, `Int?` | The value |
| `List<string?>` | `[String?]` | The items |
| `List<string>?` | `[String]?` | The list |
| `Dictionary<string, List<int?>?>` | `{[Int?]?}` | The values of the dictionary, and the items of their lists |
| `Task<Movie?>` | `Movie?` | The value |

In these cases, C# does not tell if a reference type can be `null`. Then the type has a `?`, because the value can be `null`:

| C# code | What to do |
| --- | --- |
| A lambda without a return type, `(Db db) => db.Movies.First()` | Write the type: `Movie (Db db) => db.Movies.First()` |
| A project or a file without `<Nullable>enable</Nullable>` | Enable it |
| A list in a class of your own, `class Names : List<string>` | Return a `List<string>` |
| `List<T>` in a generic class `Page<T>`, because `T` can be `Movie?` | Add `where T : notnull` |

A batch field always has a `?`. If its method returns a dictionary without an item, the value of this item is `null`.

#### Fields that `true` selects

Remove the signs `[]`, `{}`, and `?` from the type of the field. If the name is in `scalarTypes` or in `enums`, the client writes `true`.
If the name is in `types` or in `unions`, the client must select fields.

| Type | Name | In the query |
| --- | --- | --- |
| `[String?]` | `String`, in `scalarTypes` | `true` |
| `{Int}` | `Int`, in `scalarTypes` | `true` |
| `Cinema.Genre?` | `Cinema.Genre`, in `enums` | `true` |
| `[Cinema.Movie]` | `Cinema.Movie`, in `types` | `{ "title": true }` |

A client cannot select fields in the values of a dictionary, for example `{Cinema.Movie}`. Return a list on the server.

#### Fields of an argument

The part `inputs` shows what the server accepts. A different field gives `DESERIALIZATION_ERROR`.
The fields can be different from the fields in `types`:

| C# code | In `types` | In `inputs` |
| --- | --- | --- |
| An extension field or a batch field | Yes | No |
| A property without a public setter or a constructor parameter | Yes | No |
| `[Member("name")]` | The new name | The name from the JSON options, or from `[JsonPropertyName]` |
| `[Member(ignore: true)]` | No | No, except if the field is required |
| `[JsonIgnore]` | Yes | No |
| A property with a `[JsonConverter]` | Its C# type | `Object` |

- `"required": true` tells that the server gives an error if the client does not send the field.
  To make a field required, use the C# keyword `required`, or set `RespectRequiredConstructorParameters` in `cfg.JsonOptions` for the parameters of a record.
- Without `required`, a field that is missing has the default value of its C# type.
  For a `String` without a `?`, this value is `null`.
- A type with a converter, or with `[JsonDerivedType]`, is not in `inputs`. Deepsea does not know its shape.
- The type of an argument is in `types` only if a field also returns it.

- If a type must accept unknown fields, put `[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Skip)]` on it, or give it a `[JsonExtensionData]` property.
  A field with `[Member(ignore: true)]` is still an error there.

#### Directives in the introspection

Each directive has one or more usages:

```json
{
  "directives": {
    "convert": {
      "description": "Changes a text to a number, or a single value to a text",
      "usages": [
        {
          "value": "number",
          "type": "Decimal"
        },
        {
          "value": "text",
          "type": "String"
        }
      ]
    },
    "include": {
      "description": "For false, the field is not in the result, and Deepsea does not call it",
      "usages": [
        {
          "valueType": "Boolean"
        }
      ]
    }
  }
}
```

| Key | Contents |
| --- | --- |
| `value` | The only value that the usage accepts, for example `"number"` or `true` |
| `valueType` | The usage accepts all the values of this type |
| `type` | The type of the result. Without this key, the directive does not change the type. `Object` tells that the type is not known. |

If the value of the field can be `null`, the result can also be `null`.
For your own directives, see [Describe the directive](04-use-directives.md#describe-the-directive).

### Describe the schema

Use the .NET attributes `[Description]` and `[Obsolete]`. The introspection shows their texts.

```csharp
using System.ComponentModel;

namespace Cinema;

[Root("movie", "Reads the movies")]
public class MovieService
{
    [Description("Finds a movie by its id")]
    public Movie? ById([Description("The id of the movie")] int id) => ...;
}

public record Movie(int Id, [Description("The title in English")] string Title)
{
    [Obsolete("Use title")]
    public string Name => Title;
}
```

This is the part `schema`:

```json
{
  "movie": {
    "(self)": {
      "description": "Reads the movies"
    },
    "byId": {
      "type": "Cinema.Movie?",
      "description": "Finds a movie by its id",
      "parameters": [
        {
          "name": "id",
          "type": "Int",
          "description": "The id of the movie",
          "required": true
        }
      ]
    }
  }
}
```

This is the part `types`:

```json
{
  "Cinema.Movie": {
    "id": {
      "type": "Int"
    },
    "name": {
      "type": "String",
      "deprecated": "Use title"
    },
    "title": {
      "type": "String",
      "description": "The title in English"
    }
  }
}
```

| C# code | Introspection |
| --- | --- |
| `[Root("movie", "text")]` | `description` in the key `(self)` of the prefix. If two services have the same prefix, it has the two texts. |
| `[Description("text")]` on a method, a property, a parameter, or a delegate | `description` |
| `[Description("text")]` on the class of a directive | `description` in `directives` |
| `[Obsolete("text")]` on a method, a property, or a delegate | `deprecated`. Without a text, it is `"No longer supported"`. |

- `(self)` is not a root path. A tool that reads the root paths must not use it as a path.
- A deprecated field runs the same as before. To remove a field, first mark it, and wait until the clients do not use it.
- `[Description]` on a different class, or on an enum, is not in the introspection.

### Read the schema with a query

Call `RegisterIntrospection`, so that a client needs only the address of your Deepsea endpoint:

```csharp
builder.Services.AddDeepsea(cfg => { ... }, schema =>
{
    if (builder.Environment.IsDevelopment())
        schema.RegisterIntrospection();
});
```

The client then sends this query:

```json
{
  "__introspect": true
}
```

The value is the same as from `DeepseaRuntime.Introspect()`.

- Without `RegisterIntrospection`, this query gives `MEMBER_NOT_FOUND`.
- A client cannot select only a part of the description.
- `__introspect` is a root path. A middleware can examine the user, and stop the call. Compare `context.Member?.Path` with `DeepseaSchema.IntrospectionPath`.
- Deepsea makes the description for each call. For 500 types, this needs about 0.1 seconds.

> [!WARNING]
> The introspection shows all the root paths and fields.
> In production, protect the endpoint and `__introspect`, or remove them.
