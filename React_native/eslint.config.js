// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [
          {
            name: 'react-native',
            importNames: ['SafeAreaView'],
            message: "Import SafeAreaView from 'react-native-safe-area-context'.",
          },
          {
            name: 'react-native',
            importNames: ['useSafeAreaInsets', 'SafeAreaProvider'],
            message: "Import safe area utilities from 'react-native-safe-area-context'.",
          },
        ],
      }],
    },
  },
  {
    files: ['src/**/*.{js,jsx,ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error',
        {
          selector: "Literal[value=/row-reverse/]",
          message: "Use row for RTL layouts; avoid row-reverse.",
        },
        ...['marginLeft', 'marginRight', 'paddingLeft', 'paddingRight'].flatMap(property => [
          {
            selector: `Property[key.name='${property}']`,
            message: `Use logical ${property.startsWith('margin') ? 'marginStart/marginEnd' : 'paddingStart/paddingEnd'} properties for RTL layouts.`,
          },
          {
            selector: `Property[key.value='${property}']`,
            message: `Use logical ${property.startsWith('margin') ? 'marginStart/marginEnd' : 'paddingStart/paddingEnd'} properties for RTL layouts.`,
          },
        ]),
      ],
    },
  },
]);
