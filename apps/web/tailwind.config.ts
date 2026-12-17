import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Neutral scale used by the whole app. A cool, paper-like green-grey
        // replaces the generic slate so old utility names keep working.
        slate: {
          50: '#F3F5F0',
          100: '#E9EDE3',
          200: '#DDE3D6',
          300: '#C7D0BF',
          400: '#8D9A8F',
          500: '#6C7A70',
          600: '#58665D',
          700: '#414D46',
          800: '#2B352F',
          900: '#151D18',
          950: '#0C120E',
        },
        emerald: {
          50: '#E3F1E9',
          100: '#CFE7DB',
          200: '#A9D5C0',
          300: '#76BC9D',
          400: '#46A17C',
          500: '#1E7A54',
          600: '#196747',
          700: '#15563C',
          800: '#124631',
          900: '#0E3727',
          950: '#08251A',
        },
        purple: {
          50: '#F0EAF9',
          100: '#E3D8F4',
          200: '#C9B5E9',
          300: '#A98CDB',
          400: '#8A65CC',
          500: '#6D46B8',
          600: '#5B389C',
          700: '#4A2D80',
          800: '#3A2365',
          900: '#2C1B4D',
          950: '#1D1133',
        },
        sky: {
          50: '#E7EFF7',
          100: '#D3E3F1',
          200: '#B0CBE3',
          300: '#83ADD1',
          400: '#568DBC',
          500: '#2A6C9E',
          600: '#225A85',
          700: '#1C4B6E',
          800: '#173C58',
          900: '#122E44',
          950: '#0B1E2D',
        },
        ink: {
          DEFAULT: '#151D18',
          soft: '#2B352F',
          muted: '#5C6A61',
          faint: '#8D9A8F',
        },
        paper: {
          DEFAULT: '#F3F5F0',
          deep: '#E9EDE3',
        },
        line: {
          DEFAULT: '#DDE3D6',
          strong: '#C7D0BF',
        },
        bottle: {
          ungu: '#6D46B8',
          hijau: '#1E7A54',
          biru: '#2A6C9E',
        },
        'off-white': '#F8FAF7',
        charcoal: '#151D18',
        'gray-green': '#5C6A61',
        'red-vibrant': '#DC2626',
      },
      fontFamily: {
        sans: ['"Instrument Sans Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Bricolage Grotesque Variable"', '"Instrument Sans Variable"', 'sans-serif'],
        mono: ['"JetBrainsMono Nerd Font"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        md: '0.375rem',
        lg: '0.5rem',
        xl: '0.75rem',
        '2xl': '1rem',
        '3xl': '1.5rem',
      },
      boxShadow: {
        card: '0 10px 30px -12px rgba(21, 29, 24, 0.08)',
        lift: '0 1px 2px rgba(21, 29, 24, 0.05), 0 12px 32px -18px rgba(21, 29, 24, 0.28)',
      },
    },
  },
  plugins: [],
};

export default config;
