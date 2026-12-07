# graphql

The public API, which the website also uses. Imports `core`, `domain`, `graphql`, `graphql-yoga` and `@pothos/core`.

- Fields go in `src/schema.ts`. A resolver maps domain errors to `src/errors.ts` and hands the Effect to `context.run`.
- A field that reads the store goes in `storeReads` in `src/cost.ts`, so no one query can read it without bound.
- Every query the website sends goes in `src/operations.ts` with a result Schema. `src/operations.test.ts` checks
  each one against the schema.
