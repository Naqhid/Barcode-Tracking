/** Same palette as the original HTML mockup. */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ft: {
          navy: '#0B3A82',
          blue: '#1E6FD9',
          green: '#22A552',
          orange: '#E8730C',
          purple: '#6B2FA0',
          teal: '#0E8F6B',
          grey: '#8A97AD',
          red: '#D93B3B',
          bg: '#F3F7FD',
          text: '#1B2A44',
          muted: '#5C6B82',
          line: '#D9E3F2',
          field: '#B8C7DE',
          sky: '#7FB8FF',
        },
      },
      fontFamily: { sans: ['"Segoe UI"', 'Helvetica', 'Arial', 'sans-serif'] },
    },
  },
  plugins: [],
};
