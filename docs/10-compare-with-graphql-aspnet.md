# Compare Deepsea with graphql-aspnet

The batch fields of Deepsea come from [graphql-aspnet](https://graphql-aspnet.github.io/).
This page examines how the approach of Deepsea works next to the library that inspired it.

> [!NOTE]
> This page does not help you to select a library. Deepsea and GraphQL have different styles, and each style has its own purpose.
> The numbers help the development of Deepsea: they show which ideas work, and which parts can improve.

## Contents

- [What we learned](#what-we-learned)
- [What the benchmark measures](#what-the-benchmark-measures)
- [Results](#results)
- [What changed after the first run](#what-changed-after-the-first-run)
- [Know the limits of the numbers](#know-the-limits-of-the-numbers)
- [Two styles](#two-styles)
- [Next questions](#next-questions)

## What we learned

- In this benchmark, Deepsea is about 5 to 8 times faster than graphql-aspnet for one object, and 7 to 26 times faster for lists. The resolvers are fast.
- Deepsea allocates about 70% to 95% less memory for lists, and about 25% to 50% less for one object.
- The first run of this benchmark showed that Deepsea made a context and many tasks for each value. Now it reads a property directly. See [What changed after the first run](#what-changed-after-the-first-run).
- The idea of the batch field works equally well in the two libraries. They make the same number of resolver calls.
- Deepsea has no cache for its plans. A plan for a small query is cheap, so a cache would save only a few microseconds.
- If the resolvers are slow, the two libraries need the same time. Most of the time is then in the resolvers, for example in the database.

## What the benchmark measures

The time starts with the text of the JSON request body, and stops with the bytes of the JSON response body.
It includes a new DI scope for each request. It does not include HTTP.

The two libraries use the same data and the same C# methods (`SharedResolvers.cs`).
Before each run, the program makes sure that the data in the results and the number of resolver calls are the same.

| Case | Query | Resolver calls |
| --- | --- | --- |
| `1 object` | 3 fields of 1 movie | 1 |
| `list of 1000` | 3 fields of 1000 movies | 1 |
| `2 levels` | 100 movies, with 10 actors for each movie | 2 |
| `3 levels` | 100 movies, with 10 actors for each movie, and the gender of each actor | 3 |
| `4 slow fields` | 4 root fields. Each resolver waits for 20 ms. | 4 |

For example, this is the case `2 levels` for the two libraries:

```json
{
  "q": {
    "movies": {
      "()": {
        "take": 100
      },
      "title": true,
      "actors": {
        "id": true,
        "name": true
      }
    }
  }
}
```

```graphql
query {
  movies(take: 100) {
    title
    actors {
      id
      name
    }
  }
}
```

## Results

The time is the median. Less is better.

| Case | Deepsea | graphql-aspnet | graphql-aspnet with query cache |
| --- | --- | --- | --- |
| `1 object` | 0.013 ms | 0.10 ms (7.7x) | 0.062 ms (4.8x) |
| `list of 1000` | 0.38 ms | 9.63 ms (26x) | 9.96 ms (26x) |
| `2 levels` | 0.49 ms | 8.03 ms (16x) | 10.5 ms (21x) |
| `3 levels` | 1.58 ms | 12.3 ms (7.8x) | 11.0 ms (7.0x) |
| `4 slow fields` | 20.8 ms | 20.9 ms (1.0x) | 20.7 ms (1.0x) |

This is the memory that one request allocates:

| Case | Deepsea | graphql-aspnet | graphql-aspnet with query cache |
| --- | --- | --- | --- |
| `1 object` | 20 KB | 38 KB | 26 KB |
| `list of 1000` | 426 KB | 8436 KB | 8425 KB |
| `2 levels` | 682 KB | 7202 KB | 7648 KB |
| `3 levels` | 2709 KB | 9649 KB | 8973 KB |
| `4 slow fields` | 35 KB | 54 KB | 33 KB |

The results show this:

- The query cache of graphql-aspnet helps small queries. It has almost no effect on lists, because most of the work is then for each value.
- With the cache, graphql-aspnet and Deepsea allocate almost the same memory for `4 slow fields`. Deepsea makes a new plan for each request, also for the same query.
- In `4 slow fields`, the two libraries run the root fields in parallel: 4 fields of 20 ms need 21 ms, not 80 ms.

> [!NOTE]
> Versions: `GraphQL.AspNet` 1.5.0, .NET 10.0.16, and BenchmarkDotNet 0.15.8.
> Computer: a virtual Linux computer with 4 cores (Intel Xeon, 2.1 GHz). Date: December 2026.

## What changed after the first run

The first run used 4251 KB for `list of 1000`. This was about 1.4 KB for each value.
More than 98% of the memory came from the executor: tasks, contexts, paths, and lambdas for each value, also if nothing used them.

| Case | Time before | Time now | Memory before | Memory now |
| --- | --- | --- | --- | --- |
| `1 object` | 0.020 ms | 0.013 ms | 37 KB | 20 KB |
| `list of 1000` | 2.12 ms | 0.38 ms | 4251 KB | 426 KB |
| `2 levels` | 1.85 ms | 0.49 ms | 3519 KB | 682 KB |
| `3 levels` | 3.35 ms | 1.58 ms | 5742 KB | 2709 KB |

A later step gave most of the last part, from 692 KB to 426 KB for `list of 1000`.
An item of a list now makes its own context and path only if one of its fields needs them.

For `1 object`, most of the memory came from the planner, not from the executor.
The planner made lists for `@depends`, fragments, and repeated fields, also if the query did not use them. Now it skips these steps.
This halved the time and the memory of a plan: from 21 KB to 10 KB for `1 object`.

Deepsea reads a property directly only if no directive, middleware, or field gate needs to see it.
See [Keep middleware fast](06-operate.md#keep-middleware-fast).

## Know the limits of the numbers

- **A real application has a smaller difference.** If the database needs 20 ms, a small query is only about 0.1 ms faster.
- **The numbers change between runs.** In two runs of the same code, the ratio for `list of 1000` was 22 and 19. Three later runs, with changes in Deepsea, gave 24, 17, and 18.
  In the run on this page, graphql-aspnet was slower than in the run before it, with the same code. So a part of the higher ratio is not from Deepsea.
  Use the ratio, not the exact time.
- **The benchmark has no middleware and no field gate.** If one of them runs for the properties, Deepsea needs more time and memory. See [Keep middleware fast](06-operate.md#keep-middleware-fast).
- **graphql-aspnet does more work.** It follows the GraphQL specification. Deepsea does not have to follow it.
- **The benchmark sends one request at a time.** It does not measure many requests at the same time.
- **The comparison is only with graphql-aspnet.** It tells nothing about other GraphQL libraries, for example Hot Chocolate.
- The benchmark does not tell *why* one library is faster. That needs a profiler.
- **The code of the benchmark is not public yet.** So you cannot run it on your computer.

## Two styles

The two libraries start from different ideas. A difference in this table is a choice, not a fault.

| Subject | Deepsea | graphql-aspnet |
| --- | --- | --- |
| Query | JSON | GraphQL language |
| Client tools | Plain JSON | GraphQL tools, for example Apollo and Relay |
| Root fields | The public methods of a class | The methods of a `GraphController` with an attribute |
| Batch field | `Register<T>(name, delegate, DeepseaMemberType.Batch)` | `[BatchTypeExtension]` on a controller method |
| Data from a batch field | A dictionary with the parents as keys | A dictionary with the parents as keys |
| Order of the fields that change data | The client uses `@depends` | Mutations, as in the GraphQL specification |
| Query cache | No | Yes (`AddGraphQLLocalQueryCache`) |
| Query limits | `MaxDepth` | `MaxQueryDepth`, `MaxQueryComplexity`, and `QueryTimeout` |
| Subscriptions | No | Yes (`GraphQL.AspNet.Subscriptions`) |
| Personal data for each item | `PiiFieldGate` | Your own code |

## Next questions

- How can `3 levels` use less memory? Each object in a list still has its own steps, so that the batch fields can wait.
- What is the result with many requests at the same time?
- What is the result for Hot Chocolate?
