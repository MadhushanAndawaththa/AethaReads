/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  darkMode: 'class',
  // Our reading theme is also called "sepia"; Tailwind's filter of that name would tint the whole page.
  corePlugins: { sepia: false },
  theme: {
    extend: {
      colors: {
        // Lac red, the ground colour of Kandyan temple murals.
        brand: {
          50: '#fdf3f1', 100: '#fbe2dd', 200: '#f6c4bb', 300: '#ee9c8e', 400: '#e2705e',
          500: '#cf4a37', 600: '#b13324', 700: '#91271b', 800: '#742018', 900: '#5a1a14',
        },
        gold: { 400: '#efc46d', 500: '#c98f1e' },
      },
      fontFamily: {
        // See src/app/fonts.css.
        sans: ['Noto Sans', 'Noto Sans Fallback', 'Noto Sans Sinhala', 'Noto Sans Tamil', 'system-ui', 'sans-serif'],
        display: ['Abhaya Libre', 'Abhaya Libre Fallback', 'Noto Serif Tamil Title', 'Georgia', 'serif'],
        reading: ['Noto Serif', 'Noto Serif Fallback', 'Noto Serif Sinhala', 'Noto Serif Tamil', 'Georgia', 'serif'],
      },
      screens: { xs: '375px' },
    },
  },
};
