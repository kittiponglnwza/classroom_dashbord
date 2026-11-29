import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  buildAllowedOrigins,
  checkOriginAllowed,
  extractBearerToken,
  createInMemoryLimiter,
  parseJsonBody,
} from '../../api/_lib/security.js';
import { syncManager } from '../../src/services/SyncManager';
import CloudScriptPanel from '../../src/components/settings/CloudScriptPanel';
import { evaluateExamCandidates } from '../../src/services/notifications/NotificationEngine';
import { buildKmutnbRegBookmarklet } from '../../src/services/parsers/kmutnbRegParser';

describe('Shared Serverless Security Library (api/_lib/security.js)', () => {
  it('enforces origin, sec-fetch-site, and ALLOWED_ORIGINS allowlist', () => {
    const allowed = buildAllowedOrigins({ ALLOWED_ORIGINS: 'https://staging.example.com' });

    expect(
      checkOriginAllowed(
        { headers: { 'sec-fetch-site': 'cross-site', origin: 'https://classrooms-hub.vercel.app' } },
        allowed
      )
    ).toBe(false);

    expect(
      checkOriginAllowed(
        { headers: { origin: 'https://evil.example.com', host: 'classrooms-hub.vercel.app' } },
        allowed
      )
    ).toBe(false);

    expect(
      checkOriginAllowed(
        { headers: { origin: 'https://staging.example.com', host: 'classrooms-hub.vercel.app' } },
        allowed
      )
    ).toBe(true);

    expect(
      checkOriginAllowed(
        { headers: { origin: 'http://localhost:5173', host: 'localhost:5173' } },
        allowed
      )
    ).toBe(true);
  });

  it('validates Bearer tokens strictly and rejects malformed or oversized values', () => {
    expect(extractBearerToken({ headers: { authorization: 'Bearer valid-tok-123' } })).toBe('valid-tok-123');
    expect(extractBearerToken({ headers: { authorization: 'Basic abc' } })).toBeNull();
    expect(extractBearerToken({ headers: { authorization: `Bearer ${'a'.repeat(5000)}` } })).toBeNull();
    expect(extractBearerToken({ headers: {} })).toBeNull();
  });

  it('enforces rate-limit windows and resets cleanly once elapsed', () => {
    let now = 1_000_000;
    const check = createInMemoryLimiter(() => now);

    expect(check('ip:1', 2, 60).allowed).toBe(true);
    expect(check('ip:1', 2, 60).allowed).toBe(true);
    const blocked = check('ip:1', 2, 60);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    now += 61_000;
    expect(check('ip:1', 2, 60).allowed).toBe(true);
  });

  it('validates JSON body object structure and enforces max byte limit', async () => {
    const okRes = await parseJsonBody({ body: '{"hello":"world"}' }, 1024);
    expect(okRes).toEqual({ ok: true, data: { hello: 'world' } });

    const arrRes = await parseJsonBody({ body: '[1,2,3]' }, 1024);
    expect(arrRes.ok).toBe(false);
    expect(arrRes.status).toBe(400);

    const bigRes = await parseJsonBody({ body: { payload: 'x'.repeat(200) } }, 64);
    expect(bigRes.ok).toBe(false);
    expect(bigRes.status).toBe(413);
  });
});

describe('SyncManager & Lazy CloudScriptPanel Resilience', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('does not throw when BroadcastChannel delivers a message during restricted storage access', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Storage unavailable during teardown');
    });

    const handler = syncManager.broadcastChannel?.onmessage;
    if (typeof handler === 'function') {
      expect(() =>
        handler({ data: { type: 'remote_applied', email: 'student@kmutnb.ac.th' } })
      ).not.toThrow();
    }
    spy.mockRestore();
  });

  it('lazily resolves getAppsScript() and copies the generated script on click', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const getAppsScript = vi.fn().mockResolvedValue('// Generated 24/7 Apps Script');
    render(
      <CloudScriptPanel
        lang="en"
        getAppsScript={getAppsScript}
        onToggleEmbedWebhook={() => {}}
      />
    );

    fireEvent.click(screen.getByTestId('copy-apps-script-btn'));

    await waitFor(() => {
      expect(getAppsScript).toHaveBeenCalledTimes(1);
      expect(writeText).toHaveBeenCalledWith('// Generated 24/7 Apps Script');
    });
  });

  it('routes exam countdown notifications to /exam-room (never broken /exams) and hardens bookmarklet window.open', () => {
    const now = new Date('2026-12-07T09:00:00+07:00');
    const { candidates } = evaluateExamCandidates({
      exams: [
        {
          id: 'ex-1',
          courseCode: '040613100',
          subjectName: 'Algorithms',
          date: '10/12/2026',
          rawIsoDate: '2026-12-10',
          time: '09:00-12:00',
          room: '78-502',
          seat: 'A10',
        },
      ],
      manualExams: [],
      alertSettings: {
        examCountdownEnabled: true,
        exam3Days: true,
        timezone: 'Asia/Bangkok',
      },
      now,
    });

    expect(candidates.length).toBeGreaterThan(0);
    for (const candidate of candidates) {
      expect(candidate.targetPath).toBe('/exam-room');
    }

    const bookmarklet = buildKmutnbRegBookmarklet('https://classrooms-hub.vercel.app');
    expect(decodeURIComponent(bookmarklet)).toContain("'_blank','noopener'");
  });
});
