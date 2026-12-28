import next from 'eslint-config-next/core-web-vitals';
import typescript from 'eslint-config-next/typescript';

const config = [
  { ignores: ['.next/**', 'playwright-report/**', 'test-results/**', 'next-env.d.ts'] },
  ...next,
  ...typescript,
  {
    // Advice for projects that use the React Compiler. This one does not, and reads what the
    // browser has stored after the first drawing on purpose: the server cannot know it.
    rules: {
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      // Meant for the old pages folder. It goes by the word "app/" in the path of a file, and
      // Document.tsx, which draws the whole page for the layouts, is in another folder.
      '@next/next/no-head-element': 'off',
    },
  },
];

export default config;
