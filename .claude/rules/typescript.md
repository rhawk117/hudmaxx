---
paths:
  - 'src/**/*.ts'
  - 'tests/**/*.ts'
  - 'types/**/*.ts'
  - '.github/**/*.ts'
  - '.github/**/*.mjs'
---

<scope>
Governs the TypeScript in the repository when Claude reads, writes or edits it: plugin source in `src/`, tests in `tests/`, declarations in `types/` and the CI scripts under `.github/`. Formatting, naming case, imports and most of the style guide are enforced by Prettier, oxlint, ESLint and tsc (`eslint.config.ts` and `.oxlintrc.json` hold the rules); these conventions cover only what they cannot check.
</scope>

<conventions>
1. Must name things so a new reader understands them without context: no abbreviations, no type information in the name, because the reader of a call site never sees the declaration.
2. Must keep helpers module-local (a plain function, not a private static method) and export only what another module imports, with named exports only, because a small public surface is what makes a module safe to change.
3. Must make illegal states unrepresentable with discriminated unions, narrow literal types and `readonly` values, because a state the type cannot hold needs no runtime check and no test.
4. Must give intermediate results names instead of chaining or nesting expressions, because each name tells the reader what a step is for.
5. Must stay inside the lint caps, which split the code instead of raising a limit: at most 300 lines of code per file, 3 parameters, 25 statements and nesting depth 3 per function, cyclomatic and cognitive complexity 8, and 3 operators per boolean expression. Raising a cap is a maintainer decision, because the caps are the repository's size budget.
6. Must use named constants for numbers other than -1, 0 and 1, because a bare number hides what it measures.
7. Must take an options object once a function has more than two optional parameters, and must return an object rather than a tuple when a function returns several values, never take a boolean positional parameter and never default a destructured parameter in place, because named fields read at the call site.
8. Avoid an interface, class or wrapper that has one implementation and no test that substitutes it, because an abstraction is paid for on every read and earns nothing until it is a guarantee or a test seam.
9. Must use what Node's standard library, an installed package or this codebase already provides before writing a helper, because a hand-rolled copy is one more thing to read and get wrong.
10. Must report failures by throwing an `Error` subclass with a specific name and `{ cause }` when wrapping, and must keep each `try` around only the call that can fail, because callers then cannot ignore a failure and the reader sees which call fails.
11. Avoid `as` assertions: narrow `unknown` with a runtime check, never add `@ts-ignore`, `@ts-expect-error` or `@ts-nocheck`, and never use `const enum`, `import()` types or `#private` members, because each silences or sidesteps the compiler exactly where data enters from outside.
12. Must handle `null` and `undefined` where they first arise, use `Number()` rather than `parseFloat` and check every numeric coercion for `NaN`, because absence handled far from its source is absence nobody remembers.
13. Must use the simplest type that expresses the value: `Map` or `Set` over index-signature objects, and no mapped or conditional type where a plain interface works, because the reader has to evaluate every type operator in their head.
14. Must match how the surrounding file, then its directory, already does a thing the rules here do not settle, and keep existing names when editing, because two styles for one thing in a file make the reader wonder whether they differ.
15. Must not start a name or end it with an underscore; omit a trailing unused parameter instead, because a prefix hides that the parameter could go.
</conventions>

<examples>
Convention 3, illegal states.

Before:

```ts
interface LoadResult {
  ok: boolean;
  manifest?: Manifest;
  error?: string;
}
```

After:

```ts
type LoadResult =
  | { readonly kind: 'loaded'; readonly manifest: Manifest }
  | { readonly kind: 'invalid'; readonly reason: string };
```

Convention 4, named steps.

Before:

```ts
return items
  .filter((i) => i.enabled && !i.hidden)
  .map((i) => i.name.trim())
  .sort()
  .join(', ');
```

After:

```ts
const visibleItems = items.filter((item) => item.enabled && !item.hidden);
const names = visibleItems.map((item) => item.name.trim()).sort();
return names.join(', ');
```

Convention 10, errors.

Before:

```ts
function loadManifest(path: string): { error?: string; manifest?: Manifest } {
  /* ... */
}
```

After:

```ts
class ManifestError extends Error {
  override name = 'ManifestError';
}

const text = readFileSync(path, 'utf8');
try {
  return parseManifest(JSON.parse(text));
} catch (cause) {
  throw new ManifestError(`invalid manifest at ${path}`, { cause });
}
```

Convention 11, narrowing instead of asserting.

Before:

```ts
const report = JSON.parse(text) as Report;
```

After:

```ts
const report = parseReport(JSON.parse(text)); // checks the unknown value, throws on a mismatch
```

</examples>

<anti_patterns>

- An object with a boolean flag and optional fields that are only valid for one value of the flag; use a discriminated union instead.
- A long chain of `filter`, `map` and `reduce` with single-letter callback parameters; name the intermediate arrays and the parameters.
- Parsed JSON or any other external input cast with `as` to an interface; write a narrowing parser.
- A `try` wrapping a whole function body or a whole loop, or a `catch` that swallows the error; wrap only the failing call and rethrow with `cause`.
- When an existing file already breaks a convention, apply the conventions to the lines being written or changed, and name the other violations in the reply without rewriting them, so the diff stays focused.

</anti_patterns>

<verification>
Before finishing a change to a TypeScript file, run `make lint typecheck test`, then reread the diff and ask of each new function whether a new reader could tell what it does from its name and its named steps, and whether any new `as` or optional-field bag crept in. A reviewer can confirm with `git diff -U0 -- '*.ts' | rg -n ' as [A-Z{]'` and by checking that each hit is justified.
</verification>
