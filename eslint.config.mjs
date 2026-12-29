import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'poker/**/*', 'chess/**/*', 'checkers/**/*', 'ludo/**/*', 'pool/**/*', 'portal/**/*', 'arena/**/*', 'tests/**/*', 'server.js']
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
