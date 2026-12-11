import { describe, it, expect } from 'vitest';
import { DISCORD_NOTIFICATIONS_ENABLED } from '../../src/config/notificationChannels';
import { sendDiscordAndTrack } from '../../src/services/notifications/DiscordDispatcher';
import { getAppsScriptTemplate } from '../../src/utils/appsScriptTemplate';

describe('Discord notification shutdown', () => {
  it('keeps Discord delivery disabled at the dispatcher boundary', async () => {
    expect(DISCORD_NOTIFICATIONS_ENABLED).toBe(false);
    await expect(
      sendDiscordAndTrack('https://discord.com/api/webhooks/test/token', { content: 'test' })
    ).rejects.toThrow(/temporarily paused/i);
  });

  it('does not enable Discord in generated Apps Script', () => {
    const script = getAppsScriptTemplate([], { enableDiscord: true });
    expect(script).toContain('ENABLE_DISCORD: false');
  });
});
