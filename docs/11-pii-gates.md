# Protect personal data with PiiGates

`Deepsea.Applications.PiiGates` protects personal data (PII), for example a phone number.
You mark the fields with an attribute, and your policy decides for each item.

This package is an application of [field gates](05-use-middleware.md#protect-values-with-a-field-gate). It is one solution, not a part of the core.
Use it if it agrees with your rules. If not, use it as an example: this page also tells how it works, and how to write a similar gate.

If you cannot change the model classes, see [Protect the fields of a file with PhiGates](12-phi-gates.md).

## Contents

- [Mark the fields and write a policy](#mark-the-fields-and-write-a-policy)
- [Decisions](#decisions)
- [Server masks](#server-masks)
- [Rules](#rules)
- [How the gate works](#how-the-gate-works)
- [Write a gate with an attribute and a policy](#write-a-gate-with-an-attribute-and-a-policy)

## Mark the fields and write a policy

### Problem

Each user can see the list of the contacts, but only the real value of their own phone number.

### Solution

1. Install the package:

   ```powershell
   dotnet add package Deepsea.Applications.PiiGates --prerelease
   ```

2. Mark the fields with `[PiiField]`.
3. Write an `IPiiPolicy`.
4. Add `PiiFieldGate` to `cfg.FieldGates`, and the policy to DI.

**Server code**

```csharp
using Deepsea.Applications.PiiGates;

public sealed record Contact(int Id, string OwnerId, string Name, [PiiField("phone")] string? Phone);

public sealed class CurrentUser { public string? Id { get; set; } }

public sealed class OwnerPiiPolicy(CurrentUser user) : IPiiPolicy
{
    public ValueTask<PiiDecision> EvaluateAsync(
        FieldGateContext context, PiiFieldAttribute? metadata, CancellationToken cancellationToken)
    {
        var isOwner = user.Id != null && context.Parent is Contact contact && contact.OwnerId == user.Id;
        // Without AppliesTo, all the fields have the attribute, so metadata is not null
        return new(isOwner ? PiiDecision.Allow() : PiiDecision.Mask(metadata!.Strategy));
    }
}
```

```csharp
builder.Services.AddScoped<CurrentUser>();   // Filled from the HTTP user
builder.Services.AddScoped<IPiiPolicy, OwnerPiiPolicy>();
builder.Services.AddDeepsea(cfg =>
{
    cfg.FieldGates = [typeof(PiiFieldGate)];
}, schema => schema.Register("contact/all", () => new[]
{
    new Contact(1, "john", "John", "0901234567"),
    new Contact(2, "jane", "Jane", "0911111111")
}));
```

**Query**

```json
{
  "contact/all": {
    "name": true,
    "phone => mobile": true
  }
}
```

**Result for the user `john`**

```json
{
  "data": {
    "contact/all": [
      {
        "name": "John",
        "mobile": "0901234567"
      },
      {
        "name": "Jane",
        "mobile": "******1111"
      }
    ]
  },
  "errors": []
}
```

The [demo](https://hoangitk.github.io/deepsea/) uses this gate. Select the sample **One query, and each user sees different values**.
For a policy that uses the permissions of the user, see [Protect patient records](07-recipes.md#protect-patient-records).

## Decisions

A policy returns one of these decisions:

| Decision | Result |
| --- | --- |
| `Allow()` | The real value |
| `Mask(strategy)` | The masked value |
| `Redact()` | `RedactedValue` of the attribute, or `"[REDACTED]"` |
| `Redact(text)` | The text, which can be `null` |
| `Deny(code, message)` | `null` with an error. The default code is `FORBIDDEN`. |
| `default` | `null` with the error `FIELD_DENIED` |

## Server masks

| Strategy | Example | Values that it accepts |
| --- | --- | --- |
| `"email"` | `john.doe@example.com` -> `j***@example.com` | One `@`, and a domain with a dot |
| `"phone"` | `0901234567` -> `******4567` | 7 to 15 digits, with spaces and `+ - . ( )` |
| A pattern, for example `"***-**-0000"` | `123-45-6789` -> `***-**-6789` | A value with the format of the pattern. See [Write a pattern](04-use-directives.md#write-a-pattern). |

- If a mask does not accept the value, the redacted text replaces the full value.
  This also applies to values that are not text, to an unknown strategy, and to a mask that throws an exception.
- To add your own mask, register a `MaskStrategyRegistry` in DI. A client can also use its masks by name in `@mask`.

## Rules

- A `null` value stays `null`. To hide that there is no value, use `Deny`.
- An object cannot become a text. `Mask` and `Redact` deny it with `FIELD_DENIED`.
- Deepsea calls the policy only for the fields with `[PiiField]`. To protect other fields, add `AppliesTo` to the policy.
  For a field without the attribute, `metadata` is `null`. `AppliesTo` cannot remove the protection of the attribute.
- A field can have more than one `[PiiField]`, for example from an interface. Deepsea uses the most restrictive decision. Two different masks give the redacted text.
- If the policy throws an exception, the field is `null` with `INTERNAL_ERROR`.
- A pattern that is not clear, for example `[PiiField("*-00-*")]`, stops the start of the application. Deepsea cannot find an incorrect name of a mask at the start.
- If a registered field has `[PiiField]` and `cfg.FieldGates` does not have `PiiFieldGate`, `AddDeepsea` throws an exception.

> [!IMPORTANT]
> Deepsea does not know the user. The policy gets the user from DI, not from the query.
> Fields run in parallel, so load the permissions one time for each request.

> [!WARNING]
> The rules of [field gates](05-use-middleware.md#protect-values-with-a-field-gate) also apply. For example, a method that returns
> the phone number needs its own `[PiiField]`, and the client can still use a filter or a sort on a hidden value.

## How the gate works

`PiiFieldGate` uses only the public API of Deepsea. For each value, it does these steps:

1. It gets the `[PiiField]` attributes of `context.Member`.
2. It asks the `IPiiPolicy` for each attribute, and keeps the most restrictive decision.
3. It changes the decision to a `FieldGateResult`: `Allow`, `Replace` with the masked or redacted text, or `Deny`.

Use the same ideas in your own gate:

| Idea | Reason |
| --- | --- |
| The attribute implements `IRequiresFieldGate`. | If you forget the gate, the application does not start. Without this check, the client would get the real value. |
| The gate does not know the rules. It asks an interface from DI. | Each application has different users and permissions. |
| `AppliesTo` returns `true` only for the marked fields. | Deepsea does not call the gate for the other fields, so a long list stays fast. |
| The default decision is `Deny`. | A mistake in a policy hides the value, and does not show it. |
| A mask returns `null` for an unknown format, and the gate then redacts the value. | A part of a value with an unknown format can show too much. |
| `Order` is `-100`. | The next gates do not get the real value. |

## Write a gate with an attribute and a policy

### Problem

Some fields are only for the customers that pay for a feature. This is not personal data, but the technique is the same.

### Solution

1. Write an attribute with `IRequiresFieldGate`.
2. Write an interface for the decision.
3. Write the gate. It reads the attribute, and asks the interface.
4. In the application, implement the interface.

**Server code**

The attribute, the interface, and the gate do not know the application, so you can put them in a library:

```csharp
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Method | AttributeTargets.Parameter)]
public sealed class RequireFeatureAttribute(string feature) : Attribute, IRequiresFieldGate
{
    public string Feature { get; } = feature;

    public Type GateType => typeof(FeatureGate);
}

public interface IFeaturePolicy
{
    ValueTask<bool> IsOnAsync(string feature, CancellationToken cancellationToken);
}

public sealed class FeatureGate(IFeaturePolicy policy) : IFieldGate
{
    public int Order => 0;

    public bool AppliesTo(DeepseaMember member) => member.HasAttribute<RequireFeatureAttribute>();

    public async ValueTask<FieldGateResult> EvaluateAsync(FieldGateContext context, CancellationToken cancellationToken)
    {
        // A field can have more than one attribute, for example from an interface. All the features must be on.
        foreach (var attribute in context.Member.Attributes.OfType<RequireFeatureAttribute>())
        {
            if (!await policy.IsOnAsync(attribute.Feature, cancellationToken))
                return FieldGateResult.Deny("FEATURE_DISABLED", $"This field needs the feature '{attribute.Feature}'.");
        }

        return FieldGateResult.Allow(context.Value);
    }
}
```

The application:

```csharp
public sealed record Movie(int Id, string Title, [RequireFeature("Forecast")] decimal Forecast);

public sealed class CurrentTenant { public IReadOnlySet<string> Features { get; set; } = new HashSet<string>(); }

public sealed class TenantFeaturePolicy(CurrentTenant tenant) : IFeaturePolicy
{
    public ValueTask<bool> IsOnAsync(string feature, CancellationToken cancellationToken)
        => new(tenant.Features.Contains(feature));
}
```

```csharp
builder.Services.AddScoped<CurrentTenant>();   // Filled from the HTTP user
builder.Services.AddScoped<IFeaturePolicy, TenantFeaturePolicy>();
builder.Services.AddDeepsea(
    cfg => cfg.FieldGates = [typeof(FeatureGate)],
    schema => schema.Register("movie/byId", (int id) => new Movie(id, "Dune", 1200000)));
```

**Query**

```json
{
  "movie/byId": {
    "()": {
      "id": 1
    },
    "title": true,
    "forecast": true
  }
}
```

**Result for a tenant without the feature `Forecast`**

```json
{
  "data": {
    "movie/byId": {
      "title": "Dune",
      "forecast": null
    }
  },
  "errors": [
    {
      "code": "FEATURE_DISABLED",
      "message": "This field needs the feature 'Forecast'.",
      "path": ["movie/byId", "forecast"]
    }
  ]
}
```

### Notes

- The client sees the message of `Deny`. Do not write the value into it.
- To decide for each item, give `context.Parent` to your policy. `PiiFieldGate` gives it the full context.
- Test these cases: the feature is on, the feature is off, and `cfg.FieldGates` does not have the gate.
