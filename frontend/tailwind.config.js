/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Base system palette
        canvas: '#F4F6F8',
        surface: '#FFFFFF',
        subtle: '#E9EEF3',
        line: '#CBD5E1',
        ink: {
          DEFAULT: '#0F172A',
          muted: '#475569',
        },
        navy: {
          DEFAULT: '#0B2545',
          light: '#163A66',
        },
        brand: {
          DEFAULT: '#0F766E',
          hover: '#115E59',
          soft: '#F0FDFA',
          border: '#99F6E4',
        },
        // Fixed semantic status palette
        emergency: {
          DEFAULT: '#DC2626',
          hover: '#B91C1C',
          soft: '#FEF2F2',
          border: '#FCA5A5',
          ink: '#7F1D1D',
        },
        safe: '#15803D',
        moderate: '#B45309',
        high: '#C2410C',
        critical: '#B91C1C',
      },
      fontFamily: {
        sans: [
          "'Noto Sans'",
          "'Noto Sans Devanagari'",
          "'Noto Sans Bengali'",
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
        mono: ["'JetBrains Mono'", 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        control: '8px',
        panel: '12px',
      },
      boxShadow: {
        surface: '0 2px 8px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.06)',
      },
    },
  },
  plugins: [],
}
