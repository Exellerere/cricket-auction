/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        cricket: {
          green: '#10B981',
          emerald: '#059669',
          navy: '#0B1120',
          dark: '#0F172A',
          card: '#1E293B',
          lightBg: '#F8FAFC',
          lightCard: '#FFFFFF',
          gold: '#F59E0B',
          red: '#EF4444',
        },
      },
    },
  },
  plugins: [],
};
