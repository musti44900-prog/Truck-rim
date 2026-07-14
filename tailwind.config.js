/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'system-ui', 'sans-serif'],
        display: ['"Bebas Neue"', 'Inter', 'sans-serif'],
      },
      colors: {
        accent: {
          DEFAULT: '#d4f54d',
          dim: 'rgba(212,245,77,0.13)',
          edge: 'rgba(212,245,77,0.28)',
        },
        surface: {
          DEFAULT: '#1a1a1a',
          2: '#1e1e1e',
        },
        line: {
          DEFAULT: '#252525',
          strong: '#333333',
        },
        trust: '#d4f54d',
      },
    },
  },
  plugins: [],
}
