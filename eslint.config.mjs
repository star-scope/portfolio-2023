import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';

// Next's own recommended rules. `next lint` went away in Next 16, so linting
// now runs through ESLint directly (`npm run lint`).
export default defineConfig([
  ...nextVitals,
  {
    // These checks arrived with React 19's tooling. They point at patterns
    // that work today but could be written more cleanly; they stay visible as
    // warnings rather than blocking a build, so cleaning them up can be its
    // own careful change to the library screens.
    rules: {
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/purity': 'warn',
    },
  },
  globalIgnores(['.next/**', '.next-*/**', 'out/**', 'build/**', 'next-env.d.ts']),
]);
