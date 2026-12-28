# Recipes

Each recipe is a complete solution for a real task.
Each recipe has the problem, the query, the result, and the server code.

## Contents

- [Movie detail page](#movie-detail-page)
- [Dashboard from many services](#dashboard-from-many-services)
- [Search with paging](#search-with-paging)
- [Options for a drop-down list](#options-for-a-drop-down-list)
- [Create, then read](#create-then-read)
- [Protect patient records](#protect-patient-records)

## Movie detail page

### Problem

The movie detail page shows the movie, the names of its authors, and its actors with their genders.
With a REST API, the client sends 3 or more requests.

### Solution

Send one query. Return only the names of the authors and of the genders.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "id": true,
    "title": true,
    "year": true,
    "authors": {
      "name=>": true
    },
    "actors": {
      "id": true,
      "name": true,
      "gender": {
        "name=>": true
      }
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "id": 1,
      "title": "Phàm Nhân Tu Tiên",
      "year": 2020,
      "authors": ["Vong Ngữ"],
      "actors": [
        {
          "id": 1,
          "name": "Hàn Lập",
          "gender": "Male"
        },
        {
          "id": 2,
          "name": "Nam Cung Uyển",
          "gender": "Female"
        }
      ]
    }
  },
  "errors": []
}
```

The result has the shape of the page. The client does not change the data.

**Server code**

The [demo](https://hoangitk.github.io/deepsea/) has these fields. To write a batch field, see [Load data in batches](03-define-the-schema.md#load-data-in-batches).

- `movie/byId` is a method of `MovieService`.
- `Movie.authors` is a batch field in `AuthorService`.
- `Movie.actors` is an extension field.
- `Actor.gender` is a batch field.

## Dashboard from many services

### Problem

A dashboard shows data from different services: counts, a list of orders, and a list of movies.

### Solution

Put all the root paths in one query. Use aliases to give the result clear names.
Use a group (`"stats/"`) to put the counts together.

**Query**

```json
{
  "stats/": {
    "movie/count => movies": true,
    "author/count => authors": true
  },
  "order/search => recentOrders": {
    "orderCode": true,
    "__typename": true
  },
  "movie/search => latest": {
    "title": true,
    "year": true
  }
}
```

**Result**

```json
{
  "data": {
    "stats": {
      "movies": 2,
      "authors": 2
    },
    "recentOrders": [
      {
        "orderCode": "LAB001",
        "__typename": "Lab"
      },
      {
        "orderCode": "IMG001",
        "__typename": "Imaging"
      },
      {
        "orderCode": "PROC001",
        "__typename": "Procedure"
      }
    ],
    "latest": [
      {
        "title": "Phàm Nhân Tu Tiên",
        "year": 2020
      },
      {
        "title": "Vĩnh Sinh",
        "year": 2022
      }
    ]
  },
  "errors": []
}
```

Notes:

- `stats` is not a root path. It is a group that you make in the query.
  A group can contain full root paths, for example `movie/count`.
- Deepsea runs the root paths in parallel. The total time is about the time of the slowest root path.
- If one root path fails, the other parts of the dashboard still show data.

## Search with paging

### Problem

A list page shows 20 movies on each page. It also shows the total number of movies.
The user can filter by title and by year.

### Solution

1. Make a page type with the total and the items.
2. Make a method with the filters and the paging arguments.
3. Limit `take` on the server.

**Server code**

```csharp
public record Page<T>(int Total, int Skip, int Take, IReadOnlyList<T> Items);

[Root("catalog")]
public sealed class CatalogService(Db db)
{
    [Member("movies")]
    public Page<Movie> Movies(int skip = 0, int take = 20, string? title = null, int? fromYear = null)
    {
        take = Math.Clamp(take, 1, 100);                  // Protect the server

        var query = db.Movies.AsEnumerable();
        if (!string.IsNullOrWhiteSpace(title))
            query = query.Where(m => m.Title?.Contains(title, StringComparison.OrdinalIgnoreCase) == true);
        if (fromYear is not null)
            query = query.Where(m => m.Year >= fromYear);

        var all = query.OrderBy(m => m.Title).ToList();
        return new Page<Movie>(all.Count, skip, take, all.Skip(skip).Take(take).ToList());
    }
}
```

You can use the same `Page<T>` type for other lists, for example `Page<Author>`.
In the schema, the type name is `Page<Movie>`.

**Request**

```json
{
  "query": {
    "catalog/movies": {
      "()": {
        "skip": "$skip",
        "take": "$take",
        "fromYear": "$fromYear"
      },
      "total": true,
      "skip": true,
      "take": true,
      "items": {
        "id": true,
        "title": true,
        "year": true
      }
    }
  },
  "variables": {
    "skip": 0,
    "take": 1,
    "fromYear": 2020
  }
}
```

**Result**

```json
{
  "data": {
    "catalog/movies": {
      "total": 2,
      "skip": 0,
      "take": 1,
      "items": [
        {
          "id": 1,
          "title": "Phàm Nhân Tu Tiên",
          "year": 2020
        }
      ]
    }
  },
  "errors": []
}
```

To go to the next page, the client changes only `variables.skip`.
If the client sends `"take": 500`, the server uses `100`.

> [!NOTE]
> You can also put the filters in one object argument, for example `"filter": { "title": "$title" }`.
> A variable can be inside the object.

## Options for a drop-down list

### Problem

A drop-down list needs a list of `{ value, label }` objects.

### Solution

Use aliases to rename the fields. Return the root path to get the list directly.

**Query**

```json
{
  "movie/search=>": {
    "id => value": true,
    "title => label": true
  }
}
```

**Result**

```json
{
  "data": [
    {
      "value": 1,
      "label": "Phàm Nhân Tu Tiên"
    },
    {
      "value": 2,
      "label": "Vĩnh Sinh"
    }
  ],
  "errors": []
}
```

The `data` field of the response is the list.
If the page needs more than one list, use aliases instead of `=>`:

```json
{
  "movie/search => movies": {
    "id => value": true,
    "title => label": true
  },
  "author/search => authors": {
    "id => value": true,
    "name => label": true
  }
}
```

## Create, then read

### Problem

The client creates a movie. Then it needs a summary of the new movie, but it does not know the ID.
The two operations must run in order, in one request.

### Solution

1. Write the summary as a normal method with the ID as its parameter.
2. In the query, use `@store` to keep the result of the create operation.
3. Use `"$store$.newMovie.id"` as the argument of the summary. Deepsea then runs the summary after the create operation.

**Server code**

```csharp
[Root("movie")]
public class MovieService(Db db)
{
    [Member("create")]
    public ValueTask<Movie?> CreateAsync(Movie movie, CancellationToken cancellationToken = default)
    {
        var newMovie = movie with { Id = db.Movies.Count + 1 };
        db.Movies.Add(newMovie);
        return ValueTask.FromResult<Movie?>(newMovie);
    }

    public string? Summary(int id)
        => db.Movies.Find(m => m.Id == id) is { } movie ? $"#{movie.Id}: {movie.Title}" : null;
}
```

**Query**

```json
{
  "movie/create": {
    "()": {
      "movie": {
        "title": "Dune",
        "year": 2021
      }
    },
    "@store": "newMovie",
    "id": true,
    "title": true
  },
  "movie/summary": {
    "()": {
      "id": "$store$.newMovie.id"
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/create": {
      "id": 3,
      "title": "Dune"
    },
    "movie/summary": "#3: Dune"
  },
  "errors": []
}
```

The parameter `id` cannot be `null`. So if `movie/create` returns `null`, `movie/summary` does not run, and the client gets an error.
See [Use a result in a different field with @store](04-use-directives.md#use-a-result-in-a-different-field-with-store).

> [!CAUTION]
> Deepsea does not use a transaction across fields.
> If `movie/summary` fails, the new movie stays in the database.
> If you need a transaction, put all the operations in one resolver.

## Protect patient records

### Problem

A patient record has sensitive data: email and SSN.

- Users with the `PII` permission see the real values.
- All the other users see masked values.

### Solution

Do the protection on the server, because the client controls the query.

1. Add the package `Deepsea.Applications.PiiGates`.
2. Mark the sensitive fields with `[PiiField]`.
3. Write a policy that reads the permissions of the user.
4. Add `PiiFieldGate` to the field gates.

**Server code**

The model:

```csharp
using Deepsea.Applications.PiiGates;

public record Patient(
    string MRN,
    string? FirstName,
    [PiiField("email", Permission = "PII")] string? Email,
    [PiiField("*****0000", Permission = "PII")] string? SSN);

[Root("patient")]
public sealed class PatientService(PatientDb db)
{
    [Member("byMrn")]
    public Patient? ByMrn(string mrn) => db.Patients.FirstOrDefault(p => p.MRN == mrn);
}
```

The policy:

```csharp
public sealed class PermissionPiiPolicy(CurrentUser user) : IPiiPolicy
{
    public ValueTask<PiiDecision> EvaluateAsync(
        FieldGateContext context, PiiFieldAttribute? metadata, CancellationToken cancellationToken)
    {
        if (metadata is null)
            return new(PiiDecision.Allow());

        var isAllowed = metadata.Permission is { } permission && user.Permissions.Contains(permission);
        return new(isAllowed ? PiiDecision.Allow() : PiiDecision.Mask(metadata.Strategy));
    }
}
```

The registration:

```csharp
builder.Services.AddScoped<CurrentUser>();                 // Filled from the HTTP user
builder.Services.AddScoped<IPiiPolicy, PermissionPiiPolicy>();
builder.Services.AddDeepsea(cfg =>
{
    cfg.Assemblies = [typeof(PatientService).Assembly];
    cfg.FieldGates = [typeof(PiiFieldGate)];
});
```

**Query**

```json
{
  "patient/byMrn": {
    "()": {
      "mrn": "MRN001"
    },
    "firstName": true,
    "email": true,
    "ssn": true
  }
}
```

**Result for a user without `PII`**

```json
{
  "data": {
    "patient/byMrn": {
      "firstName": "John",
      "email": "j***@example.com",
      "ssn": "*****6789"
    }
  },
  "errors": []
}
```

**Result for a user with `PII`**

```json
{
  "data": {
    "patient/byMrn": {
      "firstName": "John",
      "email": "john.doe@example.com",
      "ssn": "123456789"
    }
  },
  "errors": []
}
```

An alias, a fragment, or a directive in the query cannot show the real value.
See [Protect personal data with PiiGates](11-pii-gates.md) for all the decisions and masks.
If you cannot change the class `Patient`, use a file. See [Protect the fields of a file with PhiGates](12-phi-gates.md).

> [!WARNING]
> The `@mask` directive is for display only. A client can remove it. Do not use it to protect data.
