// Register jest-dom on the global `expect` the tests use (globals: true). Importing
// '@testing-library/jest-dom/vitest' instead extends the `expect` it imports from 'vitest', which
// on Windows was sometimes a second module instance, so tests failed with "Invalid Chai property".
import type {} from '@testing-library/jest-dom/vitest';
import * as matchers from '@testing-library/jest-dom/matchers';

expect.extend(matchers);
