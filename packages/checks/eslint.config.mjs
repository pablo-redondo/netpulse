// @ts-check
import base from '../../apps/api/eslint.config.mjs';

export default [
  ...base,
  {
    languageOptions: {
      parserOptions: { tsconfigRootDir: import.meta.dirname },
    },
  },
];
