const path = require('path')

/** A colour that changes with the theme. */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    path.join(__dirname, 'src/renderer/index.html'),
    path.join(__dirname, 'src/renderer/src/**/*.{ts,tsx}')
  ],
  theme: {
    extend: {
      // "Signal" bright theme: warm paper backgrounds, ink-navy text, one safety-orange accent
      // (the colour of hi-vis gear and warning lights). "ink" = surfaces and borders, "fog" = text.
      // The values, for light and dark, are in src/renderer/src/index.css.
      colors: {
        ink: {
          950: v('ink-950'),
          900: v('ink-900'),
          850: v('ink-850'),
          800: v('ink-800'),
          700: v('ink-700'),
          600: v('ink-600'),
          500: v('ink-500')
        },
        fog: {
          100: v('fog-100'),
          200: v('fog-200'),
          300: v('fog-300'),
          400: v('fog-400')
        },
        head: v('head'),
        accent: {
          DEFAULT: '#ff5b2e',
          soft: v('accent-soft')
        },
        bubble: v('bubble'),
        shade: v('shade'),
        code: { bg: v('code-bg'), line: v('code-line'), text: v('code-text') },
        // Command blocks are dark in both themes, like a real terminal.
        term: {
          DEFAULT: v('term'),
          head: v('term-head'),
          line: v('term-line'),
          edge: v('term-edge'),
          text: '#eceef6',
          dim: '#a3a8c3'
        },
        red: {
          50: v('red-50'),
          600: v('red-600'),
          700: v('red-700'),
          800: v('red-800')
        },
        amber: {
          50: v('amber-50'),
          600: v('amber-600'),
          800: v('amber-800'),
          900: v('amber-900')
        },
        emerald: {
          50: v('emerald-50'),
          700: v('emerald-700'),
          800: v('emerald-800')
        }
      },      // Motion: only transform/opacity are animated, so it stays smooth on integrated graphics
      // and doesn't steal CPU from the local AI model.
      keyframes: {
        fadeUp: { from: { opacity: '0', transform: 'translateY(10px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        scaleIn: { from: { opacity: '0', transform: 'scale(0.96)' }, to: { opacity: '1', transform: 'scale(1)' } },
        float: { '0%, 100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } },
        glow: {
          '0%, 100%': { opacity: '0.35', transform: 'scale(0.92)' },
          '50%': { opacity: '0.7', transform: 'scale(1.08)' }
        },
        shine: { from: { transform: 'translateX(-130%) skewX(-20deg)' }, to: { transform: 'translateX(230%) skewX(-20deg)' } },
        aurora: {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '33%': { transform: 'translate(6%, 4%) scale(1.08)' },
          '66%': { transform: 'translate(-5%, 2%) scale(0.95)' }
        },
        orbit: { to: { transform: 'rotate(360deg)' } },
        pop: { '0%': { transform: 'scale(0.5)' }, '60%': { transform: 'scale(1.2)' }, '100%': { transform: 'scale(1)' } },
        scan: { from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(100%)' } },
        caret: { '0%, 100%': { opacity: '1' }, '50%': { opacity: '0' } },
        shimmer: { from: { backgroundPosition: '200% 0' }, to: { backgroundPosition: '-200% 0' } },
        splashOut: { to: { opacity: '0', visibility: 'hidden' } },
        grow: { from: { transform: 'scaleX(0)' }, to: { transform: 'scaleX(1)' } },
        chipGlow: {
          '0%': { boxShadow: '0 0 0 0 rgba(255, 91, 46, 0.5)' },
          '100%': { boxShadow: '0 0 0 10px rgba(255, 91, 46, 0)' }
        }
      },
      animation: {
        'fade-up': 'fadeUp 0.4s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        'fade-in': 'fadeIn 0.25s ease-out both',
        'scale-in': 'scaleIn 0.25s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        float: 'float 6s ease-in-out infinite',
        glow: 'glow 5s ease-in-out infinite',
        shine: 'shine 1.1s cubic-bezier(0.4, 0, 0.2, 1) 0.35s both',
        aurora: 'aurora 24s ease-in-out infinite',
        'aurora-slow': 'aurora 32s ease-in-out infinite reverse',
        orbit: 'orbit 9s linear infinite',
        'orbit-fast': 'orbit 1.6s linear infinite',
        pop: 'pop 0.35s cubic-bezier(0.2, 0.8, 0.2, 1) both',
        scan: 'scan 1.2s ease-out 0.1s both',
        caret: 'caret 1s steps(1) infinite',
        shimmer: 'shimmer 2.2s linear infinite',
        'splash-out': 'splashOut 0.45s ease-in 1.45s forwards',
        grow: 'grow 1.3s cubic-bezier(0.4, 0, 0.2, 1) 0.2s both',
        'chip-glow': 'chipGlow 1.2s ease-out 2'
      },
      fontFamily: {
        // Geist: interface text. Geist Mono: commands. Space Grotesk: headings only.
        display: ['"Space Grotesk Variable"', '"Geist Variable"', 'sans-serif'],
        sans: ['"Geist Variable"', 'Segoe UI', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono Variable"', 'Cascadia Code', 'Consolas', 'ui-monospace', 'monospace']
      }
    }
  },
  plugins: []
}
