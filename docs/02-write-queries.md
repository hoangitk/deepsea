# Write queries

This section tells you how to write a Deepsea query.
Each part shows a query, the result, and the rules.

The examples use the demo, which runs in your browser. See [Try the demo](01-get-started.md#try-the-demo).
Each example has these parts:

- **Query** is the value of the `query` field in the request.
- **Request** is the full body of the request. The example shows it if the query has `variables`.
- **Result** is the full response, with `data` and `errors`.

## Contents

- [The parts of a query](#the-parts-of-a-query)
- [Select fields](#select-fields)
- [Use true only for a scalar](#use-true-only-for-a-scalar)
- [Send arguments](#send-arguments)
- [Use variables](#use-variables)
- [Rename a field](#rename-a-field)
- [Return one value](#return-one-value)
- [Spread an object](#spread-an-object)
- [Group fields](#group-fields)
- [Group root paths](#group-root-paths)
- [Call the same member two times](#call-the-same-member-two-times)
- [Get the type name](#get-the-type-name)
- [Query a union](#query-a-union)
- [Use directives](#use-directives)
- [Summary](#summary)

## The parts of a query

A query is a JSON object. Each key in the object has one of these functions:

| Key | Function | Example |
| --- | --- | --- |
| A root path | Calls a member of a service | `"movie/byId"` |
| A field name | Selects a field of the result | `"title"` |
| `"()"` | Gives the arguments of the member | `"()": { "id": 1 }` |
| `name => alias` | Renames the field in the result | `"title => name"` |
| `name=>` | Returns the value of the field in place of the object | `"name=>"` |
| `...name` | Puts the fields of the object into its parent | `"...gender"` |
| `@name` | Applies a directive | `"@upper": true` |
| `"...Type"` | Selects fields of one type in a union | `"...Lab"` |
| `"__typename"` | Gets the name of the type | `"__typename": true` |

A value in the query has one of these functions:

| Value | Function |
| --- | --- |
| `true` | Select the field. It must be a scalar. |
| `{ ... }` | Select the field and its child fields. |
| `"@directive"` | Select the field and apply a directive. |
| `"$name"` | Use a variable (only in `"()"`). |

## Select fields

Write the name of each field that you want. Set the value to `true`.

**Query**

```json
{
  "movie/byId": {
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
    "movie/byId": {
      "title": "Phàm Nhân Tu Tiên",
      "year": 2020
    }
  },
  "errors": []
}
```

To select the fields of a nested object, use an object as the value:

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": true,
    "actors": {
      "name": true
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
      "actors": [
        {
          "name": "Hàn Lập"
        },
        {
          "name": "Nam Cung Uyển"
        }
      ]
    }
  },
  "errors": []
}
```

If the field is a list, Deepsea applies the selection to each item in the list.

Rules:

- Field names are not case-sensitive. `"title"` and `"Title"` select the same field.
- The result uses the key as you write it in the query. `"Title": true` gives `"Title"` in the result.
  Write the keys in camel case to get a camel case result.
- If a field does not exist, you get a `FIELD_NOT_FOUND` error. The other fields return their values.
- If all the fields that you select do not exist, the object is `null`. Deepsea does not call the resolver.
- Do not write the same key two times in an object. You get `INVALID_QUERY`.
- The value of a field must be `true`, an object, or a directive. All other values, also `false` and `null`, give `INVALID_QUERY`.
  To skip a field, use [`"@include": false`](04-use-directives.md#skip-a-field-with-include).

## Use true only for a scalar

Use `true` for a *scalar*: a number, a text, a date, a Boolean, or an enum. You can also use it for a list or a dictionary of scalars.
If a field gives an object, or a list of objects, select its fields.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": true,
    "authors": true,
    "actors": {
      "name": true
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
      "authors": null,
      "actors": [
        {
          "name": "Hàn Lập"
        },
        {
          "name": "Nam Cung Uyển"
        }
      ]
    }
  },
  "errors": [
    {
      "code": "UNPROJECTED_NON_SCALAR",
      "message": "The type of 'authors' is '[Deepsea.Tests.Author]', which is not a scalar. Select its fields, for example \"authors\": { \"id\": true }.",
      "path": ["movie/byId", "authors"]
    }
  ]
}
```

The same rule applies to a root path and to a fragment. `"movie/search": true` and `"...Lab": true` are errors.

- There is no short form for "all the fields". The result has only the fields that you write.
  So a new field on the server does not change your result.
- A field can also give a [JSON value](08-reference.md#json-values), and it is a scalar. `true` gives the full value.

> [!NOTE]
> Deepsea finds this error before it calls the resolver of the field.

## Send arguments

Put the arguments of a member in the `"()"` key.
The names of the arguments are the names of the C# parameters.

**Query**

```json
{
  "movie/search": {
    "()": {
      "filter": {
        "title": "sinh"
      }
    },
    "title": true
  }
}
```

**Result**

```json
{
  "data": {
    "movie/search": [
      {
        "title": "Vĩnh Sinh"
      }
    ]
  },
  "errors": []
}
```

The server method for this query is:

```csharp
[Member("search")]
public Task<IEnumerable<Movie>> SearchAsync(Filter? filter = default, CancellationToken cancellationToken = default)
```

Deepsea converts the JSON value to the type of the parameter (`Filter` in this example).

Rules:

- If a required argument is not in `"()"`, you get `MISSING_ARGUMENT`.
  A parameter is required if it has no default value and it is not nullable.
- If `"()"` has an argument that the method does not have, you get `UNKNOWN_ARGUMENT`.
- If Deepsea cannot convert the value, you get `DESERIALIZATION_ERROR`. For example, `"id": "abc"` for an `int` parameter.
- An object in an argument can have only the fields that the server reads. For example, `"filter": { "titel": "Dune" }` gives `DESERIALIZATION_ERROR`.
  Without this error, the server would ignore the filter and return all the movies.
- The client does not send `CancellationToken`, `[FromDI]` parameters, or DI services. Deepsea supplies them.
  For more information, see [Define the schema](03-define-the-schema.md).

Fields of a type can also have arguments:

**Query**

```json
{
  "movie/search": {
    "title": true,
    "authors": {
      "()": {
        "filter": {
          "name": "vong"
        }
      },
      "name": true
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/search": [
      {
        "title": "Phàm Nhân Tu Tiên",
        "authors": [
          {
            "name": "Vong Ngữ"
          }
        ]
      },
      {
        "title": "Vĩnh Sinh",
        "authors": []
      }
    ]
  },
  "errors": []
}
```

## Use variables

A variable keeps the values out of the query.
Then the client can use the same query again with different values.

1. In `"()"`, write `"$name"` as the value of the argument.
2. In the request, put the value in `variables`.

**Request**

```json
{
  "query": {
    "movie/search": {
      "()": {
        "filter": "$filter"
      },
      "title": true
    }
  },
  "variables": {
    "filter": {
      "title": "phàm"
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/search": [
      {
        "title": "Phàm Nhân Tu Tiên"
      }
    ]
  },
  "errors": []
}
```

Rules:

- If the variable is not in `variables`, you get `VARIABLE_NOT_FOUND`.
- The value of a variable is data. A variable cannot refer to another variable.
- A variable can be inside an object or a list: `"()": { "filter": { "title": "$title" } }`.
- A directive value can be a variable: `"year": { "@include": "$showYear" }`.
- `"$store$.name"` is not a variable. It is the result of a different field. See [Use a result in a different field with @store](04-use-directives.md#use-a-result-in-a-different-field-with-store).

> [!NOTE]
> In a query, Deepsea treats each string that starts with `$` as a variable.
> To send a text that starts with `$`, put the text in `variables`, for example `"variables": { "text": "$5.00" }`.

## Rename a field

To give a field a different name in the result, write `"name => alias"`.

**Query**

```json
{
  "movie/search": {
    "title => name": true,
    "year => releasedIn": true
  }
}
```

**Result**

```json
{
  "data": {
    "movie/search": [
      {
        "name": "Phàm Nhân Tu Tiên",
        "releasedIn": 2020
      },
      {
        "name": "Vĩnh Sinh",
        "releasedIn": 2022
      }
    ]
  },
  "errors": []
}
```

The alias is the key in the result. Deepsea does not change the alias to camel case.
An alias cannot contain `/`. To make an object, see [Group fields](#group-fields).

Two fields in the same object cannot have the same key in the result. You get `INVALID_QUERY`, and the object is `null`.

## Return one value

To return one field in place of the full object, write `"name=>"` (an arrow with no alias).
The value of the field replaces the object that contains it, also if the value is `null`.

The arrow has the same function as in an alias: the name on the right is the key in the result.

| Query key | On the right | Result |
| --- | --- | --- |
| `"title => name"` | `name` | The value has the key `name` |
| `"title=>"` | Nothing | The value has no key, so the value is the result |

A field with `=>` must be alone. If there is a different field in the object, you get `INVALID_QUERY`, and the object is `null`.
To put the fields of an object next to the other fields, see [Spread an object](#spread-an-object).

### Make a list of values

**Query**

```json
{
  "movie/search": {
    "title": true,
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
    "movie/search": [
      {
        "title": "Phàm Nhân Tu Tiên",
        "actors": ["Hàn Lập", "Nam Cung Uyển"]
      },
      {
        "title": "Vĩnh Sinh",
        "actors": ["Phương Hàn"]
      }
    ]
  },
  "errors": []
}
```

Each actor is a string, not an object. This is useful for a drop-down list or a tag list.

### Return a root path

At the root, the value replaces the full `data`.

**Query**

```json
{
  "movie/byId=>": {
    "()": {
      "id": 1
    },
    "title": true
  }
}
```

**Result**

```json
{
  "data": {
    "title": "Phàm Nhân Tu Tiên"
  },
  "errors": []
}
```

### Select one of two values

A field with `"@include": false` does not count. Thus a client can select one of two fields with a variable:

**Request**

```json
{
  "query": {
    "movie/search": {
      "title=>": {
        "@include": "$byTitle"
      },
      "year=>": {
        "@include": "$byYear"
      }
    }
  },
  "variables": {
    "byTitle": true,
    "byYear": false
  }
}
```

**Result**

```json
{
  "data": {
    "movie/search": ["Phàm Nhân Tu Tiên", "Vĩnh Sinh"]
  },
  "errors": []
}
```

## Spread an object

To put more than one field of an object into its parent object, write three dots before the name: `"...gender"`.
The most usual use of `...` is to select the fields of one type in a [union](#query-a-union). Here, it has the same function for a field.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": true,
    "actors": {
      "name": true,
      "...gender": {
        "id => genderId": true,
        "name => genderName": true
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
      "title": "Phàm Nhân Tu Tiên",
      "actors": [
        {
          "name": "Hàn Lập",
          "genderId": 1,
          "genderName": "Male"
        },
        {
          "name": "Nam Cung Uyển",
          "genderId": 2,
          "genderName": "Female"
        }
      ]
    }
  },
  "errors": []
}
```

Without `...`, the two fields are in an object with the key `gender`.

> [!TIP]
> If you need only one field, do not spread the object. Write `"gender": { "name=>": true }`. The result is `"gender": "Male"`.
> See [Return one value](#return-one-value).

Rules:

- The value must be an object. A scalar or a list has no fields to spread, so you get `INVALID_QUERY`.
- If the object is `null`, it adds no fields to the parent.
- You can also spread a root path: `"...movie/byId": { "()": { "id": 1 }, "title": true }`.
- `"...gender"` has no name in the result, so it cannot have an alias. `"@depends"` can use `"gender"` or `"...gender"`.
- If the name is a field and also a type of the union, you get `INVALID_FRAGMENT`.
- If the client excludes all the fields of the object, Deepsea does not run the object.
  See [Skip the fields that the client excluded](09-planner.md#skip-the-fields-that-the-client-excluded).

Two fields cannot use the same key. Deepsea finds them before it runs the query:

| Query | Result |
| --- | --- |
| `"name": true, "...gender": { "name": true }` | `INVALID_QUERY`. The two fields use the key `name`. The object is `null`, and Deepsea does not run it. |
| `"name": true, "...gender": { "name => genderName": true }` | Correct. The alias gives the second field its own key. |

## Group fields

A *group* is an object in the result that has no resolver.
To make a group, write a name with `/` at the end: `"info/": { ... }`.
The query has the same shape as the result.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": true,
    "info/": {
      "year": true,
      "description => text": true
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
      "info": {
        "year": 2020,
        "text": "Phàm Nhân Tu Tiên (2020)"
      }
    }
  },
  "errors": []
}
```

`Movie` does not have an `info` field. Deepsea makes the `info` object, and its fields are fields of the same movie.
The `/` tells Deepsea that this is a group. Without the `/`, `info` must be a field of `Movie`.
Thus a misspelled name of a field gives `FIELD_NOT_FOUND`.

### Get the ID without a call to the related field

A client frequently needs only the ID of a related object. Deepsea does not know that `gender.id` is the same as `genderId`,
so `"gender": { "id": true }` calls the `gender` resolver. If the type has the ID, use a group:

| Query | Result | Call to the `gender` resolver |
| --- | --- | --- |
| `"gender": { "id": true, "name": true }` | `"gender": { "id": 1, "name": "Male" }` | Yes |
| `"gender/": { "genderId => id": true }` | `"gender": { "id": 1 }` | No |

The layout of the result is the same, so the client can use the same type for the two queries.

Rules:

- A group can contain a group: `"a/": { "b/": { "year": true } }`.
- A group must have fields. It can have `@include`, `@depends`, and your directives that skip a field, but no arguments and no other directives.
- Two fields cannot use the same place in the result, for example `"gender": { ... }` and `"gender/": { ... }`.
  You get `INVALID_QUERY`, and the object that contains them is `null`.
- If the value is `null`, the object stays: `"gender": { "id": null }`.
- An object and its fragment can both have `"info/"`. Deepsea puts the fields into one object.
- To run a field after the group, use the name of the group: `"@depends": "info"`.
  In the group, `@depends` refers only to the fields of the group.
- An alias cannot have `/`, and a group cannot have `=>`. `"year => info/year"` and `"info/ => x"` give `INVALID_QUERY`.
- A dot in an alias is a normal character. `"year => info.year"` gives the key `info.year`, and not an object.
- You can also use this with root paths: `"stats/": { "movie/count => movies": true }`.

> [!NOTE]
> The position of `/` tells its function:
>
> - Between two names, it is a part of a path in the schema: `"movie/byId"`. The key in the result is also `movie/byId`.
> - At the end, it makes a group with your own name: `"info/"`. The key in the result is `info`.

## Group root paths

Root paths can share a prefix, for example `movie/byId` and `movie/count`.
You can write the prefix one time. Then the group has the name of the prefix, without `/`:

**Query**

```json
{
  "movie": {
    "byId": {
      "()": {
        "id": 2
      },
      "title": true
    },
    "count": true
  },
  "author": {
    "count": true
  }
}
```

**Result**

```json
{
  "data": {
    "movie": {
      "byId": {
        "title": "Vĩnh Sinh"
      },
      "count": 2
    },
    "author": {
      "count": 2
    }
  },
  "errors": []
}
```

The two forms are equal. Select the form that gives the result shape that you want:

| Query key | Result key |
| --- | --- |
| `"movie/count": true` | `"movie/count": 2` |
| `"movie": { "count": true }` | `"movie": { "count": 2 }` |

Without `/`, the name must be the start of a root path. A different name gives `MEMBER_NOT_FOUND`.
To put root paths into an object with your own name, use `"stats/": { ... }`. See [Group fields](#group-fields).
In such a group, write the full path. `"movie/": { "count": true }` gives `MEMBER_NOT_FOUND`, because `movie/` is your own name, and not the prefix.

## Call the same member two times

To call a member two times with different arguments, give each call an alias.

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
      "id": 2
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
    "second": {
      "title": "Vĩnh Sinh"
    }
  },
  "errors": []
}
```

Deepsea runs `first` and `second` in parallel.
For more information, see [Performance](06-operate.md#improve-performance).

## Get the type name

To get the name of the type of an object, select `__typename`.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "__typename": true,
    "title": true
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "__typename": "Deepsea.Tests.Movie",
      "title": "Phàm Nhân Tu Tiên"
    }
  },
  "errors": []
}
```

It is the full name of the type, with the namespace. The server can give a type a shorter name.
See [Names](03-define-the-schema.md#names).

`__typename` is most useful with unions.

## Query a union

A *union* is a field that can return different types.
For example, a medical order can be a lab order, an imaging order, or a procedure order.

To select the fields of one type, write `"...TypeName"`.
Deepsea applies the selection only if the object has that type.

**Query**

```json
{
  "order/search": {
    "__typename": true,
    "id": true,
    "orderCode": true,
    "...Lab": {
      "specimenType": true
    },
    "...Imaging": {
      "modality": true
    },
    "...Procedure": {
      "procedureName": true
    }
  }
}
```

**Result**

```json
{
  "data": {
    "order/search": [
      {
        "__typename": "Lab",
        "id": 1,
        "orderCode": "LAB001",
        "specimenType": "Blood"
      },
      {
        "__typename": "Imaging",
        "id": 2,
        "orderCode": "IMG001",
        "modality": "X-ray"
      },
      {
        "__typename": "Procedure",
        "id": 3,
        "orderCode": "PROC001",
        "procedureName": "Surgery"
      }
    ]
  },
  "errors": []
}
```

Rules:

- Fields outside a fragment (`id`, `orderCode`) are common to all the types.
- The fields of a fragment move into the object. The result does not have a `...Lab` key.
- Select the fields of each type by name. `"...Lab": true` gives `UNPROJECTED_NON_SCALAR`.
- You can select the same field in the object and in a fragment. Deepsea runs it one time. A different field with the same key gives `INVALID_QUERY`, and the object is `null`.
- A field has the same value in the object and in a fragment, also if the type has its own field with this name.
- A fragment can have `"...gender"`, but not `"name=>"`. The fields of a fragment go into the object, so there is no object to replace.
- If the type name is not in the union, you get `INVALID_FRAGMENT`.

This example uses the `PatientApp` sample. To make a union on the server, see [Register unions](03-define-the-schema.md#register-unions).

## Use directives

A directive changes how Deepsea gets or returns a field.
There are two ways to write a directive:

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": "@upper",
    "year": {
      "@include": false
    }
  }
}
```

```json
{
  "movie/byId": {
    "title": "PHÀM NHÂN TU TIÊN"
  }
}
```

- Use `"field": "@name"` for a directive without a value.
- Use `"field": { "@name": value }` for a directive with a value, or for more than one directive.
- With `"@include": false`, the field is not in the result.

For all the directives, see [Use directives](04-use-directives.md).

## Summary

For a one-page list of the syntax, see the [query cheatsheet](08-reference.md#query-cheatsheet).
