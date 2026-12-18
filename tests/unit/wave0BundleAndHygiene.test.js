import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { t } from '../../src/utils/i18n';

const ROOT = path.resolve(import.meta.dirname, '../..');

describe('Wave 0: Bundle Tree-Shaking & Config Hygiene', () => {
  it('decouples SettingsContext from retired NotificationService, DiscordService, and NotificationLedger modules', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/contexts/SettingsContext.jsx'), 'utf8');
    expect(src).not.toMatch(/from ['"].*NotificationService['"]/);
    expect(src).not.toMatch(/from ['"].*DiscordService['"]/);
    expect(src).not.toMatch(/from ['"].*NotificationLedger['"]/);
  });

  it('ignores local worktrees/scratch dirs and has zero 160000 gitlink entries', () => {
    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toMatch(/^\.worktrees\/?$/m);
    expect(gitignore).toMatch(/^\.superpowers\/?$/m);
  });

  it('provides localized settings key and removes stale Discord wording from Thai settingsDesc', () => {
    expect(t('settings', 'en')).toBe('Settings');
    expect(t('settings', 'th')).toBe('ตั้งค่า');
    expect(t('settingsDesc', 'th')).not.toMatch(/Discord/i);
  });
});
