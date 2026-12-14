/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  // Colours use inline alpha modifiers (e.g. bg-black/50). Omit unused
  // legacy *-opacity utilities and their per-colour custom properties.
  corePlugins: { backgroundOpacity: false, borderOpacity: false, textOpacity: false },
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#eef8f6',
          100: '#c8eee8',
          200: '#a0e0d5',
          300: '#79d3c5',
          400: '#4496d5',
          500: '#3a80c0',
          600: '#2f68a5',
          700: '#481c5f',
          800: '#331a55',
          900: '#28184d',
          950: '#1d1b4f',
        },
        accent: {
          50: '#fefaf7',
          100: '#fff3e0',
          200: '#ffd56e',
          300: '#fdb27a',
          400: '#f4c25f',
          500: '#f14a72',
          600: '#d93d63',
          700: '#b83054',
          800: '#8e2541',
          900: '#6e1e30',
          950: '#4a1520',
        },
        teal: {
          400: '#00a8ba',
          500: '#009aab',
          600: '#008595',
        },
        mint: {
          300: '#a0e8dc',
          400: '#79d3c5',
          500: '#5cbfb0',
        },
        coral: {
          400: '#f47090',
          500: '#f14a72',
          600: '#d93d63',
        },
        peach: {
          300: '#ffd56e',
          400: '#fdb27a',
          500: '#f4c25f',
        },
        gold: {
          300: '#ffd56e',
          400: '#f4c25f',
          500: '#f0d62a',
        },
        neutral: {
          50: '#f5f7fa',
          100: '#e8ecf1',
          200: '#d4dae4',
          300: '#a0afc2',
          400: '#8494ab',
          500: '#6b7d96',
          600: '#556780',
          700: '#42526b',
          800: '#313e55',
          900: '#222d40',
          950: '#151c2b',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 1px 3px 0 rgba(0, 0, 0, 0.3), 0 1px 2px -1px rgba(0, 0, 0, 0.2)',
        card: '0 1px 3px 0 rgba(0, 0, 0, 0.3), 0 4px 12px -4px rgba(0, 0, 0, 0.25)',
        elevated: '0 8px 30px -4px rgba(0, 0, 0, 0.4), 0 2px 8px -2px rgba(0, 0, 0, 0.3)',
        glow: '0 0 20px -2px rgba(68, 150, 213, 0.5), 0 0 40px -4px rgba(68, 150, 213, 0.25)',
        'glow-accent': '0 0 20px -2px rgba(241, 74, 114, 0.4), 0 0 40px -4px rgba(241, 74, 114, 0.2)',
        'glow-teal': '0 0 20px -2px rgba(0, 168, 186, 0.4), 0 0 40px -4px rgba(0, 168, 186, 0.2)',
        'glow-gold': '0 0 20px -2px rgba(253, 178, 122, 0.4), 0 0 40px -4px rgba(253, 178, 122, 0.2)',
        'glow-sm': '0 0 10px -2px rgba(68, 150, 213, 0.4)',
        'inner-glow': 'inset 0 1px 0 0 rgba(255, 255, 255, 0.05)',
      },
      backgroundImage: {
        'gradient-primary': 'linear-gradient(135deg, #1d1b4f 0%, #481c5f 40%, #4496d5 100%)',
        'gradient-warm': 'linear-gradient(135deg, #481c5f 0%, #f14a72 50%, #fdb27a 100%)',
        'gradient-surface': 'linear-gradient(180deg, #1d1b4f 0%, #28184d 50%, #331a55 100%)',
        'gradient-card': 'linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.02) 100%)',
        'gradient-glow': 'linear-gradient(135deg, rgba(68,150,213,0.15) 0%, rgba(241,74,114,0.08) 50%, rgba(0,168,186,0.15) 100%)',
        'gradient-border': 'linear-gradient(135deg, rgba(68,150,213,0.5), rgba(241,74,114,0.3), rgba(0,168,186,0.5))',
        'gradient-fun': 'linear-gradient(135deg, #f14a72 0%, #fdb27a 25%, #f4c25f 50%, #79d3c5 75%, #4496d5 100%)',
        'shimmer': 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.05) 50%, transparent 100%)',
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'slide-up': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'glow-pulse': {
          '0%, 100%': { opacity: '0.5' },
          '50%': { opacity: '1' },
        },
        'shimmer': {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        'border-rotate': {
          '0%': { '--angle': '0deg' },
          '100%': { '--angle': '360deg' },
        },
        'float': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        'float-slow': {
          '0%, 100%': { transform: 'translateY(0) rotate(0deg)' },
          '50%': { transform: 'translateY(-12px) rotate(3deg)' },
        },
        'float-reverse': {
          '0%, 100%': { transform: 'translateY(0) rotate(0deg)' },
          '50%': { transform: 'translateY(8px) rotate(-2deg)' },
        },
        'draw-path': {
          '0%': { strokeDashoffset: '1000' },
          '100%': { strokeDashoffset: '0' },
        },
        'pop-in': {
          '0%': { opacity: '0', transform: 'scale(0)' },
          '70%': { transform: 'scale(1.1)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        'spin-slow': {
          '0%': { transform: 'rotate(0deg)' },
          '100%': { transform: 'rotate(360deg)' },
        },
        'bounce-gentle': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-4px)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.2s ease-out',
        'slide-up': 'slide-up 0.25s ease-out',
        'scale-in': 'scale-in 0.2s ease-out',
        'glow-pulse': 'glow-pulse 3s ease-in-out infinite',
        'shimmer': 'shimmer 3s ease-in-out infinite',
        'float': 'float 6s ease-in-out infinite',
        'float-slow': 'float-slow 8s ease-in-out infinite',
        'float-reverse': 'float-reverse 7s ease-in-out infinite',
        'draw-path': 'draw-path 3s ease-in-out forwards',
        'pop-in': 'pop-in 0.5s ease-out forwards',
        'spin-slow': 'spin-slow 20s linear infinite',
        'bounce-gentle': 'bounce-gentle 2s ease-in-out infinite',
      },
    },
  },
  plugins: [require('@tailwindcss/forms')],
};
