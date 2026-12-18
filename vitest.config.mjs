import { defineConfig } from 'vitest/config'

// Reservations use the browser's local time, including Swiss daylight saving time.
process.env.TZ = 'Europe/Zurich'

export default defineConfig({
  envDir: false,
  esbuild: { jsx: 'automatic' },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'api', include: ['tests/unit/*.test.js'], environment: 'node' }
      },
      {
        extends: true,
        test: {
          name: 'react',
          include: ['tests/unit/*.test.jsx'],
          environment: 'jsdom',
          setupFiles: ['tests/unit/setup.js']
        }
      }
    ]
  }
})
