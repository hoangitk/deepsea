# 🌊 Deepsea - Ngôn ngữ truy vấn hướng JSON gọn nhẹ, mang cảm giác GraphQL

[![NuGet](https://img.shields.io/nuget/v/Deepsea)](https://www.nuget.org/packages/Deepsea)
[![GitHub](https://img.shields.io/badge/github-hoangitk%2Fdeepsea-181717?logo=github)](https://github.com/hoangitk/deepsea)
[![License](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![.NET 10+](https://img.shields.io/badge/.NET-10.0%2B-512BD4)](https://dotnet.microsoft.com/)

> 🚧 **Lưu ý**: Deepsea đang ở phiên bản **preview** - API có thể thay đổi.Sẽ được opensource tại https://github.com/hoangitk/deepsea sau khi ổn định.

> 🌐 Language: **Tiếng Việt** | [English](https://github.com/hoangitk/deepsea/blob/main/README.md)

**Deepsea** là ngôn ngữ truy vấn hướng JSON gọn nhẹ, mang cảm giác GraphQL.

_Bạn đã bao giờ muốn cái chất GraphQL mà không cần học một DSL mới? Deepsea chính là câu trả lời - một ngôn ngữ truy vấn dựng trên chính JSON bạn đã biết. Client dựng query bằng object native: không template string, dễ diff, lint, cache._

## Mục tiêu thiết kế

Deepsea được thiết kế với trọng tâm là tính tinh gọn và dễ tích hợp:

- **JSON-first**: mọi truy vấn đều là một JSON object hợp lệ.
- **Không tạo thêm bề mặt DSL phức tạp cho client**: query có thể được dựng trực tiếp bằng object native.
- **Shape dữ liệu rõ ràng**: kết quả trả về đi theo projection đã yêu cầu.
- **Khả năng mở rộng theo pipeline**: middleware, directives, batching phối hợp cùng nhau.
- **Báo lỗi sớm**: lỗi schema và lỗi query được phát hiện trước khi invoke runtime.

## Mô hình truy vấn cốt lõi

Deepsea giữ mô hình nhỏ gọn và dễ nhớ:

- Dùng `()` để truyền arguments.
- Dùng các key object thông thường để projection field.
- Dùng `=>` để alias, unnest
- Dùng path key như `movie.byId` cho root member call.
- Dùng key có prefix `@` cho directives.
- Dùng key có prefix `$` cho variables.

```json
{
  "movie.byId": {
    "()": { "id": "$id" }
    "title": true,
    "actors": {
      "name=>": true
    },
  },
}
```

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
    public async Task<IEnumerable<Movie>> Search(string title) => ...;
}

// Một dòng để expose tất cả
var schema = new DeepseaSchema();

// Convention mặc định: tên class -> prefix
schema.Register<MovieService>();        // -> movieService.byId, movieService.search

// Custom prefix cho path gọn hơn
schema.Register<MovieService>("movie"); // -> movie.byId, movie.search

// Batch -> movie.actors
schema.Register<Movie>(
    "actors",
    (IEnumerable<Movie> movies, Db db) => //Dictionary<Movie, Actor[]>,
    DeepseaMemberType.Batch);

// Nested types (Movie, Actor) tự discovery - không cần register
```

## Tính năng nổi bật

- **Projection và alias**: `"title => ten": true`, `"gender=>": { ... }` (unnest).
- **Batch execution**: resolver có thể nhận `IEnumerable<T>` để giảm N+1 query.
- **Directive pipeline**: hỗ trợ nhóm directive điều khiển, biến đổi, metadata.
- **Middleware pipeline**: áp dụng auth, caching, logging, và cross-cutting concerns.
- **Variables**: token dạng `$var` được resolve từ `ctx.Variables`.
- **Union và fragments**: hỗ trợ `__typename` và projection dạng fragment.
- **Partial results**: field lỗi vẫn được gom error, field thành công vẫn trả về bình thường.
- **Thực thi song song**: các field cùng cấp có thể chạy song song với `MaxParallelTasks`.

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
dotnet add package Deepsea
```

```csharp
// 1. Khai báo schema
var schema = new DeepseaSchema();
schema.Register(typeof(MovieService));

// 2. Tạo runtime
var runtime = new DeepseaRuntime(schema);

// 3. Thực thi query
var result = await runtime.ExecuteAsync(new DeepseaRequest
{
    Query = JsonNode.Parse("""
    {
        "movie.byId": {
            "()": { "id": "$id" },
            "title": true
        }
    }
    """),
    Variables = new DeepseaVariables { ["id"] = 1 }
});

Console.WriteLine(result.Data);
```

## Tích hợp ASP.NET Core

Deepsea tích hợp mượt mà với ASP.NET Core qua minimal APIs:

```csharp
var builder = WebApplication.CreateBuilder(args);

// Register Deepsea services
builder.Services.AddDeepsea(cfg =>
{
    cfg.Assemblies = [typeof(MovieService).Assembly];
    cfg.ServiceLifetime = ServiceLifetime.Scoped;
});

var app = builder.Build();

// Expose the query endpoint
app.MapPost("/api/deepsea", static async (
    DeepseaRequest request,
    DeepseaRuntime runtime,
    CancellationToken cancellationToken) =>
{
    runtime
        .RegisterBuiltInDirectives()
        .UseGlobalMiddlewares()
        ;
    var result = await runtime.ExecuteAsync(request, cancellationToken);
    return Results.Ok(result);
});

await app.RunAsync();
```

- Gọi endpoint

```bash
curl -X POST http://localhost:5000/api/deepsea \
  -H "Content-Type: application/json" \
  -d '{
  "query": {
    "movie.byId": {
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
    "movie.byId": {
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

```json
// query
{
  "movie": {
    "search": {
      "()": { "filter": "$filter" },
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
      "()": { "filter": "$filter" }
    }
  }
}
// variables
{ "filter": { "title": "Phàm Nhân" } }
```

Kết quả trả về đúng shape đã yêu cầu, directives được áp dụng theo pipeline, variables được resolve từ context, và nested field có thể batch-friendly.

Ví dụ, kết quả có thể là:

```json
{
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
}
```

Lưu ý: `actors` là mảng scalar vì `name=>` đã unnest giá trị `name` ra khỏi mỗi actor object.

## Roadmap

Deepsea đang tích cực phát triển thành một query framework hoàn thiện. Đây là những gì sắp tới:

### Phase 1: Nền tảng cốt lõi ✅

- Ngôn ngữ truy vấn JSON-native
- Schema auto-discovery
- Batch execution (tránh N+1)
- Middleware & directives
- Tích hợp ASP.NET Core

### Phase 2: Production Ready 🚧 (middleware-powered)

- **Query Caching**: cache response với TTL qua middleware
- **Rate Limiting**: giới hạn complexity query theo từng client
- **Audit Logging**: theo dõi mọi query với user context
- **Performance Monitoring**: tracing query, cảnh báo slow query
- **Authorization hooks**: bạn tự mang policy phân quyền vào
- **Health Checks**: tích hợp ASP.NET Core health check
- **Production Features**: directive DataMask

### Phase 3: DX 📋

- **Deepsea Playground**: trình soạn query tương tác với auto-complete
- **Schema Explorer**: trình duyệt schema trực quan với tài liệu type
- **Query Analyzer**: hiển thị execution plan và chi phí query

### Phase 4: Tính năng nâng cao 🔮

- **Subscriptions**: streaming realtime qua WebSocket
- **Schema Federation**: gộp nhiều Deepsea endpoint thành một graph
- **Code Generation**: sinh TS/C# clients từ schema
- **Source Generator**: AOT-friendly

### Community & Ecosystem

- How-to wiki
- Entity Framework Core integration: đơn giản hóa đăng ký schema `DbSet` cho search, count, pagination, và CRUD
- GraphQL gateway (bridge Deepsea services to GraphQL clients)

## Nguồn cảm hứng

Deepsea lấy cảm hứng từ:

- [deeprjs](https://github.com/deeprjs/deepr) về cú pháp query.
- [graphql-aspnet](https://graphql-aspnet.github.io/) về Batch Extension và cách khai báo schema đơn giản hóa.

## License

[MIT](./LICENSE) - Tự do sử dụng, sửa đổi, và phân phối.

## Contributing

PRs welcome! Xem [CONTRIBUTING.md](./CONTRIBUTING.md) để biết chi tiết.
