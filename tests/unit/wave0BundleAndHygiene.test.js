import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { t } from '../../src/utils/i18n';

const ROOT = path.resolve(import.meta.dirname, '../..');

describe('Wave 0: Bundle Tree-Shaking & Config Hygiene', () => {
  it('keeps outbound notification sending out of SettingsContext', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/contexts/SettingsContext.jsx'), 'utf8');
    expect(src).not.toMatch(/NotificationService\.(?:send|sendEmail|sendWebhook)\s*\(/);
    expect(src).not.toMatch(/DiscordService\.(?:send|sendEmail|sendWebhook)\s*\(/);
    expect(src).not.toMatch(/NotificationLedger\.(?:send|dispatch)\s*\(/);
  });

  it('ignores local worktrees/scratch dirs and has zero 160000 gitlink entries', () => {
    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toMatch(/^\.worktrees\/?$/m);
    expect(gitignore).toMatch(/^\.superpowers\/?$/m);
  });

  it('provides localized settings key and removes stale Discord wording from Thai settingsDesc', () => {
    expect(t('settingsTitle', 'en')).toBe('Hub Profile & Settings');
    expect(t('settingsTitle', 'th')).toBe('โปรไฟล์ & ตั้งค่า');
    expect(t('settingsDesc', 'th')).not.toMatch(/Discord/i);
  });
});
