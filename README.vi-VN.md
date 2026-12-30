# 🌊 Deepsea - Ngôn ngữ truy vấn hướng JSON gọn nhẹ, mang cảm giác GraphQL

[![NuGet](https://img.shields.io/nuget/v/Deepsea)](https://www.nuget.org/packages/Deepsea)
[![GitHub](https://img.shields.io/badge/github-hoangitk%2Fdeepsea-181717?logo=github)](https://github.com/hoangitk/deepsea)
[![License](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![.NET 10+](https://img.shields.io/badge/.NET-10.0%2B-512BD4)](https://dotnet.microsoft.com/)

> 🚧 **Lưu ý**: Deepsea đang ở phiên bản **preview** - API có thể thay đổi. Mã nguồn chưa được công khai.

> ▶️ **Dùng thử ngay**: [playground online](https://hoangitk.github.io/deepsea/) chạy trong trình duyệt, không cần cài đặt gì.

> 🌐 Language: **Tiếng Việt** | [English](https://github.com/hoangitk/deepsea/blob/main/README.md)

**Deepsea** là ngôn ngữ truy vấn hướng JSON gọn nhẹ, mang cảm giác GraphQL.

_Bạn đã bao giờ muốn cái chất GraphQL mà không cần học một DSL mới? Deepsea chính là câu trả lời - một ngôn ngữ truy vấn dựng trên chính JSON bạn đã biết. Client dựng query bằng object native: không template string, dễ diff, lint, cache._

## Mục tiêu thiết kế

Deepsea được thiết kế với trọng tâm là tính tinh gọn và dễ tích hợp:

- **JSON-first**: mọi truy vấn đều là một JSON object hợp lệ.
- **Không tạo thêm bề mặt DSL phức tạp cho client**: query có thể được dựng trực tiếp bằng object native.
- **Shape dữ liệu rõ ràng**: kết quả trả về đi theo projection đã yêu cầu.
- **Khả năng mở rộng theo pipeline**: middleware, directives, batching phối hợp cùng nhau.
- **Báo lỗi sớm**: planner tìm ra lỗi của query trước khi chạy resolver.

## Schema không cần ceremony

Deepsea làm việc trực tiếp với code hiện có - không DTO, không file schema, không resolver boilerplate.

```csharp
// Domain model hiện có - không cần sửa gì
public record Movie(int Id, string Title, int Year);
public record Actor(int Id, string Name);

// Service hiện có - không cần attribute
public class MovieService
{
    public async Task<Movie> ById(int id) => ...;
    public async Task<IEnumerable<Movie>> Search(Filter filter) => ...;
}

// Một dòng để expose tất cả
var schema = new DeepseaSchema();

// Convention mặc định: tên class -> prefix
schema.Register<MovieService>();        // -> movieService/byId, movieService/search

// Custom prefix cho path gọn hơn
schema.Register<MovieService>("movie"); // -> movie/byId, movie/search

// Batch -> Movie.actors
schema.Register<Movie>(
    "actors",
    async (IEnumerable<Movie> movies, Db db) =>
    {
        // Một lần gọi cho tất cả phim
        ILookup<int, Actor> actors = await db.FindActorsAsync(movies.Select(m => m.Id));
        return movies.ToDictionary(m => m, m => actors[m.Id].ToArray());
    },
    DeepseaMemberType.Batch);

// Nested types (Movie, Actor) tự discovery - không cần register
```

## Mô hình truy vấn cốt lõi

Deepsea giữ mô hình nhỏ gọn và dễ nhớ:

- Dùng `()` để truyền arguments.
- Dùng các key object thông thường để projection field.
- Dùng `"title => name"` để đổi tên field, và `"name=>"` để trả về một giá trị thay cho cả object.
- Dùng `...` để chọn field của một kiểu trong union: `"...Lab": { "specimenType": true }`.
  Nó cũng dùng được để đưa các field của một object ra object cha.
- Dùng `/` để gom các field vào một object: `"info/": { "year": true }`.
- Dùng path key như `movie/byId` cho root member call.
- Dùng key có prefix `@` cho directives.
- Dùng key có prefix `$` cho variables.

```json
{
  "movie/byId": {
    "()": {
      "id": "$id"
    },
    "title": true,
    "actors": {
      "name=>": true
    }
  }
}
```

## Tính năng nổi bật

Bắt đầu với [hướng dẫn sử dụng](docs/README.md) (tiếng Anh). Xem [tài liệu tính năng cốt lõi](docs/core-features.vi-VN.md) để biết hành vi runtime hiện tại, ví dụ, test coverage và các giới hạn đã biết.

- **Projection và alias**: `"title => ten": true`, `"gender": { "name=>": true }` (trả về một giá trị).
- **Batch execution**: batch field nhận tất cả object cha trong một lần gọi, kể cả khi danh sách lồng nhau, nên tránh được N+1 query.
- **Directive**: `@include`, `@recurse` (đọc dữ liệu dạng cây), `@depends`, `@store`, `@upper`, `@lower`, `@mask`, `@format`, `@convert`, `@join`, `@count`, và directive của riêng bạn. Xem [Use directives](docs/04-use-directives.md).
- **Thứ tự chạy**: client dùng `@depends` khi một field phải chạy sau field khác, ví dụ sau khi dữ liệu được ghi.
- **Dùng kết quả làm tham số**: `"@store": "newMovie"` lưu kết quả của một field, và `"$store$.newMovie.id"` dùng kết quả đó trong tham số của field khác, ngay trong cùng một request. Xem [Use a result in a different field](docs/04-use-directives.md#use-a-result-in-a-different-field-with-store).
- **Middleware pipeline**: thêm authorization, caching, logging và cross-cutting behavior bằng middleware tùy chỉnh.
- **Field gate**: `IFieldGate` cho phép, thay thế hoặc từ chối từng giá trị của từng item ở phía server, trước các directive của client.
- **Dữ liệu cá nhân**: `[PiiField]` và `PiiFieldGate` trả giá trị thật, che, thay bằng placeholder hoặc từ chối theo từng user và từng item, dựa trên `IPiiPolicy` của bạn. Gói: `Deepsea.Applications.PiiGates`. Xem [Protect personal data with PiiGates](docs/11-pii-gates.md).
- **Variables**: `"$name"` lấy giá trị từ `variables` trong request.
- **Union và fragments**: `__typename` cho biết kiểu, và `"...Lab": { ... }` chọn field của một kiểu. Từ khóa `union` của C# 15 cũng dùng được. Xem [Query a union](docs/02-write-queries.md#query-a-union).
- **Partial results**: field bị lỗi hoặc timeout trả về `null` kèm lỗi có path. Các field khác vẫn trả dữ liệu.
- **Thực thi song song**: sibling field trong object projection có thể chạy song song; cấu hình `MaxConcurrentTasks` để giới hạn concurrency.

## Kiến trúc

Deepsea tách rõ trách nhiệm thành 3 tầng:

| Tầng         | Vai trò                                            |
| ------------ | -------------------------------------------------- |
| **Schema**   | Đăng ký types, members, directives                 |
| **Planner**  | Parse, validate, và build plan tree để thực thi    |
| **Executor** | Duyệt plan nodes, invoke resolver, và shape output |

Kiến trúc này giúp test dễ dàng, thực thi an toàn hơn, và tạo không gian tối ưu.

## Bắt đầu nhanh

```bash
dotnet add package Deepsea --prerelease
dotnet add package Microsoft.Extensions.DependencyInjection   # ASP.NET Core đã có package này
```

Các gói tùy chọn:

- `Deepsea.Applications.PiiGates`: Bảo vệ các field có `[PiiField]` ở phía server.
- `Deepsea.Applications.PhiGates`: Bảo vệ các field trong file cấu hình ở phía server. Xem [Protect the fields of a file with PhiGates](docs/12-phi-gates.md).
- `Deepsea.Extensions.Dynamic`: Đọc kết quả dưới dạng `dynamic` của C#.
- `Deepsea.Extensions.Playground`: Thêm một trang để viết query, xem plan và kết quả. Xem [Use the playground](docs/01-get-started.md#use-the-playground).

Các gói `Deepsea.Applications.*` là lời giải cho một nhu cầu cụ thể. Bạn có thể dùng luôn, hoặc tự viết [field gate](docs/05-use-middleware.md#protect-values-with-a-field-gate) của mình.

```csharp
using System.Text.Json;
using System.Text.Json.Nodes;
using Deepsea;
using Microsoft.Extensions.DependencyInjection;

// 1. Đăng ký service và khai báo schema
var services = new ServiceCollection();
services.AddSingleton<Db>();
services.AddScoped<MovieService>();
services.AddDeepsea(
    cfg => { },
    schema => schema.Register<MovieService>("movie"));

// 2. Lấy runtime từ DI
using var provider = services.BuildServiceProvider();
using var scope = provider.CreateScope();
var runtime = scope.ServiceProvider.GetRequiredService<DeepseaRuntime>();

// 3. Thực thi query
var result = await runtime.ExecuteAsync(new DeepseaRequest(
    Query: JsonNode.Parse("""
    {
        "movie/byId": {
            "()": { "id": "$id" },
            "title": true
        }
    }
    """)!,
    Variables: new DeepseaVariables { ["id"] = 1 }));

Console.WriteLine(JsonSerializer.Serialize(result.Data));
```

## Tích hợp ASP.NET Core

Deepsea tích hợp mượt mà với ASP.NET Core qua minimal APIs:

```csharp
using Deepsea;

var builder = WebApplication.CreateBuilder(args);

// Register Deepsea services
builder.Services.AddSingleton<Db>();
builder.Services.AddScoped<MovieService>();
builder.Services.AddDeepsea(
    cfg => { },
    // Hoặc gắn [Root("movie")] lên class rồi đặt cfg.Assemblies
    schema => schema.Register<MovieService>("movie"));

var app = builder.Build();

// Expose the query endpoint
app.MapPost("/api/deepsea", static async (
    DeepseaRequest request,
    DeepseaRuntime runtime,
    CancellationToken cancellationToken) =>
{
    var result = await runtime.ExecuteAsync(request, cancellationToken);
    return Results.Ok(result);
});

await app.RunAsync();
```

Các ví dụ sau dùng schema của [playground online](https://hoangitk.github.io/deepsea/), có nhiều field hơn. Để chạy thử, hãy chép giá trị của `query` vào trang đó.
Với ứng dụng của bạn, hãy dùng port mà `dotnet run` hiển thị.

- Gọi endpoint

```bash
curl -X POST http://localhost:5000/api/deepsea \
  -H "Content-Type: application/json" \
  -d '{
  "query": {
    "movie/byId": {
      "()": { "id": 1 },
      "id": true,
      "title": true,
      "authors": {
        "name": "@upper"
      },
      "actors": {
        "name=>": true
      }
    }
  }
}'
```

- Response

```json
{
  "data": {
    "movie/byId": {
      "id": 1,
      "title": "Phàm Nhân Tu Tiên",
      "authors": [
        {
          "name": "VONG NGỮ"
        }
      ],
      "actors": ["Hàn Lập", "Nam Cung Uyển"]
    }
  },
  "errors": []
}
```

## Ví dụ hoàn chỉnh

Query:

```json
{
  "movie": {
    "search": {
      "()": {
        "filter": "$filter"
      },
      "id": true,
      "title": true,
      "authors": {
        "name": "@upper"
      },
      "actors": {
        "name=>": true
      }
    },
    "count": {
      "()": {
        "filter": "$filter"
      }
    }
  }
}
```

Variables:

```json
{
  "filter": {
    "title": "Phàm Nhân"
  }
}
```

Kết quả trả về đúng shape đã yêu cầu, directives được áp dụng theo pipeline, variables được resolve từ context, và nested field có thể batch-friendly.

Kết quả:

```json
{
  "data": {
    "movie": {
      "search": [
        {
          "id": 1,
          "title": "Phàm Nhân Tu Tiên",
          "authors": [
            {
              "name": "VONG NGỮ"
            }
          ],
          "actors": ["Hàn Lập", "Nam Cung Uyển"]
        }
      ],
      "count": 1
    }
  },
  "errors": []
}
```

Lưu ý: `actors` là mảng scalar vì `name=>` trả về `name` thay cho mỗi actor object.

## Roadmap

Đây là những gì đã có (✅) và những gì sắp tới. Thứ tự có thể thay đổi.

### Phase 1: Nền tảng cốt lõi ✅

- Ngôn ngữ truy vấn JSON-native
- Schema auto-discovery
- Batch execution (tránh N+1)
- Middleware & directives
- Field gate và bảo vệ dữ liệu cá nhân, theo policy của bạn
- Tích hợp ASP.NET Core

### Phase 2: Trải nghiệm lập trình viên ✅

- **Deepsea Playground**: trình soạn query tương tác với auto-complete, trong package `Deepsea.Extensions.Playground`
- **Schema Explorer**: trình duyệt schema với tài liệu type
- **Query Analyzer**: hiển thị execution plan, số lần gọi và thời gian chạy của resolver
- **[Playground online](https://hoangitk.github.io/deepsea/)**: chạy ngay trong trình duyệt, không cần server

### Phase 3: Client và dữ liệu 🚧

Mỗi mục dưới đây đã có prototype:

- **C# client**: viết query bằng biểu thức C# và nhận kết quả có kiểu
- **TypeScript client**: kiểu của kết quả được suy ra từ query
- **Schema từ database**: dùng bảng và khóa ngoại của SQLite và Postgres, không cần viết class hay resolver

### Phase 4: Hướng tới 1.0 📋

- **API ổn định**: chốt phần public API sẽ không thay đổi sau 1.0
- **Giới hạn an toàn**: quyết định `MaxDepth` có giá trị mặc định hay không
- **Access log**: ghi lại ai đã đọc field nhạy cảm nào (HIPAA, SOC 2)
- **Tracing**: đưa các lần gọi resolver vào công cụ giám sát của bạn
- **Hướng dẫn production**: health check, log request và rate limit bằng chức năng có sẵn của ASP.NET Core

### Đang thử nghiệm 🔮

- **Native AOT**: khởi động nhanh cho function và tool
- Subscriptions, schema federation và GraphQL gateway mới chỉ là ý tưởng. Nếu bạn cần, hãy mở một [issue](https://github.com/hoangitk/deepsea/issues).

## Nguồn cảm hứng

Deepsea lấy cảm hứng từ:

- [deeprjs](https://github.com/deeprjs/deepr) về cú pháp query.
- [graphql-aspnet](https://graphql-aspnet.github.io/) về Batch Extension và cách khai báo schema đơn giản hóa.

## License

[MIT](./LICENSE) - Tự do sử dụng, sửa đổi, và phân phối.

## Contributing

Bạn gặp lỗi hoặc có ý tưởng? Hãy mở một [issue](https://github.com/hoangitk/deepsea/issues). Mã nguồn chưa được công khai, nên pull request chỉ có thể sửa tài liệu.
