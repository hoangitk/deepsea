# Các tính năng cốt lõi của Deepsea

Tài liệu này mô tả query runtime hiện tại của Deepsea. Core của Deepsea là thư viện .NET; ASP.NET Core chỉ là một cách host, không bắt buộc để đăng ký schema hay thực thi query.

## Những gì đã được triển khai

| Khả năng | Hành vi hiện tại | Test liên quan |
|---|---|---|
| Đăng ký schema | Đăng ký resolver và discovery member trên các kiểu trả về; có thể dùng path/prefix tường minh hoặc convention reflection | `CoreFeaturesTests`, `QueryTests` |
| Lập kế hoạch và projection | Query JSON object chọn root member, arguments, field lồng nhau, alias, giá trị trả về (`=>`) và spread (`...`) | `QueryTests`, `QueryComplexTests`, `CoreFeaturesTests` |
| Variables và bind arguments | Có thể truyền variables bằng `DeepseaVariables` hoặc object có thể serialize; variables được resolve trong arguments của member | `QueryTests`, `ErrorHandlingTests` |
| Batch member | Batch resolver nhận collection các parent object và trả kết quả tương ứng; giảm số lần gọi resolver trong collection projection được kiểm thử | `QueryTests`, `CoreFeaturesTests` |
| Directives | Mặc định `DeepseaConfiguration.Directives` đăng ký 9 built-in `@lower`, `@upper`, `@mask`, `@format`, `@convert`, `@join`, `@count`, `@include`, `@recurse` (có thể ghi đè thành `null`/`[]` hoặc danh sách tùy chỉnh); cũng hỗ trợ `RegisterBuiltInDirectives` và `RegisterDirective` on-the-fly | `CoreFeaturesTests`, `QueryComplexTests`, `MaskDirectiveTests`, `ValueDirectiveTests`, `DirectiveContextTests` |
| Middleware | `IDeepseaMiddleware` chạy theo thứ tự quanh resolver với `MiddlewareScope` (`Root`, `Property`, `Extension`, `Batch`, `Fields`, `Resolvers`, `All`) và `MiddlewareStage` (`Outer`, `Inner`) và chia sẻ state request qua `IResolverContext.Items` | `MiddlewareTests`, `CoreFeaturesTests` |
| Thực thi song song | Các selection cùng cấp trong object projection có thể chạy song song; `MaxConcurrentTasks` giới hạn concurrency khi được cấu hình | `ParallelExecutionTests`, `CoreFeaturesTests` |
| Error và partial data | Lỗi field kiểu `DeepseaException` được trả dưới dạng `DeepseaError` và field cùng cấp vẫn có thể trả data; exception khác và timeout chỉ báo `INTERNAL_ERROR` cho field đó | `ErrorHandlingTests`, `CancellationTests` |
| Resolver có side effect | Resolver method có thể thay đổi trạng thái, nhưng runtime không có mutation operation riêng hay cam kết chạy tuần tự các sibling mutation | `MutationTests` kiểm tra thứ tự với `@depends` |
| Giá trị JSON | `JsonNode`, `JsonObject`, `JsonArray` và `JsonElement` dùng được làm kết quả hoặc tham số. Schema ghi các kiểu này là `Json`. | `JsonTypeTests` |
| Ẩn member | `[Member(ignore: true)]`, hoặc `Ignore` với class không sửa được, bỏ một member khỏi query, tham số và introspection. | `IgnoreTests` |
| Scalar | `true` chọn một scalar, hoặc list hay dictionary gồm các scalar. Deepsea có sẵn bảng các kiểu .NET là scalar. `ScalarTypeMap` thêm một kiểu C# vào bảng này, cho cả field và tham số. | `ScalarTypeMapTests`, `ScalarTypeMapGuideTests`, `DotNetTypeTests` |
| Union projection | `__typename` và inline fragment (`...TypeName`) chọn field theo kiểu union đã đăng ký | `UnionTests` |
| Introspection | `DeepseaSchema.Introspect()` trả về mô tả schema. `DeepseaRuntime.Introspect()` có thêm các directive. | `IntrospectionShapeTests` kiểm tra type, enum, scalar và các type trùng tên. `IntrospectionClientTests` so sánh mô tả với hành vi thật. |

Đây là các khả năng đã có code và có test đại diện; điều đó không đồng nghĩa mọi edge case hay workload production đã được xác nhận. Các test class nằm trong mã nguồn, hiện chưa được công khai.

## Tạo schema và chạy query

Đăng ký resolver và các kiểu cần projection. Prefix tường minh giúp root path ổn định, dễ đọc:

```csharp
var schema = new DeepseaSchema();
schema.Register(typeof(MovieService), "movie");

var runtime = new DeepseaRuntime(
    schema,
    new DeepseaExecutionOptions
    {
        MaxDepth = 8,
        MaxConcurrentTasks = 4
    });

var result = await runtime.ExecuteAsync<JsonNode>("""
{
  "movie/byId": {
    "()": { "id": "$id" },
    "title": true
  }
}
""", new { id = 42 });
```

Khi đăng ký schema, Deepsea tự discovery `MovieService.ById`. Object variables được serialize theo JSON options của schema rồi bind vào tham số resolver. Runtime cũng nhận `DeepseaRequest`/`JsonNode` và `DeepseaVariables`; các helper thực thi có kiểu map data theo JSON serializer options đã cấu hình.

## Shape của query

- Có thể chọn root resolver bằng dotted key như `"movie/byId"` hoặc group lồng nhau như `"movie": { "byId": ... }`.
- Dùng `"()"` để truyền arguments cho resolver. Giá trị chuỗi như `"$id"` tham chiếu variable đã truyền vào.
- Chọn field scalar bằng key thông thường và `true`, hoặc lồng object để projection member con.
- `"title => displayTitle": true` đổi tên key kết quả.
- `"gender/": { "genderId => id": true }` tạo một group: object `gender` trong kết quả. Hai field không được ghi vào cùng một chỗ trong kết quả: object đó là null kèm lỗi `INVALID_QUERY`.
- `"name=>": true` trả về giá trị được chọn thay cho object. Với collection object, kết quả là list các giá trị đó. Nó không được đứng cùng field khác: object đó là null kèm lỗi `INVALID_QUERY`, và resolver của object không chạy.
- `"...gender": { "id => genderId": true, "name => genderName": true }` trải object ra: các field của nó nằm trong object cha. Nếu chỉ cần một field, dùng `"gender": { "name=>": true }`.
- `"__typename": true` trả tên kiểu runtime khi giá trị khác null. Inline fragment dùng key như `"...Movie": { "title": true }` cho các kiểu union đã đăng ký.

`true` chỉ dùng cho scalar, hoặc list hay dictionary gồm các scalar. Với object, client phải chọn field: `"actors": true` báo lỗi `UNPROJECTED_NON_SCALAR`, dù có field gate hay không (`UnprojectedValueTests`).

## Batch member

Batch member được gắn với một parent type, nhận collection các parent value và cần trả mapping từ mỗi parent object đến value tương ứng. Khi projection một collection, Deepsea gọi batch child resolver một lần cho cả collection thay vì gọi riêng resolver cho từng item. Điều này áp dụng cả cho collection lồng nhau: `movies { actors { gender } }` gọi `gender` một lần cho diễn viên của mọi phim. Ngoại lệ là khi phần lồng nhau có `@depends` hoặc directive tự viết không khai báo `DirectiveTraits.Pure`; xem [When Deepsea makes more than one call](03-define-the-schema.md#when-deepsea-makes-more-than-one-call) và `NestedBatchTests`. Test xác nhận hành vi này với sample data; ứng dụng phải đảm bảo mapping đủ và dùng key chính xác.

## Directives và middleware

Gọi `runtime.RegisterBuiltInDirectives()` để đăng ký chín built-in:

- `@lower` và `@upper` trả về text. Số hoặc ngày được đổi sang text trước.
- `@mask` che dữ liệu để hiển thị theo tên strategy đã đăng ký (`"email"`, `"phone"`) hoặc pattern có `*` và `?`. Đây không phải ranh giới bảo mật.
- `@format` trả về text cho số, ngày hoặc giờ (`InvariantCulture`). `@convert` đổi sang số hoặc text. `@join` nối list giá trị đơn thành một text. `@count` trả về số phần tử của list.
- `@include` với `false` bỏ qua selection đó ngay ở bước plan. Key của nó không có trong kết quả. Directive này cũng dùng được trên group, object lồng và fragment.
- `@recurse` với số tầng chọn lại các field của object chứa nó, để đọc dữ liệu dạng cây (`RecurseTests`).
- Application tự viết directive loại này bằng `IPlanDirective`: bỏ field, thay các field được chọn, hoặc báo lỗi. Core chỉ biết interface này và giới hạn kích thước plan (`SelectionDirectiveTests`).

`@depends` và `@store` là một phần của cú pháp query nên luôn dùng được:

- `@depends` chạy một field sau các field cùng cấp.
- `@store` lưu kết quả của một field, và `"$store$.name.field"` dùng kết quả đó trong tham số của field khác. Planner tự xếp thứ tự và so kiểu (`StoreTests`).

Planner kiểm tra directive trước khi chạy query. Directive không tồn tại báo `UNKNOWN_DIRECTIVE`. Giá trị sai, hoặc directive cho text (`@upper`, `@lower`, `@mask`) đặt trên list hoặc object, báo `INVALID_QUERY`; khi đó field là null và resolver không chạy. `@mask` là display transform phía client và không cung cấp permission-aware masking. Để làm việc đó, dùng `PiiFieldGate`. Format/normalization không phụ thuộc permission là mối quan tâm riêng.

Middleware chạy quanh resolver member thông thường và batch member trong collection theo thứ tự tăng dần `Order` (được sắp xếp sẵn khi đăng ký và bỏ qua chuỗi delegate khi không có middleware khớp scope). Triển khai `IDeepseaMiddleware.Scope` (mặc định `All`) để giới hạn phạm vi field chạy middleware, và `Stage` để đặt middleware bao quanh directive và field gate (`Outer`, mặc định) hoặc sát resolver (`Inner`, ví dụ cho cache). Collection batch dùng cùng middleware/directive pipeline và đã có regression test. Middleware nhận `IMiddlewareContext` và có thể thay resolver arguments bằng `WithArguments` trước khi gọi bước tiếp theo. `DeepseaRuntime` tự thêm các middleware trong DI khi khởi tạo.

Field gate (`IFieldGate`) kiểm tra từng giá trị của từng item sau resolver và trước directive, kể cả batch field. Gate cho phép, thay thế hoặc từ chối giá trị, và khi có lỗi thì từ chối. Đăng ký gate bằng `DeepseaConfiguration.FieldGates`. Xem [Protect values with a field gate](05-use-middleware.md#protect-values-with-a-field-gate) và `FieldGateTests`.

`PiiFieldGate` (package `Deepsea.Applications.PiiGates`) là gate cho dữ liệu cá nhân. Gate hỏi `IPiiPolicy` của ứng dụng cho từng item, rồi trả giá trị thật, che, thay bằng placeholder hoặc từ chối. `AddDeepsea` báo lỗi nếu một field đã đăng ký có `[PiiField]` mà gate chưa được đăng ký. Xem [Protect personal data with PiiGates](11-pii-gates.md) và `PiiFieldTests`.

## Error và cancellation

Kết quả thực thi là `DeepseaResult` gồm `Data` và danh sách `Errors`. Resolver ném `DeepseaException` có thể tạo lỗi tại field trong khi field cùng cấp khác vẫn thành công. Exception khác báo `INTERNAL_ERROR` cho field đó, các field cùng cấp vẫn thành công. Exception bất ngờ mặc định có message tổng quát; `ErrorDetails` cho phép trả message exception. Nếu caller hủy request, không có resolver mới nào chạy và caller nhận `OperationCanceledException`. Timeout trong một resolver chỉ là lỗi của field đó.

## Giới hạn và khoảng trống hiện tại

- `MaxDepth` nhỏ hơn 1 sẽ ném `ArgumentOutOfRangeException` khi cấu hình. Giá trị đo số node trong execution plan, gồm cả group; mặc định chưa đặt.
- `MaxConcurrentTasks` mặc định chưa đặt nên concurrency của các sibling selection không bị giới hạn.
- Cơ chế parallel được triển khai cho object projection; collection items và child selection trực tiếp được duyệt bằng vòng lặp nên không nên giả định concurrency tương tự.
- Không có mutation root riêng hoặc cam kết thực thi tuần tự các resolver sibling có side effect. Không dựa vào thứ tự query để quyết định thứ tự side effect. Hãy dùng `@depends`: xem [Fields that change data](04-use-directives.md#fields-that-change-data).
- Collection batch field có đi qua middleware và directive. Directive loại `ITransformDirective` như `@mask` chạy một lần cho từng item. Việc này chỉ để hiển thị, không phải output authorization.
- Không có giới hạn độ phức tạp của query. Planner không thể biết kích thước danh sách trước khi resolver chạy. Hãy giới hạn `take` trong resolver.
- Runtime không áp giới hạn kích thước HTTP request body; giới hạn này thuộc tầng hosting/transport.
- Chưa có query cache, rate limit theo client, audit log, tracing/cảnh báo query chậm hay health check.
- `AddDeepsea` hỗ trợ đăng ký dependency injection. Endpoint ASP.NET Core trong sample chỉ là adapter minh họa, không phải API thực thi query cốt lõi.

Hãy dùng middleware và các biện pháp của host để cấu hình authentication, authorization, giới hạn request, và rate limit theo deployment. Cần xác nhận limit và error contract với workload trước khi mở endpoint production.
