# Know what the planner does

Deepsea runs a query in two steps: the *planner* makes a plan, and the *executor* runs it.
The planner does as much work as possible before the first resolver runs.
This section shows that work with examples. Each example has two queries:

- **Query**, or **Request** if it has variables: the query that the client sends.
- **What runs**: the same query after the planner. The executor does only this work.
  An example does not have this part if the planner removes only the excluded fields.

**Result** shows the full response, with `data` and `errors`.

The two queries have the same layout. Compare them line by line to see what the planner removed.

The examples use the [demo](https://hoangitk.github.io/deepsea/).

> [!NOTE]
> The planner does not write a JSON query. It makes a plan in memory.
> "What runs" shows the plan as a query, because a query is easier to read.

## Contents

- [The two steps](#the-two-steps)
- [See the plan of your query](#see-the-plan-of-your-query)
- [See all the work in one example](#see-all-the-work-in-one-example)
- [Fill in the values](#fill-in-the-values)
- [Find all the errors at the same time](#find-all-the-errors-at-the-same-time)
- [Skip the fields that the client excluded](#skip-the-fields-that-the-client-excluded)
- [Stop a query with two possible results](#stop-a-query-with-two-possible-results)
- [Set the order of the fields](#set-the-order-of-the-fields)
- [Connect a stored result with its reader](#connect-a-stored-result-with-its-reader)
- [Stop the fields that depend on a bad field](#stop-the-fields-that-depend-on-a-bad-field)
- [Tell the resolver which fields to load](#tell-the-resolver-which-fields-to-load)
- [Find the batch fields in nested lists](#find-the-batch-fields-in-nested-lists)
- [Run a repeated field one time](#run-a-repeated-field-one-time)
- [Work that the planner does not do yet](#work-that-the-planner-does-not-do-yet)

## The two steps

```text
query -> planner -> plan -> executor -> result
```

| The planner knows | The planner does not know |
| --- | --- |
| The query, the arguments, and the variables | The values that the resolvers return |
| The schema: members, types, unions, and directives | If an object is `null`, or how many items a list has |
| | The type of an object in a union |

The planner follows two rules:

- A bad field does not stop the good fields. The result has data and errors.
- The planner does not guess. If an object can have two results, the client gets `INVALID_QUERY`, and the object is `null`.

## See the plan of your query

`DeepseaRuntime.Explain` returns the plan of a query as JSON. It is the same plan that `ExecuteAsync` runs, but no resolver runs.
The [playground](01-get-started.md#use-the-playground) shows this plan in the tab **Plan**.

```csharp
JsonNode plan = runtime.Explain(request);
```

**Query**

```json
{
  "movie/search => films": {
    "title": true,
    "year": {
      "@include": false
    },
    "actors": {
      "gender": {
        "name": true
      }
    }
  }
}
```

**Plan**

```json
{
  "fields": [
    {
      "name": "movie/search",
      "form": "field",
      "alias": "films",
      "type": "[Deepsea.Tests.Movie]",
      "run": "call",
      "children": [
        {
          "name": "title",
          "form": "field",
          "type": "String?",
          "run": "property"
        },
        {
          "name": "year",
          "form": "field",
          "type": "Int?",
          "run": "property",
          "directives": {
            "@include": false
          },
          "skipped": true
        },
        {
          "name": "actors",
          "form": "field",
          "type": "[Deepsea.Tests.Actor]",
          "run": "call",
          "forEachItemOf": [
            "movie/search"
          ],
          "children": [
            {
              "name": "gender",
              "form": "field",
              "type": "Deepsea.Tests.Gender?",
              "run": "batch",
              "children": [
                {
                  "name": "name",
                  "form": "field",
                  "type": "String",
                  "run": "property"
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  "errors": []
}
```

The plan shows that `actors` has the N+1 problem, and that `gender` does not have it.

| Key | Content |
| --- | --- |
| `form` | `field`, `group` (`"info/"`), `prefix` (`"movie"` for root paths), `spread`, `return`, `fragment`, or `typename` |
| `run` | `property`: Deepsea reads a C# property. `call`: Deepsea calls a resolver. `batch`: Deepsea calls a batch field. |
| `forEachItemOf` | The lists for which Deepsea makes one call for each item. A `call` or a `batch` without this key gets one call. |
| `arguments` | The arguments that the client sent, with the values of the variables |
| `level` | The step of `@depends`. A field without this key is in step 0. |
| `skipped`, `invalid` | The executor does not run the field: the client excluded it, or it has an error |
| `errors` | The errors of the planner, in the same format as in the response |

- A repeated field is not in the plan, because the planner removes it. See [Run a repeated field one time](#run-a-repeated-field-one-time).
- A cache in a middleware can make fewer calls than the plan shows.
- The planner uses the declared types. If a derived type replaces a field, the calls can be different.

> [!NOTE]
> Use `Explain` for tools and tests. The format can change in each version.

## See all the work in one example

**Request**

```json
{
  "query": {
    "movie/byId": {
      "()": {
        "id": "$id"
      },
      "title": true,
      "actors": {
        "@include": "$withActors",
        "name": true
      }
    },
    "author/byId": {
      "()": {
        "id": 1
      },
      "nmae": true,
      "name": true
    },
    "author/search": {
      "id => x": true,
      "name => x": true
    },
    "movie/count": {
      "@depends": "author/search"
    }
  },
  "variables": {
    "id": 1,
    "withActors": false
  }
}
```

**What runs**

```json
{
  "query": {
    "movie/byId": {
      "()": {
        "id": 1
      },
      "title": true
    },
    "author/byId": {
      "()": {
        "id": 1
      },
      "name": true
    }
  }
}
```

| Part of the query | What the planner did |
| --- | --- |
| `"$id"` | Replaced the variable with `1` |
| `actors` | Removed it, because `$withActors` is `false` |
| `nmae` | Removed it, and reported `FIELD_NOT_FOUND` |
| `author/search` | Stopped it, because the two fields use the key `x`. Reported `INVALID_QUERY`. |
| `movie/count` | Stopped it, because `author/search` has an error. Reported `DEPENDENCY_FAILED`. |

**Result**

```json
{
  "data": {
    "movie/byId": {
      "title": "Phàm Nhân Tu Tiên"
    },
    "author/byId": {
      "name": "Vong Ngữ"
    },
    "author/search": null,
    "movie/count": null
  },
  "errors": [
    {
      "code": "FIELD_NOT_FOUND",
      "message": "Field 'nmae' not found on type 'Deepsea.Tests.Author'",
      "path": ["author/byId", "nmae"]
    },
    {
      "code": "INVALID_QUERY",
      "message": "Field 'name' and field 'id' both use 'x' in the result. Change the alias.",
      "path": ["author/search", "x"]
    },
    {
      "code": "DEPENDENCY_FAILED",
      "message": "Field 'movie/count' did not run because 'author/search' failed",
      "path": ["movie/count"]
    }
  ]
}
```

A field that the planner stopped stays in `data` with the value `null`.
A field that `@include` removed is not in `data`, and it does not give an error.

## Fill in the values

The planner replaces the variables. Then it reads the arguments, so the resolver gets a C# value.

**Request**

```json
{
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
```

**What runs**

```json
{
  "query": {
    "movie/byId": {
      "()": {
        "id": 1
      },
      "title": true
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "title": "Phàm Nhân Tu Tiên"
    }
  },
  "errors": []
}
```

## Find all the errors at the same time

The planner does not stop at the first error. The client can correct the full query one time.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": "abc"
    },
    "title": true
  },
  "author/byId": {
    "()": {
      "id": 1
    },
    "nmae": true,
    "name": true
  },
  "movie/count": true
}
```

**What runs**

```json
{
  "author/byId": {
    "()": {
      "id": 1
    },
    "name": true
  },
  "movie/count": true
}
```

**Result**

```json
{
  "data": {
    "movie/byId": null,
    "author/byId": {
      "name": "Vong Ngữ"
    },
    "movie/count": 2
  },
  "errors": [
    {
      "code": "FIELD_NOT_FOUND",
      "message": "Field 'nmae' not found on type 'Deepsea.Tests.Author'",
      "path": ["author/byId", "nmae"]
    },
    {
      "code": "DESERIALIZATION_ERROR",
      "message": "Bad argument 'id': the value must be of type 'Int'",
      "path": ["movie/byId"]
    }
  ]
}
```

`movie/byId` has a bad argument, so Deepsea does not call it. The database gets no query for it.

## Skip the fields that the client excluded

The planner reads `@include` with the values of the variables.
It also applies `@recurse` and [your directives that select fields](04-use-directives.md#select-fields-with-a-directive), so the plan shows the fields that they add.

**Request**

```json
{
  "query": {
    "movie/byId": {
      "()": {
        "id": 1
      },
      "title": true,
      "actors": {
        "@include": "$withActors",
        "name": true
      }
    }
  },
  "variables": {
    "withActors": false
  }
}
```

**What runs**

```json
{
  "query": {
    "movie/byId": {
      "()": {
        "id": 1
      },
      "title": true
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "title": "Phàm Nhân Tu Tiên"
    }
  },
  "errors": []
}
```

Deepsea does not call the `actors` resolver. The key `actors` is not in the result.

### An object to spread without fields

If the client excludes all the fields of an object with `...`, the object adds nothing to the result.
Thus the planner removes the object too.

**Request**

```json
{
  "query": {
    "movie/byId": {
      "()": {
        "id": 1
      },
      "actors": {
        "name": true,
        "...gender": {
          "name => genderName": {
            "@include": "$withGender"
          }
        }
      }
    }
  },
  "variables": {
    "withGender": false
  }
}
```

**What runs**

```json
{
  "query": {
    "movie/byId": {
      "()": {
        "id": 1
      },
      "actors": {
        "name": true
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

Deepsea does not call the `gender` resolver.

### Objects that run without fields

Some objects have an effect, also if the client excludes all their fields. The planner removes only the fields, and the object runs.

| Object | Why it runs |
| --- | --- |
| [An object with a key](#an-object-with-a-key) | The key is in the result |
| [A returned list](#a-returned-list) | The list replaces its parent object |
| [An object with a directive](#an-object-with-a-directive) | The directive needs the value |
| [A root path to spread](#a-root-path-to-spread) | The method can change data |

#### An object with a key

`"gender"` does not have `...`, so its key is in the result. `{}` tells the client that the actor has a gender.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "actors": {
      "name": true,
      "gender": {
        "name": {
          "@include": false
        }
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
      "actors": [
        {
          "name": "Hàn Lập",
          "gender": {}
        },
        {
          "name": "Nam Cung Uyển",
          "gender": {}
        }
      ]
    }
  },
  "errors": []
}
```

To remove the key too, put `@include` on the object: `"gender": { "@include": false, "name": true }`.

#### A returned list

The list replaces the movie. The result shows the number of actors.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "actors=>": {
      "name": {
        "@include": false
      }
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": [
      {},
      {}
    ]
  },
  "errors": []
}
```

#### An object with a directive

A custom directive can use the value for its own work. For example, `@log` writes the value to the log of the server:

```csharp
public sealed class LogDirective(ILogger<LogDirective> logger) : IInstructDirective
{
    public string Name => "log";

    public async ValueTask<object?> HandleAsync(DirectiveContext dctx, Func<ValueTask<object?>> next)
    {
        var value = await next();
        logger.LogInformation("{Member}: {Value}", dctx.Member.Path, value);
        return value;
    }
}
```

Thus Deepsea calls the `gender` resolver, but the result does not show it. The rule is the same for `@store`.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "actors": {
      "name": true,
      "...gender": {
        "@log": true,
        "name": {
          "@include": false
        }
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

#### A root path to spread

The client does not want the ID of the new movie, but Deepsea must create the movie.
The sample has 2 movies. `movie/count` shows that the third movie exists.

**Query**

```json
{
  "...movie/create": {
    "()": {
      "movie": {
        "title": "Dune",
        "year": 2021
      }
    },
    "id": {
      "@include": false
    }
  },
  "movie/count": {
    "@depends": "movie/create"
  }
}
```

**Result**

```json
{
  "data": {
    "movie/count": 3
  },
  "errors": []
}
```

To prevent the call, put `@include` on the root path: `"...movie/create": { "@include": false, ... }`.

## Stop a query with two possible results

If two fields use the same place in the result, the planner does not select one of them.
The object that contains the two fields is `null`, and its resolvers do not run. The other objects run.

### Two fields with the same key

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
        "name": true
      }
    }
  }
}
```

Each actor would have two values for `name`: the name of the actor, and the name of the gender.

**What runs**

```json
{
  "movie/byId": {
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
    "movie/byId": {
      "title": "Phàm Nhân Tu Tiên",
      "actors": null
    }
  },
  "errors": [
    {
      "code": "INVALID_QUERY",
      "message": "Field 'name' (in '...gender') and field 'name' both use 'name' in the result. Change the alias.",
      "path": ["movie/byId", "actors", "gender", "name"]
    }
  ]
}
```

Deepsea does not call the `actors` and `gender` resolvers.

To correct the query, write `"...gender": { "name => genderName": true }`.

The rule is the same for two aliases (`"id => x"` and `"title => x"`), and for a field in a fragment.
A field with `"@include": false` does not count.

### A value that replaces the full object

`"name=>"` replaces the full object with one value. Then the object cannot have a second field.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": true,
    "actors=>": {
      "name": true
    }
  },
  "movie/count": true
}
```

The client can want the title or the list of actors. The planner does not select one of them.

**What runs**

```json
{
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
      "code": "INVALID_QUERY",
      "message": "Field 'actors=>' cannot be together with field 'title': its value replaces the full object. Give 'actors' an alias.",
      "path": ["movie/byId", "actors"]
    }
  ]
}
```

Deepsea does not call the `movie/byId` and `actors` resolvers.

To correct the query, write `"actors"` in place of `"actors=>"`.

> [!NOTE]
> If the conflict is at the root of the query, `data` is `null` and no resolver runs.

## Set the order of the fields

The planner puts the fields into groups from `@depends`. The fields of one group run at the same time.
The order of the keys in the query has no effect on the groups. It sets only the order of the keys in the result.

**Query**

```json
{
  "movie/count": {
    "@depends": "movie/byId"
  },
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": true
  },
  "author/count": true
}
```

**What runs**

| Order | Fields |
| --- | --- |
| 1 | `movie/byId` and `author/count`, at the same time |
| 2 | `movie/count` |

**Result**

```json
{
  "data": {
    "movie/count": 2,
    "movie/byId": {
      "title": "Phàm Nhân Tu Tiên"
    },
    "author/count": 2
  },
  "errors": []
}
```

The planner also finds cycles and names that do not exist in `@depends`.

## Connect a stored result with its reader

A field can use the result of a different field with `@store` and `$store$`.
The value is not known before the query runs, but its type is. So the planner does this work:

1. It finds the field that stores the name, and the selected field in the path.
2. It puts the reader into a later group. The two fields do not need to be in the same object.
3. It compares the type of the stored field with the type of the parameter.

**Query**

```json
{
  "movie/byId => copy": {
    "()": {
      "id": "$store$.found.id"
    },
    "title": true
  },
  "movie/byId => first": {
    "()": {
      "id": "$store$.found.title"
    },
    "title": true
  },
  "movie/byId => second": {
    "()": {
      "id": "$store$.fuond.id"
    },
    "title": true
  },
  "movie": {
    "byId => original": {
      "()": {
        "id": 2
      },
      "@store": "found",
      "id": true,
      "title": true
    }
  }
}
```

**What runs**

| Order | Fields |
| --- | --- |
| 1 | `original` |
| 2 | `copy`, with the ID of `original` |

`first` and `second` do not run: a title is not a number, and no field stores the name `fuond`.

**Result**

```json
{
  "data": {
    "copy": {
      "title": "Vĩnh Sinh"
    },
    "first": null,
    "second": null,
    "movie": {
      "original": {
        "id": 2,
        "title": "Vĩnh Sinh"
      }
    }
  },
  "errors": [
    {
      "code": "DESERIALIZATION_ERROR",
      "message": "Bad argument 'id': the value must be of type 'Int', but \"$store$.found.title\" is 'String'",
      "path": ["first"]
    },
    {
      "code": "STORE_NOT_FOUND",
      "message": "No field of the query has \"@store\": \"fuond\", so \"$store$.fuond.id\" has no value.",
      "path": ["second"]
    }
  ]
}
```

See [Use a result in a different field with @store](04-use-directives.md#use-a-result-in-a-different-field-with-store).

## Stop the fields that depend on a bad field

If a field has an error, the fields that depend on it do not run.

**Query**

```json
{
  "movie/byId": {
    "()": {
      "movieId": 1
    },
    "title": true
  },
  "movie/count": {
    "@depends": "movie/byId"
  }
}
```

**What runs**

```json
{}
```

**Result**

```json
{
  "data": {
    "movie/byId": null,
    "movie/count": null
  },
  "errors": [
    {
      "code": "UNKNOWN_ARGUMENT",
      "message": "Unknown argument 'movieId' for 'movie/byId'",
      "path": ["movie/byId"]
    },
    {
      "code": "MISSING_ARGUMENT",
      "message": "Missing argument 'id'",
      "path": ["movie/byId"]
    },
    {
      "code": "DEPENDENCY_FAILED",
      "message": "Field 'movie/count' did not run because 'movie/byId' failed",
      "path": ["movie/count"]
    }
  ]
}
```

If the field fails when it runs, the executor does the same check. See [Use directives](04-use-directives.md).

This also applies if the field does not exist in the schema:

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "nope": true,
    "title": {
      "@depends": "nope"
    }
  }
}
```

**Result**

```json
{
  "data": {
    "movie/byId": {
      "title": null
    }
  },
  "errors": [
    {
      "code": "DEPENDENCY_FAILED",
      "message": "Field 'title' did not run because 'nope' failed",
      "path": ["movie/byId", "title"]
    },
    {
      "code": "FIELD_NOT_FOUND",
      "message": "Field 'nope' not found on type 'Deepsea.Tests.Movie'",
      "path": ["movie/byId", "nope"]
    }
  ]
}
```

If the field is not in the query, the error is `DEPENDS_NOT_FOUND`.

## Tell the resolver which fields to load

The plan has only the fields that Deepsea runs. A resolver can read them with `GetFields()`.
Thus the resolver can load only the necessary columns from the database.

`GetFields()` does not return the fields that have an error or that the client excluded.
See [Read the selected fields](03-define-the-schema.md#read-the-selected-fields).

## Find the batch fields in nested lists

The planner knows which batch fields are in a list in a list. It does not know the parent objects, because the query did not run.
So the planner and the executor share the work:

1. The planner marks the nested lists and objects that contain a batch field.
   It does not mark them if one of their fields uses `@depends` or a custom directive that is not `Pure`.
2. The executor collects the parent objects of the marked fields from all the lists. Then it calls the batch field one time.

This is not an error, so the planner does not report it.
See [When Deepsea makes more than one call](03-define-the-schema.md#when-deepsea-makes-more-than-one-call).

## Run a repeated field one time

An object and its fragment can select the same field. The planner removes one of the two fields from the plan.
This example uses the `PatientApp` sample.

**Query**

```json
{
  "order/search": {
    "orderCode": true,
    "...Lab": {
      "orderCode": true,
      "specimenType": true
    }
  }
}
```

**What runs**

```json
{
  "order/search": {
    "orderCode": true,
    "...Lab": {
      "specimenType": true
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
        "orderCode": "LAB001",
        "specimenType": "Blood"
      },
      {
        "orderCode": "IMG001"
      },
      {
        "orderCode": "PROC001"
      }
    ]
  },
  "errors": []
}
```

The result is the same as without this step, but Deepsea reads `orderCode` one time for the lab order, not two times.
This saves work if the field has a resolver, for example a field that reads the database.
If the field fails, there is one error, with the `path` of the field that ran.

### A repeated field that stays

In this query, `specimenType` waits for the `orderCode` field in the fragment:

```json
{
  "order/search": {
    "orderCode": true,
    "...Lab": {
      "orderCode": true,
      "specimenType": {
        "@depends": "orderCode"
      }
    }
  }
}
```

`@depends` refers only to fields at the same level. If the planner removed `orderCode` from `...Lab`, `specimenType` would have no field to wait for.
So the two fields stay in the plan, and Deepsea reads `orderCode` two times for the lab order. The result is the same as above.

The two fields stay in these cases:

| Case | Example | Why |
| --- | --- | --- |
| A different field waits for the field | `"specimenType": { "@depends": "orderCode" }` | See the example above. |
| The field waits for a different field | `"orderCode": { "@depends": "id" }` | The field must run after its sibling. |
| The fragment waits for a field | `"...Lab": { "@depends": "id", "orderCode": true }` | The fragment does not run if `id` fails. |
| A field waits for the fragment | `"id": { "@depends": "...Lab" }` | `id` must not run if a field in the fragment fails. |
| The type of the fragment declares the property again | An `override` property | The value is the same, but the two properties can have different policies. |

If `Lab` has its own extension field with the same name, it replaces the field in the two places. So this is also a repeated field.
See [Replace a field in a derived type](03-define-the-schema.md#replace-a-field-in-a-derived-type).

If the arguments, the directives, or the selected fields are different, the query has two possible results.
See [Stop a query with two possible results](#stop-a-query-with-two-possible-results).

## Work that the planner does not do yet

This work needs data that only the resolvers have.

| Example | What occurs now | Why | What you can do |
| --- | --- | --- | --- |
| A query that costs too much | `MaxDepth` limits only the number of levels. | The planner does not know the number of items in a list. | Limit `take`, and use a rate limit. See [Limit queries](06-operate.md#limit-queries). |
