---
paths:
  - '**/*.test.ts'
  - 'tests/**/*.ts'
---

<scope>
Governs test files and test support code when Claude reads, writes or edits them: every `*.test.ts` file in `tests/` and the helpers in `tests/support/`. The TypeScript conventions in `.claude/rules/typescript.md` also apply to these files; this file adds what is specific to tests. Tests run under `claude plugin test .` (`make test`, `bun run test`). A second suite, the shell-script tests in `.github/tests/*.spec.ts`, runs under `bun test` (`bun run test:scripts`); `make test` runs both. Those specs import `node:test` or `bun:test` helpers instead of `claude-code/testing`, because they spawn the repository's shell scripts and the plugin runner does not collect them.
</scope>

<conventions>
1. Must put each plugin test file in `tests/` as `tests/<module>.test.ts` and shared fakes and helpers in `tests/support/`, because `claude plugin test .` collects tests from `tests/` and a test anywhere else never runs. The one exception is the shell-script suite, whose `*.spec.ts` files live in `.github/tests/` and run under `bun test`.
2. Must import the test API from `claude-code/testing` in plugin tests, as in `import { describe, expect, test } from 'claude-code/testing'`, because that module is what `claude plugin test` provides. The shell-script suite in `.github/tests/` is the exception and uses `node:test` with `bun test`.
3. Must test behavior through a module's exported API, never private members or internal calls, because a test that breaks when the implementation changes but the behavior does not is noise.
4. Must keep arrangement in helper functions so each test body reads as one scenario and one expectation, and must name a helper for the outcome it proves, because the reader should see what is being tested before how it is set up.
5. Must pass fakes into the code under test through its parameters instead of replacing modules, because injected fakes keep the dependency visible in the code under test.
6. Must create every piece of mutable state inside the test or a helper it calls, because shared state makes results depend on the order tests run in.
7. Must write table-driven cases as a loop over objects with named fields and a name in each test title, because positional arrays hide what each value means.
8. Must name the unit in `describe` and state the expected behavior in `test`, in the present tense ("rejects a manifest without a name"), because the test list then reads as a specification.
9. Must assert a whole value with one `toEqual` instead of several single-field assertions, because one comparison shows every difference at once.
10. Must write fakes as typed objects or classes that implement the real interface, because a fake that compiles against the interface breaks when the interface changes.
11. Avoid tests that only restate what the type checker or linter guarantees, such as the type of a return value, because they cost upkeep and catch nothing.
</conventions>

<examples>
Convention 4, arrangement in helpers.

Before:

```ts
test('rejects an expired token', () => {
  const clock = new FakeClock(new Date('2026-01-02'));
  const store = new MemoryTokenStore([token({ expiresAt: '2026-01-01' })]);
  const verifier = new TokenVerifier(store, clock);
  expect(verifier.verify('abc')).toEqual({ kind: 'expired' });
});
```

After:

```ts
test('rejects an expired token', () => {
  const verifier = createVerifierWithExpiredToken();

  expect(verifier.verify(EXPIRED_TOKEN_ID)).toEqual({ kind: 'expired' });
});
```

Convention 7, named table cases.

Before:

```ts
for (const [input, expected] of [
  ['', 0],
  ['a b', 2],
]) {
  test(input, () => {
    /* ... */
  });
}
```

After:

```ts
const cases = [
  { name: 'empty input', input: '', expected: 0 },
  { name: 'two words', input: 'a b', expected: 2 },
];

for (const { name, input, expected } of cases) {
  test(`counts words in ${name}`, () => {
    expect(countWords(input)).toBe(expected);
  });
}
```

</examples>

<anti_patterns>

- A test that reads a private field through bracket access or asserts how many times an internal helper was called; assert on the returned or observable result.
- A module-level variable that several tests mutate; build it per test.
- A partial fake cast with `as unknown as` to the real type; write a fake that implements the interface.
- A plugin test file outside `tests/`; `claude plugin test .` never collects it. Shell-script specs belong in `.github/tests/`, where `bun run test:scripts` runs them.
- When an existing test already breaks a convention, apply the conventions to the tests being written or changed, and name the others in the reply without rewriting them.

</anti_patterns>

<verification>
Before finishing a change to a test, run `make test`; then check that the new test fails when the behavior it names is broken, by reverting or altering that behavior once. A reviewer can confirm with `rg -n "as unknown as" -g '*.test.ts'` returning no new hits, and by reading the `test` titles as a list of behaviors.
</verification>
