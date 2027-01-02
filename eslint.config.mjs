import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import js from '@eslint/js';
import tseslintPlugin from '@typescript-eslint/eslint-plugin';
import tseslintParser from '@typescript-eslint/parser';
import globals from 'globals';
import eslintConfigPrettier from 'eslint-config-prettier/flat';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPluginPath = path.join(__dirname, 'dist', 'index.mjs');
const nodeMajor = Number(process.versions.node.split('.')[0]);

if (!fs.existsSync(distPluginPath)) {
  throw new Error('dist/index.mjs not found. Run "npm run build" before running "npm run lint".');
}

const { default: aiGuardrails } = await import(pathToFileURL(distPluginPath).href);
// eslint-plugin-jsdoc v65+ uses ES2024 /v regex flags (Node >= 20).
const jsdocConfigs =
  nodeMajor >= 20
    ? [
        {
          files: ['src/**/*.ts'],
          plugins: {
            jsdoc: (await import('eslint-plugin-jsdoc')).default
          },
          rules: {
            'jsdoc/require-jsdoc': [
              'error',
              {
                require: {
                  ArrowFunctionExpression: false,
                  ClassDeclaration: false,
                  ClassExpression: false,
                  FunctionDeclaration: false,
                  FunctionExpression: false,
                  MethodDefinition: false
                },
                contexts: ['ExportNamedDeclaration', 'ExportDefaultDeclaration']
              }
            ]
          }
        }
      ]
    : [];

export default [
  {
    ignores: ['dist/**', 'coverage/**', 'node_modules/**', '.stress-tests/**']
  },
  js.configs.recommended,
  ...tseslintPlugin.configs['flat/recommended'],
  {
    files: ['**/*.{ts,js,mjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.es2022,
        ...globals.node,
        ...globals.jest
      }
    }
  },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslintParser
    }
  },
  {
    files: ['**/*.js'],
    languageOptions: {
      sourceType: 'commonjs'
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off'
    }
  },
  {
    ...aiGuardrails.flatConfigs.recommended,
    files: ['src/**/*.ts']
  },
  ...jsdocConfigs,
  eslintConfigPrettier
];
