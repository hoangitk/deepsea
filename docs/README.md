# Deepsea user guide

Deepsea is a query language for .NET. A query is a JSON object.
The result has the same shape as the query.

This guide tells you how to use Deepsea in a real application.
Each section has a query, the result, and the server code.

> [!NOTE]
> Deepsea is in preview. The API can change before version 1.0.

## Start here

If you are new to Deepsea, read the guide in this order:

1. [Get started](01-get-started.md). Install Deepsea and send your first query.
2. [Write queries](02-write-queries.md). Learn the full query syntax.
3. [Define the schema](03-define-the-schema.md). Expose your services and types.

Then read the other sections when you need them.

## Contents

| File | What you learn |
| --- | --- |
| [01 - Get started](01-get-started.md) | What Deepsea is. How to install it. How to send your first query. |
| [02 - Write queries](02-write-queries.md) | Fields, arguments, aliases, variables, root groups, unions, and fragments. |
| [03 - Define the schema](03-define-the-schema.md) | `[Root]`, `[Member]`, `[FromDI]`, extension fields, batch fields, unions, and introspection. |
| [04 - Use directives](04-use-directives.md) | Built-in directives, `@depends`, `@store`, data masks, and custom directives. |
| [05 - Use middleware](05-use-middleware.md) | The pipeline order, custom middleware, field gates, and examples. |
| [06 - Operate](06-operate.md) | Errors, query limits, performance, and security. |
| [07 - Recipes](07-recipes.md) | Complete solutions for real tasks. |
| [08 - Reference](08-reference.md) | Query cheatsheet, API, error codes, glossary, and FAQ. |
| [09 - Know what the planner does](09-planner.md) | The work before the first resolver runs, with examples, and the work that the planner does not do yet. |
| [10 - Compare with graphql-aspnet](10-compare-with-graphql-aspnet.md) | How the approach of Deepsea works next to the library that inspired it, with a benchmark. |
| [11 - PiiGates](11-pii-gates.md) | How to protect personal data with an attribute and a policy, and how to write a similar field gate. |
| [12 - PhiGates](12-phi-gates.md) | How to protect the fields of a JSON file, and how to write a similar field gate. |

## Quick links

- [Query cheatsheet](08-reference.md#query-cheatsheet)
- [Error codes](08-reference.md#error-codes)
- [Glossary](08-reference.md#glossary)
- [Online playground](https://hoangitk.github.io/deepsea/)

## Sample data

Most examples use the movies or the patients of the [online playground](https://hoangitk.github.io/deepsea/).
It runs in your browser, so you can try the queries without a server. See [Try the demo](01-get-started.md#try-the-demo).
