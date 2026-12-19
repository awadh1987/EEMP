import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'docs/legacy-firebase/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
