/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        nsslp: {
          navy: '#0F3D73',
          blue: '#1E5FA8',
          green: '#2E8B57',
          emerald: '#49A34E',
          surface: '#F4F7FA',
        },
      },
    },
  },
  plugins: [],
};
