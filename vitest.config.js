import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    testTimeout: 15000,
    setupFiles: './tests/setup.js',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: [
        'src/services/**',
        'src/utils/**',
        'src/hooks/**',
        'src/repositories/**',
        'src/components/**',
        'src/contexts/**'
      ],
      // Discord delivery and its dedicated UI are intentionally retired. Keep the
      // global thresholds intact while excluding these dormant, unreachable modules.
      exclude: [
        'src/components/DiscordAssistantPanel.jsx',
        'src/components/DiscordWebhookInput.jsx',
        'src/components/settings/DiscordLivePreview.jsx',
        'src/services/DiscordService.js',
        'src/services/notifications/DiscordDispatcher.js',
        'src/services/notifications/DiscordMessageBuilder.js',
        'src/services/notifications/NotificationLedger.js',
        'src/utils/notifications.js',
        // Pure WebGL / React Three Fiber canvas scene files cannot execute WebGL frames in jsdom
        'src/components/cinematic/GauntletScene.jsx',
        'src/components/cinematic/GoldenGauntlet.jsx',
        'src/components/cinematic/CameraController.jsx',
        'src/components/cinematic/EnergyEffects.jsx'
      ],
      thresholds: {
        lines: 68,
        functions: 65,
        branches: 50,
        statements: 65
      }
    }
  }
});
