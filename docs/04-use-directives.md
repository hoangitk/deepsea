# Use directives

A *directive* changes how Deepsea gets or returns a field.
This section tells you how to use the built-in directives and how to write a directive.

## Contents

- [Write a directive in a query](#write-a-directive-in-a-query)
- [Directive kinds](#directive-kinds)
- [Built-in directives](#built-in-directives)
- [Skip a field with @include](#skip-a-field-with-include)
- [Read a tree with @recurse](#read-a-tree-with-recurse)
- [Set the order of fields with @depends](#set-the-order-of-fields-with-depends)
- [Use a result in a different field with @store](#use-a-result-in-a-different-field-with-store)
- [Mask data](#mask-data)
- [Change the format or the type](#change-the-format-or-the-type)
- [Write a directive](#write-a-directive)

## Write a directive in a query

A directive key starts with `@`. There are two forms:

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": "@upper",
    "description": {
      "@truncate": 8
    }
  }
}
```

| Form | Use |
| --- | --- |
| `"field": "@name"` | A directive without a value |
| `"field": { "@name": value }` | A directive with a value |
| `"field": { "@a": true, "@b": true }` | More than one directive |
| `"field": { "@name": value, "child": true }` | A directive on an object field, with child fields |

### Order of directives

If a field has more than one directive, Deepsea runs them in the order of the query.
The first directive gets the value of the field. The next directive gets the result of the first one.

```json
{
  "title": {
    "@upper": true,
    "@lower": true
  }
}
```

Deepsea runs `@upper` first, then `@lower`. The result is `"phàm nhân tu tiên"`.

`@include`, `@recurse`, `@depends`, and each [`IPlanDirective`](#select-fields-with-a-directive) are different. The planner applies them before the field runs, so their position has no effect.

### Errors

Deepsea checks the directives before it runs the query.
If a directive is bad, the field is `null`, and Deepsea does not call the resolver. The other fields run.

| Code | Cause |
| --- | --- |
| `UNKNOWN_DIRECTIVE` | The directive is not registered, or its name is not correct. |
| `INVALID_QUERY` | The value of the directive is not valid, for example `"@include": "yes"`. |
| `INVALID_QUERY` | The directive is on a node that is not a member. |
| `VARIABLE_NOT_FOUND` | The directive uses a variable that is not in `variables`. |

Only `@include`, `@depends`, and [your directives that skip a field](#select-fields-with-a-directive) work on a group (`"movie"` or `"info/"`), a fragment, and `__typename`.
A directive at the root of the query gives `INVALID_QUERY`, and the query does not run.
All the other directives work only on a member, because only a member has a value.

### Variables

A directive value can be a variable:

```json
{
  "query": {
    "movie/byId": {
      "()": {
        "id": 1
      },
      "year": {
        "@include": "$showYear"
      }
    }
  },
  "variables": {
    "showYear": false
  }
}
```

## Directive kinds

There are four kinds of directives:

| Interface | Function | When it runs | Directives | Your own directive |
| --- | --- | --- | --- | --- |
| None: a part of the syntax | Connects two fields | Deepsea sets the order of the two fields in the plan | `@depends`, `@store` | No |
| `IPlanDirective` | Selects, skips, or replaces fields | When Deepsea makes the plan, before a resolver runs | `@include`, `@recurse` | Yes |
| `ITransformDirective` | Changes the value | After the resolver | `@upper`, `@lower`, `@mask`, `@format`, `@convert`, `@join`, `@count` | Yes |
| `IInstructDirective` | Works with the call of the resolver | Around the resolver | None | Yes, for example to write a log or to measure the time |

Your directive implements exactly one of the three interfaces. If it has none of them, or two of them, the application does not start.

`@depends` and `@store` need the full query, but a directive of an application gets only one field.
They always work, also if you register no directives. Your directive cannot have one of these two names:
then `RegisterDirective` throws an exception. For a type in `cfg.Directives`, you get the exception when the application makes the first `DeepseaRuntime`.

In a list, the kind also controls how Deepsea runs a directive on a [batch field](03-define-the-schema.md#load-data-in-batches):

| Interface | Calls | `Target` | Value |
| --- | --- | --- | --- |
| `ITransformDirective` | One for each item | The item | The value of the item |
| `IInstructDirective` | One for the list | The list of items | `next()` gives the dictionary from the batch resolver |

Deepsea calls the batch resolver only one time. If an `ITransformDirective` throws an error for one item, only that item is `null`.

## Built-in directives

`AddDeepsea` registers all 9 built-in directives by default (`DeepseaConfiguration.BuiltInDirectives`) and wires them automatically when `DeepseaRuntime` is created.

You can override `cfg.Directives` in `AddDeepsea`:

```csharp
builder.Services.AddDeepsea(cfg =>
{
    // Register no directives automatically (null or [])
    cfg.Directives = [];

    // Or register only specific built-in and custom DI directives
    cfg.Directives = [typeof(UpperDirective), typeof(MaskDirective), typeof(TruncateDirective)];
});
```

For a standalone runtime (without DI), call `RegisterBuiltInDirectives()`:

```csharp
runtime.RegisterBuiltInDirectives();   // @upper, @lower, @include, @mask, @format, @convert, @join, @count
```

You can also add directives on the fly with `runtime.RegisterDirective(...)`.

| Directive | Value | Result |
| --- | --- | --- |
| `@upper` | - | The value in upper case |
| `@lower` | - | The value in lower case |
| `@mask` | Strategy name (`"email"`, `"phone"`) or a [pattern](#write-a-pattern) | The value masked for display. See [Mask data](#mask-data). |
| `@format` | A .NET format, for example `"yyyy-MM-dd"` | A number, a date, or a time as text. See [Change the format or the type](#change-the-format-or-the-type). |
| `@convert` | `"number"` or `"text"` | The value as a number or as text |
| `@join` | The separator. Without a value, it is `", "`. | A list of single values as one text |
| `@count` | - | The number of items in a list |
| `@include` | `true` or `false` | If `false`, Deepsea skips the field. The field is not in the result. See [Skip a field with @include](#skip-a-field-with-include). |
| `@store` | A name (string) | Keeps the result for the arguments of other fields. See [Use a result in a different field with @store](#use-a-result-in-a-different-field-with-store). |
| `@depends` | A field name, or a list of field names | Runs the field after the other fields. See [Set the order of fields](#set-the-order-of-fields-with-depends). |

`@depends` is part of the planner. You do not register it.

### Text directives

`@upper`, `@lower`, and `@mask` give text. If the value is a number, a date, or a different single value,
the directive first converts it to the text that the client sees in the JSON result.
For an `enum`, the text is the name of the value.

A list or an object has no text, so the client gets `INVALID_QUERY`.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": "@upper",
    "year": "@upper",
    "authors": "@upper"
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "title": "PHÀM NHÂN TU TIÊN",
      "year": "2020",
      "authors": null
    }
  },
  "errors": [
    {
      "code": "INVALID_QUERY",
      "message": "Directive '@upper' cannot change a list or an object to text.",
      "path": ["movie/byId", "authors"]
    }
  ]
}
```

`year` is now the text `"2020"`, not a number.

The planner finds the error before a resolver runs.
If the type of the field is `object`, only the value tells. Then the error occurs when the directive runs.

### Example with three directives

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": "@upper",
    "description": "@lower",
    "year": {
      "@include": false
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "title": "PHÀM NHÂN TU TIÊN",
      "description": "phàm nhân tu tiên (2020)"
    }
  },
  "errors": []
}
```

## Skip a field with @include

With `"@include": false`, Deepsea skips the field when it makes the plan:

- Deepsea does not call the middleware, the other directives, or the resolver.
- Deepsea does not check the arguments and the child fields. It checks only that the field exists.
- The field and its child fields do not count for `MaxDepth`.
- A different field can have `@depends` on the skipped field. That field runs.

The skipped field is not in the result. This is the same as in GraphQL.
Thus `null` always means that the value is `null`, or that the field has an error.
If you skip all the fields of an object, the result is `{}`.

You can use `@include` on a member, a root group, a fragment, and `__typename`.

> [!NOTE]
> The value must be `true` or `false`. A different value, also `null`, gives `INVALID_QUERY`.

## Read a tree with @recurse

In a tree, an object has a field with the same type, for example the children of a category.
`@recurse` selects the fields of the object again in this field. The value is the number of levels, from 1 to 10.

```json
{
  "category/root": {
    "id": true,
    "name": true,
    "children": {
      "@recurse": 5
    }
  }
}
```

**Result**

```json
{
  "data": {
    "category/root": {
      "id": 1,
      "name": "Books",
      "children": [
        {
          "id": 2,
          "name": "Novels",
          "children": [
            {
              "id": 4,
              "name": "Xianxia",
              "children": []
            }
          ]
        },
        {
          "id": 3,
          "name": "Comics",
          "children": []
        }
      ]
    }
  },
  "errors": []
}
```

This is the same query as five `children`, one in the other. This is the schema of the example:

```csharp
public record Category(int Id, string Name, int? ParentId = null);

schema.Register("category/root", () => new Category(1, "Books"));
schema.Register<Category>(
    "children",
    (IEnumerable<Category> parents) => parents.ToDictionary(
        p => p,
        p => categories.Where(c => c.ParentId == p.Id).ToList()),
    DeepseaMemberType.Batch);
```

If `children` is a batch field, Deepsea calls it one time for each level.

After the last level, the key is not in the result. So a client can tell the two cases apart:

| Result | Meaning |
| --- | --- |
| `"children": []` | The object has no children. |
| No `children` | The query stopped here. The object can have children. |

With `"@recurse": 1`, `Novels` has no key `children`.

Rules:

- The field and the object that contains it must have the same type.
- Do not select fields in a field with `@recurse`. It gets all the fields of the object, also the groups and the fragments.
- The arguments of the field apply to each level.
- The levels count for [`MaxDepth`](06-operate.md#maximum-depth). In the example, `"@recurse": 5` has a depth of 8.
- `@recurse` does not find a cycle in the data. The number of levels stops it.
- The fields that repeat cannot have `@store`, because the name would have many values.
- If the levels add more than 5,000 fields to a query, you get `INVALID_QUERY`, and the query does not run.

## Set the order of fields with @depends

### How Deepsea runs fields

Deepsea runs the fields at the same level in parallel.
For example, these two root paths start at the same time:

```json
{
  "movie/search": {
    "title": true
  },
  "movie/count": true
}
```

Sometimes one field must run after a different field.
For example, a field reads data that a different field creates.

### Solution

Add `"@depends"` to the field that must run last.
The value is the name or the alias of a field at the same level.

```json
{
  "movie/create": { ... },
  "movie/summary": {
    "@depends": "movie/create"
  }
}
```

To wait for more than one field, use a list:

```json
{
  "report": {
    "@depends": ["orders", "payments"]
  }
}
```

Rules:

- `@depends` refers only to fields at the same level (siblings).
- Deepsea runs the fields in *levels*. A field without `@depends` is at level 0.
  A field is one level after the field that it depends on.
- Fields at the same level run in parallel. A level starts when the level before it is complete.
- `@depends` does not change the order of the keys in the result. The keys are in the order of the query.
- `@depends` also works in a list. If a batch field depends on a field, Deepsea runs the batch field after that field for all the items.
- In a list in a list, `@depends` can cause more calls to a batch field. See [When Deepsea makes more than one call](03-define-the-schema.md#when-deepsea-makes-more-than-one-call).

### Fields that change data

Deepsea does not know which resolvers change data. They also run in parallel, and the order of the keys has no effect.

This is by design. Not all changes must run first: two changes that are independent can run at the same time.
Only the person who writes the query knows its purpose, so the query sets the order with `@depends`.

> [!CAUTION]
> If a field changes data, put `@depends` on each field that must run after it.
> Without `@depends`, the result can be different each time.

In this query, the second movie waits for the first one, and `movie/count` waits for the two movies:

**Query**

```json
{
  "movie/create => first": {
    "()": {
      "movie": {
        "title": "Dune"
      }
    },
    "id": true
  },
  "movie/create => second": {
    "@depends": "first",
    "()": {
      "movie": {
        "title": "Dune: Part Two"
      }
    },
    "id": true
  },
  "movie/count": {
    "@depends": ["first", "second"]
  }
}
```

**Result**

```json
{
  "data": {
    "first": {
      "id": 3
    },
    "second": {
      "id": 4
    },
    "movie/count": 4
  },
  "errors": []
}
```

If `first` fails, `second` and `movie/count` do not run. But if `second` fails, Deepsea does not remove `first`.
If all the changes must succeed together, write one method that makes them in one database transaction.

### Errors

Deepsea finds these errors before it runs the query:

| Code | Cause |
| --- | --- |
| `DEPENDS_NOT_FOUND` | The field name in `@depends` is not in the query at the same level. |
| `DEPENDENCY_FAILED` | The field in `@depends` is in the query, but it has an error. See [If the target fails](#if-the-target-fails). |
| `CIRCULAR_DEPENDENCY` | Two or more fields depend on each other, or a field depends on itself. |
| `INVALID_QUERY` | The value of `@depends` is not a field name or a list of field names. |

Deepsea does not run the fields that have these errors. Their values are `null`.
The other fields run.

**Query**

```json
{
  "movie": {
    "count": {
      "@depends": "search"
    },
    "search": {
      "@depends": "count",
      "title": true
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie": {
      "count": null,
      "search": null
    }
  },
  "errors": [
    {
      "code": "CIRCULAR_DEPENDENCY",
      "message": "Circular dependency: count -> search -> count",
      "path": ["movie", "count"]
    }
  ]
}
```

### If the target fails

If a field in `@depends` fails, Deepsea does not run the field that depends on it.
The value is `null`, and the error is `DEPENDENCY_FAILED`. The other fields run.

**Query**

```json
{
  "movie/create": {
    "()": {
      "movie": {
        "title": "Dune",
        "year": "abc"
      }
    },
    "id": true
  },
  "movie/search": {
    "@depends": "movie/create",
    "title": true
  },
  "movie/count": true
}
```

**Result**

```json
{
  "data": {
    "movie/create": null,
    "movie/search": null,
    "movie/count": 2
  },
  "errors": [
    {
      "code": "DESERIALIZATION_ERROR",
      "message": "Bad argument 'movie': the value of 'year' must be of type 'Int'",
      "path": ["movie/create"]
    },
    {
      "code": "DEPENDENCY_FAILED",
      "message": "Field 'movie/search' did not run because 'movie/create' failed",
      "path": ["movie/search"]
    }
  ]
}
```

Rules:

- A member fails if its call has an error. An error in one of its child fields does not count.
- A group or a fragment fails if one of its fields fails.
- A value of `null` without an error is not a failure. A field with `"@include": false` is not a failure.
- In a list, Deepsea examines each item. If a target fails for one item, the field does not run for that item only.

## Use a result in a different field with @store

One field can use the result of a different field as an argument, in the same request. The query has the two parts:

- `"@store": "name"` keeps the result of the field.
- `"$store$.name"` in `"()"` uses the result.

The server code does not know about it. The resolvers are normal methods.

### Example: create a movie, then read it

The client does not know the ID of the new movie. So it stores the result of `movie/create`, and uses the field `id`.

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
    "id": true
  },
  "movie/byId": {
    "()": {
      "id": "$store$.newMovie.id"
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
    "movie/create": {
      "id": 3
    },
    "movie/byId": {
      "title": "Dune",
      "year": 2021
    }
  },
  "errors": []
}
```

Deepsea runs `movie/byId` after `movie/create`, because it needs the value. You do not need `@depends`.

### What you can store and use

`@store` keeps the part that the query selects, the same as the client gets it: after the directives and the field gates, and with the aliases.
A field that the query does not select is not in the stored value.

| Query | Text in the argument | Value |
| --- | --- | --- |
| `"movie/create": { "@store": "m", "id": true, "title": true }` | `"$store$.m"` | The object `{ "id": 3, "title": "Dune" }` |
| The same | `"$store$.m.id"` | `3` |
| `"movie/create": { "@store": "m", "title => name": true }` | `"$store$.m.name"` | `"Dune"` |
| `"movie/create": { "id": { "@store": "newId" } }` | `"$store$.newId"` | `3` |
| `"movie/count": { "@store": "total" }` | `"$store$.total"` | `2` |
| `"movie/search": { "@store": "ids", "id=>": true }` | `"$store$.ids"` | The list `[1, 2]` |

The stored value can also be a part of an argument: `"()": { "note": { "text": "New", "movieId": "$store$.m.id" } }`.

### Example: use a full object and a list

**Server code**

```csharp
public record MovieTitle(int Id, string Title);

schema.Register("news/write", (MovieTitle movie) => $"New: {movie.Title} (#{movie.Id})");
schema.Register("news/list", (List<int> ids) => $"Movies: {string.Join(", ", ids)}");
```

**Query**

```json
{
  "movie/create": {
    "()": {
      "movie": {
        "title": "Dune"
      }
    },
    "@store": "newMovie",
    "id": true,
    "title": true
  },
  "movie/search": {
    "@depends": "movie/create",
    "@store": "ids",
    "id=>": true
  },
  "news/write": {
    "()": {
      "movie": "$store$.newMovie"
    }
  },
  "news/list": {
    "()": {
      "ids": "$store$.ids"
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
    "movie/search": [1, 2, 3],
    "news/write": "New: Dune (#3)",
    "news/list": "Movies: 1, 2, 3"
  },
  "errors": []
}
```

The rules for an argument are the same as for a value of the client.
For example, if the query also selects `year`, `news/write` gets an error: `MovieTitle` does not have this field.

### If the value can be null

Write `?` after a name if its value can be `null`. Then the full text gives `null`, and the resolver runs.

| Text in the argument | If `newMovie` is `null` |
| --- | --- |
| `"$store$.newMovie?.id"` | The value is `null` |
| `"$store$.newMovie.id"` | `MISSING_ARGUMENT`, and the field does not run |
| `"$store$.newMovie"` | The value is `null` |

If the parameter cannot be `null`, the field gets `MISSING_ARGUMENT` also with `?`.
A field that the client excluded with `"@include": false` has the value `null`.

### If the stored field fails

A field does not run if it needs a value that failed. It gets `DEPENDENCY_FAILED`, the same as with `@depends`.

- For `"$store$.newMovie.id"`, only an error of `movie/create` or of `id` counts.
- For `"$store$.newMovie"`, an error in each selected field counts, because the object is not complete.

### Errors that Deepsea finds before the query runs

The planner compares the stored field with the parameter. So most of the errors do not need a call of the resolver.

| Code | Cause |
| --- | --- |
| `STORE_NOT_FOUND` | No field of the query stores this name. |
| `FIELD_NOT_FOUND` | The query does not select this field in the stored object. |
| `DESERIALIZATION_ERROR` | The types do not agree, for example a text for a number. Or an object has a field that the parameter does not have. |
| `CIRCULAR_DEPENDENCY` | Two fields need the value of each other, or a field needs its own value. |
| `INVALID_QUERY` | See the rules below. |

**Query**

```json
{
  "movie/create": {
    "()": {
      "movie": {
        "title": "Dune"
      }
    },
    "@store": "newMovie",
    "title": true
  },
  "movie/byId": {
    "()": {
      "id": "$store$.newMovie.title"
    },
    "title": true
  }
}
```

**Result**

```json
{
  "data": {
    "movie/create": {
      "title": "Dune"
    },
    "movie/byId": null
  },
  "errors": [
    {
      "code": "DESERIALIZATION_ERROR",
      "message": "Bad argument 'id': the value must be of type 'Int', but \"$store$.newMovie.title\" is 'String'",
      "path": ["movie/byId"]
    }
  ]
}
```

> [!IMPORTANT]
> The field that stores the value runs, also if a different field cannot use the value.
> In the example, the new movie is in the database.

Some errors need the value, for example a text that is not a `Guid`. Deepsea finds them directly before the field runs.

Rules:

- `$store$` works only in `"()"`. It does not work in a directive.
- `$store$` and a variable are different. A variable has one `$`, so the variable `"$store"` is possible.
- Use each name one time in a query. If the client excludes one of two fields with `@include`, the two fields can have the same name.
- A name cannot have a dot or a question mark. If a key in the result has one of them, give the field an alias.
- `@store` cannot be in a list, because each item has its own value. Put `@store` on the list.
  But a field in a list can use a stored value. All the items get the same value.
- The path cannot go into a list or into a `Json` value. Store the full value, or select one field of the items with `"id=>"`.
- The position of `@store` between the other directives has no effect.
- The stored values are not in `Items`, and a resolver cannot read them. If two resolvers must share a C# object, put it into [`Items`](03-define-the-schema.md#use-the-request-context).

## Mask data

`@mask` is a built-in `ITransformDirective` for display formatting.
Pass a registered strategy name or a pattern with `*` or `?`.

| Argument | Strategy | Input | Output |
| --- | --- | --- | --- |
| `"email"` | `EmailMaskStrategy` | `john.doe@example.com` | `j***@example.com` |
| `"phone"` | `PhoneMaskStrategy` | `0901234567` | `******4567` |
| `"*****0000"` | `PatternMaskStrategy("*****0000")` | `123456789` | `*****6789` |
| `"*.000"` | `PatternMaskStrategy("*.000")` | `192.168.1.100` | `*.100` |

Rules:

- `null` stays `null`.
- The built-in strategies convert a number or a date to text first. For a list or an object, the client gets `INVALID_QUERY`. See [Text directives](#text-directives).
- A custom strategy gets the value without a change.
- For `"email"`, strings without `@` stay unchanged. Local parts with 0 or 1 character, or only `*`, become `***@domain`.
- For `"phone"`, strings with 4 or fewer characters return `"****"`.
- If the value does not have the format of the pattern, the result is `****`. See [Write a pattern](#write-a-pattern).
- If the argument is not a registered strategy name and not a correct pattern, Deepsea returns `INVALID_QUERY` for that field and sets the field to `null`. Other fields still run.
- To add a custom named strategy, register it in `MaskStrategyRegistry` and pass that registry to `new MaskDirective(registry)`.

**Query**

```json
{
  "patient/byMrn": {
    "()": {
      "mrn": "MRN001"
    },
    "firstName": true,
    "email": {
      "@mask": "email"
    }
  }
}
```

**Result**

```json
{
  "data": {
    "patient/byMrn": {
      "firstName": "John",
      "email": "j***@example.com"
    }
  },
  "errors": []
}
```

> [!WARNING]
> `@mask` is for display only. It is not a security boundary.
> The client controls the directives in a query and can remove `@mask` to get the real value.
> To protect data, use a field gate on the server, for example [PiiGates](11-pii-gates.md) or [PhiGates](12-phi-gates.md).

### Write a pattern

A pattern has the same rules in `@mask`, in [`[PiiField]`](11-pii-gates.md#server-masks), and in the [file of `PhiGates`](12-phi-gates.md#write-the-file-and-a-policy):

| Character in the pattern | Function |
| --- | --- |
| `*` | Hides one or more characters |
| `?` | Hides one character |
| A letter or a digit | Shows the letter or the digit of the value |
| A different character, for example `-` | The value must have the same character in this place |

Examples:

| Pattern | Value | Result |
| --- | --- | --- |
| `*` | `john.doe@example.com` | `****` |
| `*.000` | `192.168.1.100` | `*.100` |
| `*.000` | `192.168.1.5` | No format: the last part does not have three digits |
| `*****0000` | `123456789` | `*****6789` |
| `*????0000` | `0901234567` | `*****4567` |
| `*????0000` | `12345678` | No format: the pattern must hide five characters or more |
| `???-00-????` | `123-45-6789` | `***-45-****` |

- To hide at least a number of characters, add `?` after `*`. `*????` hides five characters or more: one for `*`, and one for each `?`. `*****` has the same function.
- The result has the text of the pattern. So it does not show the length of the part that `*` hides.
- A pattern that has only `*` always gives `****`.
- A pattern cannot show a character between two `*`, because its position is not clear. Use `?` for each hidden character.

If a value does not have the format, no part of it is in the result. `@mask` and `PhiGates` give `****`, and `[PiiField]` gives its `RedactedValue`.

In your own mask or field gate, use the class `MaskPattern`. `Mask` returns `null` if the value does not have the format:

```csharp
var pattern = new MaskPattern("*????0000");

pattern.Mask("0901234567");   // "*****4567"
pattern.Mask("12345678");     // null
MaskPattern.Validate("0000"); // "The pattern '0000' has no '*' or '?', so it hides nothing."
```

## Change the format or the type

These directives change the type of the value in the result:

| Directive | Value of the field | Result |
| --- | --- | --- |
| `@format` | A number, a date, or a time | Text |
| `@convert` | A single value | A number or text |
| `@join` | A list of single values | Text |
| `@count` | A list | A number |

If the value of the field is `null`, the result is `null`.
You can put a different directive after them, because the next directive gets the new value.

The examples use this server code:

```csharp
public record Publisher(int Id, string Name, string City);

public record Edition(
    string Title,
    DateTime ReleasedOn,
    decimal Price,
    string Pages,
    List<string> Tags,
    Publisher Publisher,
    List<Publisher> Partners);
```

```csharp
schema.Register("edition/latest", () => new Edition(
    "Dune",
    new DateTime(2020, 10, 20),
    1250.5m,
    "412",
    ["classic", "space"],
    new Publisher(1, "Blue Press", "Hue"),
    [new Publisher(2, "Red Press", "Hanoi"), new Publisher(3, "Green Press", "Da Nang")]));
```

### Format a number or a date with @format

The value is a .NET format. See [Format types in .NET](https://learn.microsoft.com/dotnet/standard/base-types/formatting-types).

**Query**

```json
{
  "edition/latest": {
    "releasedOn": {
      "@format": "dd/MM/yyyy"
    },
    "releasedOn => month": {
      "@format": "MMM yyyy",
      "@upper": true
    },
    "price": {
      "@format": "N2"
    }
  }
}
```

**Result**

```json
{
  "data": {
    "edition/latest": {
      "releasedOn": "20/10/2020",
      "month": "OCT 2020",
      "price": "1,250.50"
    }
  },
  "errors": []
}
```

`releasedOn => month` uses two directives. `@format` runs first, then `@upper` gets its text.

- The result does not depend on the language of the server. Deepsea always uses the `InvariantCulture` of .NET.
- A format has a maximum of 100 characters, and a maximum precision of 99 (`"N99"`).

If the field or the format is not valid, the client gets an error before a resolver runs:

**Query**

```json
{
  "edition/latest": {
    "title": {
      "@format": "yyyy"
    },
    "releasedOn": {
      "@format": "yyyy"
    }
  }
}
```

**Result**

```json
{
  "data": {
    "edition/latest": {
      "title": null,
      "releasedOn": "2020"
    }
  },
  "errors": [
    {
      "code": "INVALID_QUERY",
      "message": "Directive '@format' works only on a number, a date, or a time.",
      "path": ["edition/latest", "title"]
    }
  ]
}
```

### Convert a value with @convert

`"number"` changes text to a number. `"text"` changes a single value to the text that the client sees in the JSON result.

**Query**

```json
{
  "edition/latest": {
    "pages": {
      "@convert": "number"
    },
    "price": {
      "@convert": "text"
    },
    "releasedOn": {
      "@convert": "text"
    }
  }
}
```

**Result**

```json
{
  "data": {
    "edition/latest": {
      "pages": 412,
      "price": "1250.5",
      "releasedOn": "2020-10-20T00:00:00"
    }
  },
  "errors": []
}
```

Rules for `"number"`:

- The decimal separator is a period: `"1250.5"`.
- Text with a comma is an error, because `"1,250"` can have two meanings.
- A number stays the same. A date, an `enum`, or a `bool` is an error.

`@convert` does not correct a C# type that JSON cannot contain. See [Do not use a directive to correct a type](08-reference.md#do-not-use-a-directive-to-correct-a-type).

The planner does not know the text of a field. If the text is not a number, the error occurs when the directive runs:

**Query**

```json
{
  "edition/latest": {
    "title": {
      "@convert": "number"
    },
    "pages": {
      "@convert": "number"
    }
  }
}
```

**Result**

```json
{
  "data": {
    "edition/latest": {
      "title": null,
      "pages": 412
    }
  },
  "errors": [
    {
      "code": "INVALID_QUERY",
      "message": "Directive '@convert' cannot change this text to a number.",
      "path": ["edition/latest", "title"]
    }
  ]
}
```

### Use a list with @join and @count

**Query**

```json
{
  "edition/latest": {
    "tags": "@join",
    "tags => path": {
      "@join": " / ",
      "@upper": true
    },
    "tags => tagCount": "@count",
    "partners": "@count"
  }
}
```

**Result**

```json
{
  "data": {
    "edition/latest": {
      "tags": "classic, space",
      "path": "CLASSIC / SPACE",
      "tagCount": 2,
      "partners": 2
    }
  },
  "errors": []
}
```

- `@join` uses the same text as `@upper`. See [Text directives](#text-directives). A `null` item gives an empty text.
- A separator has a maximum of 100 characters.
- `@count` also works on a list of objects. Then the query cannot select the fields of the objects.
- `@count` does not make the resolver faster: the resolver gets all the items first.

## Write a directive

1. Select the [kind](#directive-kinds) of the directive, and make a class that implements its interface:

   | Interface | Write this method | See |
   | --- | --- | --- |
   | `ITransformDirective` | `TransformAsync(value, dctx)` | [Example: @truncate](#example-truncate) |
   | `IInstructDirective` | `HandleAsync(dctx, next)` | [Work with the call](#work-with-the-call) |
   | `IPlanDirective` | `Select(context)` | [Select fields with a directive](#select-fields-with-a-directive) |

2. Register the directive on the runtime.

### Example: @truncate

The directive cuts a string to a maximum length. The default length is 10.

```csharp
public sealed class TruncateDirective : ITransformDirective
{
    public string Name => "truncate";                       // The key is "@truncate"
    public DirectiveTraits Traits => DirectiveTraits.Pure;   // Optional

    public ValueTask<object?> TransformAsync(object? value, DirectiveContext dctx)
    {
        var text = value?.ToString();
        var max = dctx.Argument is JsonValue v && v.TryGetValue<int>(out var n) ? n : 10;

        return new(text is null || text.Length <= max ? text : text[..max] + "...");
    }
}
```

```csharp
runtime
    .RegisterBuiltInDirectives()
    .RegisterDirective(new TruncateDirective());
```

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "description": {
      "@truncate": 8
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "description": "Phàm Nhâ..."
    }
  },
  "errors": []
}
```

### Check the value

If the client can send a bad value, add the `Validate` method. This method is optional.
Deepsea calls it before it runs the query. Return `null` if the value is valid, or the error message.

```csharp
public string? Validate(object? argument)
    => argument is true
        || (argument is JsonValue v && v.TryGetValue<int>(out var n) && n > 0)
            ? null
            : "Directive '@truncate' requires a number from 1.";
```

For the form `"field": "@truncate"`, the argument is `true`.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "year": true,
    "description": {
      "@truncate": "long"
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "year": 2020,
      "description": null
    }
  },
  "errors": [
    {
      "code": "INVALID_QUERY",
      "message": "Directive '@truncate' requires a number from 1.",
      "path": ["movie/byId", "description"]
    }
  ]
}
```

### Check the field

`Validate` gets only the value of the directive. To check the field, add the `ValidateField` method.
This method is also optional. Deepsea calls it before it runs the query, after `Validate`.

```csharp
public string? ValidateField(DirectiveValidationContext context)
    => context.FieldType is null || context.FieldType == typeof(string)
        ? null
        : "Directive '@truncate' works only on text.";
```

| Property | Contents |
| --- | --- |
| `Argument` | The value of the directive in the query |
| `Member` | The schema member of the field. Use it to read the attributes of the C# member. |
| `FieldType` | The type of the value, without `Task` and `Nullable`. After a different `ITransformDirective`, it is the type from `GetResultType`, or `null` if the type is not known. |

With this method, `"year": "@truncate"` gives `INVALID_QUERY`, and Deepsea does not get the year.

### Change the type of the value

An `ITransformDirective` can return a value of a different type: text for a date, or a number for a list.
Deepsea does not compare the new type with the type of the field.

If you know the new type, return it from `GetResultType`. This method is optional.
Then the planner finds the errors before a resolver runs, and the next directive gets the type in `FieldType`.
Without it, Deepsea finds the errors when the directive runs, one for each item of a list.

This example changes a publisher, or each publisher of a list, to one text.
It uses the server code from [Change the format or the type](#change-the-format-or-the-type).

```csharp
public sealed class LabelDirective : ITransformDirective
{
    public string Name => "label";

    public Type? GetResultType(DirectiveValidationContext context)
        => context.FieldType == typeof(Publisher) ? typeof(string) : typeof(List<string>);

    public ValueTask<object?> TransformAsync(object? value, DirectiveContext dctx)
        => new(value switch
        {
            Publisher p => Text(p),
            IEnumerable<Publisher> list => list.Select(Text).ToList(),
            _ => null
        });

    private static string Text(Publisher p) => $"{p.Name} ({p.City})";
}
```

**Query**

```json
{
  "edition/latest": {
    "title": true,
    "publisher": "@label",
    "partners": "@label"
  }
}
```

**Result**

```json
{
  "data": {
    "edition/latest": {
      "title": "Dune",
      "publisher": "Blue Press (Hue)",
      "partners": ["Red Press (Hanoi)", "Green Press (Da Nang)"]
    }
  },
  "errors": []
}
```

If a directive changes an object, or a list of objects, these rules apply:

| Case | Result |
| --- | --- |
| The new value is a scalar, or a list or a dictionary of scalars | The value is in the result |
| The new value has the type of the field, for example a list in a different order | The client can select its fields |
| The new value is a different object | `UNPROJECTED_NON_SCALAR`: the object could show hidden fields |
| The query also selects child fields, for example `"actors": { "@count": true, "name": true }` | `INVALID_QUERY`: the new value does not have these fields |
| The query spreads the object, for example `"...gender": "@label"` | `INVALID_QUERY`: the new value has no fields. Use an alias, or `"gender=>"` to return the value. |

### Work with the call

To do something before and after the resolver, implement `IInstructDirective`. Call `next()` to run the resolver.
This directive writes the time of the field to the log of the server:

```csharp
public sealed class TimeDirective(ILogger<TimeDirective> logger) : IInstructDirective
{
    public string Name => "time";

    public async ValueTask<object?> HandleAsync(DirectiveContext dctx, Func<ValueTask<object?>> next)
    {
        var start = Stopwatch.GetTimestamp();
        var value = await next();
        logger.LogInformation("{Member}: {Time}", dctx.Member?.Path, Stopwatch.GetElapsedTime(start));
        return value;
    }
}
```

- If the directive does not call `next()`, Deepsea does not call the resolver, and also not the directives before it.
- `next()` returns a `ValueTask`. Await each result only one time, for example `var value = await next();`. To get the value again, call `next()` again.
- To change the value, use an `ITransformDirective`. It works for each item of a batch field, and it can tell the new type.

### Select fields with a directive

A directive can also change which fields the query selects. `@include` and `@recurse` are directives of this kind.
To write one, implement `IPlanDirective`. It needs only `Name` and `Select`. Deepsea calls `Select` when it makes the plan, before a resolver runs.

This directive selects all the scalar fields of an object:

```csharp
public sealed class ScalarsDirective : IPlanDirective
{
    public string Name => "scalars";

    public DirectiveSelection Select(DirectiveSelectionContext context)
    {
        if (context.HasFields)
            return DirectiveSelection.Error("Directive '@scalars' selects the fields. Remove the other fields.");

        var fields = new JsonObject();
        foreach (var (name, member) in context.ItemFields)
        {
            if (member.MemberType == DeepseaMemberType.Field && DeepseaSchema.IsScalarLike(member.ReturnType))
                fields[name] = true;
        }

        return DirectiveSelection.Replace(fields);
    }
}
```

Register it in the same way as the other directives.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "@scalars": true
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "description": "Phàm Nhân Tu Tiên (2020)",
      "id": 1,
      "title": "Phàm Nhân Tu Tiên",
      "year": 2020
    }
  },
  "errors": []
}
```

`Select` returns one of these results:

| Result | Function |
| --- | --- |
| `DirectiveSelection.Keep` | Changes nothing |
| `DirectiveSelection.Skip` | The field does not run, and its key is not in the result |
| `DirectiveSelection.Replace(fields)` | Selects these fields in place of the fields of the client. The fields have the syntax of a query. |
| `DirectiveSelection.Error(message)` | The field is `null`, and the client gets `INVALID_QUERY` with this message |

The context has these properties:

| Property | Contents |
| --- | --- |
| `Argument` | The value of the directive. Deepsea replaces the variables first. |
| `Name` | The name of the field, the group, or the fragment |
| `Member` | The schema member of the field. It is `null` for a group, a fragment, and `__typename`. |
| `ItemType` | The type of the object, or of the items of a list |
| `ItemFields` | The fields of this type, with their names in a query. Hidden fields are not in it. |
| `HasFields` | `true` if the client selected fields in the field |
| `HasKey` | `false` for `"...name"` and `"name=>"` |
| `ParentSelection` | The object in the query that contains the field |
| `ParentType` | The type of this object. It is `null` for the root of the query. |
| `Level` | How many times this directive already selected the fields around the field. Use it to stop a directive that selects itself again. |

- `Validate` and `ValidateField` also work. Deepsea calls `Select` only if the directives of the field have no error.
- `Skip` and `Keep` also work on a group, a fragment, and `__typename`. `Replace` works only on a field.
- Deepsea checks the fields from `Replace` the same as the fields of a client. Field gates and `MaxDepth` also apply to them.
- If directives add more than 5,000 fields or 64 levels, the query does not run. So a directive that selects itself without an end gives an error, and does not stop the server.
- An exception in `Select` fails only its field.

> [!WARNING]
> Do not use such a directive to protect data. The client decides if it writes the directive. To protect data, use a [field gate](05-use-middleware.md).

### Describe the directive

A client can read the directives from [the introspection](03-define-the-schema.md#directives-in-the-introspection), for example to make types or suggestions.
To tell the client how to write your directive, add `Usages`, and `[Description]` on the class. The two are optional.

```csharp
[Description("Cuts a text to a maximum length")]
public sealed class TruncateDirective : ITransformDirective
{
    public IReadOnlyList<DirectiveUsage> Usages =>
    [
        new() { Value = true, ResultType = typeof(string) },          // "@truncate": true
        new() { ValueType = typeof(int), ResultType = typeof(string) } // "@truncate": 8
    ];

    // Name, Traits, and TransformAsync are the same as before
}
```

This is the result of `runtime.Introspect()`, in the part `directives`:

```json
{
  "truncate": {
    "description": "Cuts a text to a maximum length",
    "usages": [
      {
        "value": true,
        "type": "String"
      },
      {
        "valueType": "Int",
        "type": "String"
      }
    ]
  }
}
```

- Without `Usages`, the introspection has the type `Object` for the value and for the result.
- Deepsea does not use `Usages` to check a query. To find a bad value, use `Validate`.

### Batch fields in nested lists

Deepsea calls a batch field one time for the parents of many nested lists.
If a directive shares values between fields, one call for all the parents can give a wrong result.
Deepsea cannot know this for your directive, so by default it makes one call for each list.

If your directive is pure, return `DirectiveTraits.Pure` from `Traits`. This property is optional. An `IPlanDirective` does not have it, because it never causes more calls.
A directive is pure if, in one request, the same value and the same argument always give the same result.
For example, this query gets the genders of the actors of all the movies:

```json
{
  "movie/search": {
    "()": {
      "filter": {}
    },
    "actors": {
      "name": {
        "@truncate": 8
      },
      "gender": {
        "name": true
      }
    }
  }
}
```

| `Traits` of `@truncate` | Calls to `gender` |
| --- | --- |
| `Pure` | One for all the movies |
| `None` (default) | One for each movie |

The result is the same. The built-in directives are pure.

> [!WARNING]
> A directive is not pure if it writes or reads `Items`, if it changes data, or if a different field must run before or after it.
> Deepsea does not check this.
> A field could then get the value of a different parent.

### The directive context

`DirectiveContext` gives an `ITransformDirective` and an `IInstructDirective` this information:

| Property | Contents |
| --- | --- |
| `Name` | The directive name, without `@` |
| `Argument` | The value of the directive in the query. For the form `"field": "@name"`, the value is `true`. |
| `Context` | The `IResolverContext` of the field: path, arguments, items, variables, and services |
| `Member` | The schema member of the field. Use it to read the attributes of the C# member. |
| `Target` | The parent object. For a batch field, see [Directive kinds](#directive-kinds). |

Rules for a directive:

- Do not keep state in the directive object. Deepsea uses the same object for all the fields, and the fields can run in parallel.
- To find a bad value, use `Validate`. To find a bad field, use `ValidateField`. If the directive finds a different problem that the client must know, throw a `DeepseaException`. Deepsea adds the error to `errors`.
