# Protect the fields of a file with PhiGates

`Deepsea.Applications.PhiGates` protects health data (PHI), for example a social security number.
A JSON file has the fields, so the model classes do not need an attribute.
Use it if you cannot change the model classes, or if a different team controls the list of the fields.

This package is an application of [field gates](05-use-middleware.md#protect-values-with-a-field-gate). It is one solution, not a part of the core.
Use it if it agrees with your rules. If not, use it as an example: this page also tells how it works, and how to write a similar gate.

If you can change the model classes, or if the decision depends on the item, see also [Protect personal data with PiiGates](11-pii-gates.md).

## Contents

- [Write the file and a policy](#write-the-file-and-a-policy)
- [Select a field](#select-a-field)
- [Check the file at the start](#check-the-file-at-the-start)
- [Rules](#rules)
- [How the gate works](#how-the-gate-works)
- [Write a gate with a list of fields](#write-a-gate-with-a-list-of-fields)

## Write the file and a policy

### Problem

Only the users with the permission `PHI` can see the social security number, the email address, and the phone number of a patient.
The class `Patient` comes from a different team, and you cannot change it.

### Solution

1. Install the package:

   ```powershell
   dotnet add package Deepsea.Applications.PhiGates --prerelease
   ```

2. Write the file `phi-fields.json`. It has the fields, and a [pattern](04-use-directives.md#write-a-pattern) for each of them.
   There are three ways to select a field, and the file can have comments:

   ```jsonc
   {
     // The field of a type
     "Patient.ssn": "*****0000",
     // The field at a path of the schema
     "patient/all/email": "*",
     // All the fields and root paths with this name
     "**/phone": "******0000"
   }
   ```

   See [Select a field](#select-a-field) for the differences.

3. Write an `IPhiAccessPolicy`. It selects the users that get the real values.
4. Add `PhiFieldGate` to `cfg.FieldGates`, and the map and the policy to DI.

**Server code**

```csharp
using Deepsea.Applications.PhiGates;

// From a different team, without attributes
public sealed record Patient(string FirstName, string Ssn, string Email, string Phone);

public sealed class CurrentUser
{
    public IReadOnlySet<string> Permissions { get; set; } = new HashSet<string>();
}

public sealed class PhiPermissionPolicy(CurrentUser user) : IPhiAccessPolicy
{
    public ValueTask<bool> CanReadAsync(FieldGateContext context, CancellationToken cancellationToken)
        => new(user.Permissions.Contains("PHI"));
}
```

```csharp
var phiFields = PhiFieldMap.Parse(File.ReadAllText("phi-fields.json"));

builder.Services.AddSingleton(phiFields);
builder.Services.AddScoped<CurrentUser>();   // Filled from the HTTP user
builder.Services.AddScoped<IPhiAccessPolicy, PhiPermissionPolicy>();
builder.Services.AddDeepsea(cfg =>
{
    cfg.FieldGates = [typeof(PhiFieldGate)];
}, schema =>
{
    schema.Register("patient/all", () => new[]
    {
        new Patient("John", "123456789", "john.doe@example.com", "0901234567")
    });
    phiFields.Validate(schema);   // After all the registrations
});
```

**Query**

```json
{
  "patient/all": {
    "firstName": true,
    "ssn": true,
    "email": true,
    "phone": true
  }
}
```

**Result for a user without the permission `PHI`**

```json
{
  "data": {
    "patient/all": [
      {
        "firstName": "John",
        "ssn": "*****6789",
        "email": "****",
        "phone": "******4567"
      }
    ]
  },
  "errors": []
}
```

The [demo](https://hoangitk.github.io/deepsea/) uses this gate. Select the sample **Rules from a configuration file**.

## Select a field

The file can select a field in three ways:

| Example | Protects | Use it if |
| --- | --- | --- |
| `Patient.ssn` | The field `ssn` of the type `Patient` | You know the types |
| `patient/all/email` | The field at this path: the root path `patient/all`, and then its field `email` | You know only the schema, not the C# classes |
| `**/phone` | All the fields and root paths with the name `phone` | The name is always PHI |

A dot is for a type, and `/` is for a path. Uppercase and lowercase letters are equal.

> [!IMPORTANT]
> A path selects a field. The gate then protects this field in all the queries, not only at this path.
> For example, `patient/all/email` also hides the email in a new root path `patient/search`. So a new root path cannot show a protected field by mistake.
> If a field must be visible in one place, decide it in your `IPhiAccessPolicy`.

- The name of a type is its name in the schema: the full name of the class, with its namespace. `[Member("Vip")]` on a class changes its name to `Vip`.
  The end of the name is sufficient if only one type has it: `Patient` for `PatientApp.Patient`.
- A rule for a base type or an interface also applies to the derived types. The rule of the nearest class is used.
  A base type or an interface is in the schema only if a field returns it, or if you add an extension field to it.
  If two interfaces have different patterns, the result is `****`.
- A path has no name for a fragment. For a field of a type of a union, write `order/search/specimenType`.
- A rule with `**/` is used only if the field has no other rule. After `**/`, write only one name.

## Check the file at the start

`Validate` compares the file with the schema, and throws an exception in these cases:

- A type, a field, or a path is not in the schema.
- More than one type has the short name.
- Two rules select the same field of the same type, but they have different patterns.

If you do not call `Validate`, the first request gets the exception.

`Parse` examines only the file. It throws a `JsonException` in these cases:

- A pattern has no `*` and no `?`, or it is not clear.
- The file has the same key two times, or a key that is not correct.

> [!CAUTION]
> Deepsea cannot know that you forgot `PhiFieldGate` in `cfg.FieldGates`, because the model has no attribute.
> Add a test that reads a protected field without the permission.

## Rules

- In a pattern, `*` hides one or more characters, `?` hides one character, and a letter or a digit shows a character.
- If the value does not have the format of the pattern, the result is `****`.
- A `null` value stays `null`. A value that is not text gives `FORBIDDEN`.
- A client cannot go around a rule with an alias, a group, or a fragment.
- If the policy throws an exception, the field is `null` with `INTERNAL_ERROR`.

> [!WARNING]
> The gate does not know that a different field returns the same data, for example a root path `patient/ssnByMrn`.
> Add a rule for it.

## How the gate works

`PhiFieldGate` uses only the public API of Deepsea. It has two parts.

At the start, it changes each key of the file to a type and its field. It finds the types with `DeepseaSchema.RegisteredTypes`, and the fields with `DeepseaSchema.TryGetMember`.

For each value, it does these steps:

1. `AppliesTo` compares only the name of the field with the names in the file.
2. `EvaluateAsync` finds the rule from the real type of `context.Parent`. If there is no rule, it allows the value.
3. It asks the `IPhiAccessPolicy`. If the user cannot read the field, it replaces the value with the masked text.

Use the same ideas in your own gate:

| Idea | Reason |
| --- | --- |
| Compare each key with the schema at the start. | A typing error in the file would show the real value. |
| The constructor of the gate also needs the checked rules. | If the application forgets the check, the first request fails, and does not show the value. |
| Change a path to a type and its field. | A client can write one field in many ways, for example with an alias. The type and the field stay the same. |
| `AppliesTo` compares only the name. | `member.OwnerType` is the type that declares the field, and the rule can be for a derived type. |
| Never use `context.Path` for a rule. | It has the aliases of the client. |
| If two rules do not agree, hide the full value. | The gate cannot know which rule shows less. |

## Write a gate with a list of fields

### Problem

The settings of the application have a list of fields that no client can see now, for example during a migration.
You want to change the list without a change of the classes.

### Solution

1. Write a class that compares the list with the schema.
2. Write the gate. It gets this class from DI.
3. After `builder.Build()`, get the class from DI one time. Then an error in the list stops the start.

**Server code**

```csharp
public sealed class HiddenFields
{
    private readonly List<(Type Type, string Field)> _fields = [];

    public HiddenFields(IEnumerable<string> keys, DeepseaSchema schema)
    {
        foreach (var key in keys)
        {
            var dot = key.LastIndexOf('.');
            var type = schema.RegisteredTypes.FirstOrDefault(t => dot > 0 && DeepseaSchema.GetFriendlyTypeName(t) == key[..dot]);

            // An error in the list must not show the real value
            if (type == null || !schema.TryGetMember(type, key[(dot + 1)..], out var member))
                throw new InvalidOperationException($"The hidden field '{key}' is not in the schema.");

            _fields.Add((type, member!.Path));
        }
    }

    // Only the name: OwnerType is the type that declares the field, and the list can have a derived type
    public bool HasName(DeepseaMember member) => _fields.Any(f => f.Field == member.Path);

    // The real type of the object. The type in the list can also be a base type or an interface.
    public bool Contains(object? parent, DeepseaMember member)
        => _fields.Any(f => f.Field == member.Path && f.Type.IsInstanceOfType(parent));
}

public sealed class HiddenFieldGate(HiddenFields fields) : IFieldGate
{
    public int Order => 0;

    public bool AppliesTo(DeepseaMember member) => fields.HasName(member);

    public ValueTask<FieldGateResult> EvaluateAsync(FieldGateContext context, CancellationToken cancellationToken)
        => new(fields.Contains(context.Parent, context.Member)
            ? FieldGateResult.Replace(null)
            : FieldGateResult.Allow(context.Value));
}
```

```csharp
string[] hiddenFields = ["Clinic.Patient.email"];   // Usually from the settings of the application

builder.Services.AddSingleton(provider => new HiddenFields(hiddenFields, provider.GetRequiredService<DeepseaSchema>()));
builder.Services.AddDeepsea(
    cfg => cfg.FieldGates = [typeof(HiddenFieldGate)],
    schema => schema
        .Register("patient/all", () => new[] { new Clinic.Patient("John", "john@example.com") })
        .Register("doctor/all", () => new[] { new Clinic.Doctor("Jane", "jane@example.com") }));

var app = builder.Build();
app.Services.GetRequiredService<HiddenFields>();   // An error in the list stops the start
```

**Query**

```json
{
  "patient/all": {
    "name": true,
    "email => mail": true
  },
  "doctor/all": {
    "name": true,
    "email": true
  }
}
```

**Result**

```json
{
  "data": {
    "patient/all": [
      {
        "name": "John",
        "mail": null
      }
    ],
    "doctor/all": [
      {
        "name": "Jane",
        "email": "jane@example.com"
      }
    ]
  },
  "errors": []
}
```

### Notes

- This gate needs the full name of a type, and it does not know paths. `PhiFieldGate` knows both.
- `Replace(null)` hides the value without an error. If the client must know that the field is hidden, use `Deny`.
- Test these cases: a field in the list, a field with the same name in a different type, an alias, and an error in the list.
