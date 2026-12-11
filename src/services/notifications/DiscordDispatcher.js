import {
  getAlertSettings,
  getSundayDigestTime,
  addNotificationHistoryLog,
  getHiddenCourses,
  getSchedule,
  getAssignments,
  getResources,
} from '../../utils/storage';
import { examRepository } from '../../repositories/examRepository';
import { getMergedExams } from '../../utils/examMerger';
import { resolveExamIsoDate } from '../../utils/courseEndDate';
import { logger } from '../../utils/logger';
import { DiscordService } from '../DiscordService';
import { NotificationLedger } from './NotificationLedger';
import {
  buildWeeklyDigestData,
  checkDeliveryGate,
  evaluateScheduleAndBriefingCandidates,
} from './NotificationEngine';
import { DiscordMessageBuilder } from './DiscordMessageBuilder';
import { getZonedDateParts, normalizeTimezone } from './timeUtils';
import { DISCORD_NOTIFICATIONS_ENABLED } from '../../config/notificationChannels';

function assertDiscordEnabled() {
  if (!DISCORD_NOTIFICATIONS_ENABLED) {
    throw new Error('Discord notifications are temporarily paused.');
  }
}

export async function sendDiscordAndTrack(targetUrl, payload, options = {}) {
  assertDiscordEnabled();
  const res = await DiscordService.sendWebhook(targetUrl, payload, options);
  if (options.email && !res?.recordedTelemetry) {
    const emailKey = String(options.email).toLowerCase().trim();
    const prev = NotificationLedger.getTelemetry(emailKey);
    NotificationLedger.recordTelemetry(emailKey, {
      lastAttemptAt: new Date().toISOString(),
      lastSuccessAt: new Date().toISOString(),
      lastSuccessType: options.eventType || 'discord_webhook',
      lastStatus: 'delivered',
      lastErrorMessage: null,
      consecutiveFailures: 0,
      totalDelivered: (Number(prev.totalDelivered) || 0) + 1,
    });
  }
  return res;
}

/**
 * Unified Discord event dispatcher with Ledger claiming, backoff, quiet hours,
 * independent notification history logging, and error telemetry.
 */
export async function dispatchDiscordCandidate(
  toEmail,
  webhookUrl,
  candidate,
  alertSettings,
  now = new Date(),
  { rethrowOnFailure = false } = {}
) {
  if (!DISCORD_NOTIFICATIONS_ENABLED) {
    return { sent: false, deferred: false, reason: 'discord_disabled' };
  }
  const nowMs = new Date(now).getTime();

  const gate = checkDeliveryGate(candidate.priority, alertSettings, now);
  if (!gate.allowed) {
    return { sent: false, deferred: gate.reason === 'quiet_hours_deferred', reason: gate.reason };
  }

  const legacyCheck = candidate.legacyDiscordType
    ? { assignmentId: candidate.sourceId, type: candidate.legacyDiscordType }
    : null;

  const eligibility = NotificationLedger.evaluateEligibility(toEmail, candidate.eventKey, {
    nowMs,
    legacyCheck,
    stage: candidate.stage,
    maxRetries: alertSettings.maxRetries ?? 3,
  });

  if (!eligibility.eligible) {
    return { sent: false, deferred: false, reason: eligibility.reason };
  }

  NotificationLedger.claim(
    toEmail,
    {
      eventKey: candidate.eventKey,
      eventType: candidate.eventType,
      sourceId: candidate.sourceId,
      stage: candidate.stage,
      priority: candidate.priority,
      channel: 'discord',
    },
    nowMs
  );

  try {
    await sendDiscordAndTrack(webhookUrl, candidate.payload, {
      email: toEmail,
      eventType: `${candidate.eventType}:${candidate.stage}`,
      maxRetries: Math.min(Number(alertSettings.maxRetries ?? 2), 3),
    });

    const legacyRecord = candidate.legacyDiscordType
      ? { assignmentId: candidate.sourceId, type: candidate.legacyDiscordType }
      : null;

    NotificationLedger.markDelivered(toEmail, candidate.eventKey, {
      legacyRecord,
      legacyRecords: candidate.legacyRecords || null,
      nowMs,
    });

    addNotificationHistoryLog(
      {
        title: candidate.historyTitle,
        type: candidate.legacyDiscordType || `discord:${candidate.eventType}:${candidate.stage}`,
        channel: 'discord',
        priority: candidate.priority,
        status: 'delivered',
        assignmentId: candidate.task?.id || undefined,
        targetPath: candidate.targetPath || '/dashboard',
        read: false,
      },
      toEmail
    );

    return { sent: true, reason: 'delivered' };
  } catch (discordErr) {
    const retryable = Boolean(discordErr?.retryable);
    const ambiguousTimeout = Boolean(discordErr?.ambiguousTimeout);

    NotificationLedger.markFailed(toEmail, candidate.eventKey, {
      errorMessage: DiscordService.scrubSecrets(discordErr?.message || 'Discord delivery failed'),
      retryable,
      ambiguousTimeout,
      maxRetries: alertSettings.maxRetries ?? 3,
      nowMs,
    });

    if (!retryable || ambiguousTimeout) {
      addNotificationHistoryLog(
        {
          title: ambiguousTimeout
            ? `Discord timeout (delivery uncertain): ${candidate.historyTitle}`
            : `Discord delivery failed: ${candidate.historyTitle}`,
          type: 'discord_error',
          channel: 'discord',
          priority: candidate.priority,
          status: ambiguousTimeout ? 'ambiguous' : 'failed',
          targetPath: '/settings',
          read: false,
        },
        toEmail
      );
    }

    logger.warn(`[Notify] Discord dispatch failed for ${candidate.eventKey}:`, DiscordService.scrubSecrets(discordErr?.message));
    if (rethrowOnFailure) throw discordErr;
    return { sent: false, failed: true, retryable, error: discordErr, reason: 'delivery_error' };
  }
}

export async function runTestDiscord(toEmail, webhookUrlOverride = '') {
  const alertSettings = getAlertSettings(toEmail);
  const sundayTime = alertSettings.weeklyDigestTime || getSundayDigestTime(toEmail);
  const targetUrl = (webhookUrlOverride || alertSettings.discordWebhookUrl || '').trim();

  const payload = DiscordService.buildTestPayload(toEmail, alertSettings, sundayTime);
  await sendDiscordAndTrack(targetUrl, payload, {
    email: toEmail,
    eventType: 'test_discord',
  });

  if (toEmail) {
    addNotificationHistoryLog(
      {
        title: 'Sent connection test message to Discord successfully',
        type: 'test_discord',
        channel: 'discord',
        status: 'delivered',
        targetPath: '/settings',
      },
      toEmail
    );
  }
}

export async function runManualDiscordDigest(toEmail, assignments = [], webhookUrlOverride = '') {
  const alertSettings = getAlertSettings(toEmail);
  const hiddenCourseIds = getHiddenCourses(toEmail);
  const targetUrl = (webhookUrlOverride || alertSettings.discordWebhookUrl || '').trim();

  const todoTasks = (Array.isArray(assignments) ? assignments : []).filter((a) => {
    if (a.status === 'done' || a.status === 'read') return false;
    if (a.courseId && hiddenCourseIds.includes(a.courseId)) return false;
    return true;
  });

  const includeExams = Boolean(
    alertSettings.includeExams || alertSettings.examCountdownEnabled
  );

  const payload = DiscordService.buildDigestPayload({
    title: 'Pending Assignments Digest',
    description:
      todoTasks.length > 0
        ? 'Here is a summary of all your currently unfinished coursework in Classroom Hub.'
        : 'All active courses are caught up — you have 0 pending assignments right now.',
    tasks: todoTasks,
    toEmail,
    includeExams,
    isWeeklyDigest: false,
  });

  await sendDiscordAndTrack(targetUrl, payload, {
    email: toEmail,
    eventType: 'manual_discord_digest',
  });

  if (toEmail) {
    addNotificationHistoryLog(
      {
        title: `Sent pending assignments digest to Discord (Total ${todoTasks.length} items)`,
        type: 'discord_digest',
        channel: 'discord',
        status: 'delivered',
        targetPath: '/dashboard',
      },
      toEmail
    );
  }
}

export async function runMorningBriefingPreview(toEmail, contextOverrides = {}, webhookUrlOverride = '') {
  const alertSettings = getAlertSettings(toEmail);
  const targetUrl = (webhookUrlOverride || alertSettings.discordWebhookUrl || '').trim();
  const hiddenCourseIds = getHiddenCourses(toEmail);
  const cachedExamsRes = examRepository.getStoredExamsForNotifications(toEmail);
  const examData = cachedExamsRes.success && cachedExamsRes.data ? cachedExamsRes.data : {};

  const { briefingCandidate } = evaluateScheduleAndBriefingCandidates({
    schedule: contextOverrides.schedule ?? getSchedule(toEmail),
    assignments: contextOverrides.assignments ?? getAssignments(toEmail),
    resources: contextOverrides.resources ?? getResources(toEmail),
    exams: contextOverrides.exams ?? examData.exams ?? [],
    manualExams: contextOverrides.manualExams ?? examData.manualExams ?? [],
    hiddenCourseIds,
    alertSettings,
    now: contextOverrides.now || new Date(),
    forcePreview: true,
  });

  if (!briefingCandidate) {
    throw new Error('Unable to generate Morning Briefing preview.');
  }

  await sendDiscordAndTrack(targetUrl, briefingCandidate.payload, {
    email: toEmail,
    eventType: 'preview_morning_briefing',
  });

  if (toEmail) {
    addNotificationHistoryLog(
      {
        title: 'Sent Morning Briefing preview to Discord',
        type: 'discord_morning_preview',
        channel: 'discord',
        status: 'delivered',
        targetPath: '/schedule',
      },
      toEmail
    );
  }
}

export async function runAssignmentReminderPreview(toEmail, assignmentsInput = null, webhookUrlOverride = '') {
  const alertSettings = getAlertSettings(toEmail);
  const targetUrl = (webhookUrlOverride || alertSettings.discordWebhookUrl || '').trim();
  const hiddenCourseIds = getHiddenCourses(toEmail);
  const rawTasks = Array.isArray(assignmentsInput) ? assignmentsInput : getAssignments(toEmail);

  const pending = (rawTasks || []).filter((a) => {
    if (!a || a.status === 'done' || a.status === 'read') return false;
    if (a.courseId && hiddenCourseIds.includes(a.courseId)) return false;
    return true;
  });

  if (pending.length === 0) {
    throw new Error('No pending assignments available to preview.');
  }

  const withDue = pending
    .filter((a) => Boolean(a.dueDate))
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  const sampleTask = withDue[0] || pending[0];

  const payload = DiscordMessageBuilder.buildAssignmentReminder(sampleTask, 'due_3_days', {
    timeZone: alertSettings.timezone,
    warningLabel: sampleTask.dueDate ? 'Assignment Preview' : 'No Due Date Preview',
  });

  await sendDiscordAndTrack(targetUrl, payload, {
    email: toEmail,
    eventType: 'preview_assignment_reminder',
  });

  if (toEmail) {
    addNotificationHistoryLog(
      {
        title: `Sent Assignment Reminder preview ('${sampleTask.title}')`,
        type: 'discord_assignment_preview',
        channel: 'discord',
        status: 'delivered',
        assignmentId: sampleTask.id,
        targetPath: `/assignments/${sampleTask.id}`,
      },
      toEmail
    );
  }
}

export async function runExamCountdownPreview(toEmail, webhookUrlOverride = '') {
  const alertSettings = getAlertSettings(toEmail);
  const targetUrl = (webhookUrlOverride || alertSettings.discordWebhookUrl || '').trim();
  const timeZone = normalizeTimezone(alertSettings.timezone);
  const nowParts = getZonedDateParts(new Date(), timeZone);
  const cachedRes = examRepository.getStoredExamsForNotifications(toEmail);
  const examData = cachedRes.success && cachedRes.data ? cachedRes.data : {};
  const merged = getMergedExams(examData.exams || [], examData.manualExams || [], {
    todayIso: nowParts?.dateStr,
  });

  const upcoming = merged
    .filter((ex) => {
      const iso = resolveExamIsoDate(ex);
      return iso && (!nowParts || iso >= nowParts.dateStr);
    })
    .sort((a, b) => (resolveExamIsoDate(a) > resolveExamIsoDate(b) ? 1 : -1));

  if (upcoming.length === 0) {
    throw new Error('No upcoming examinations found in your schedule to preview.');
  }

  const nextExam = upcoming[0];
  const payload = DiscordMessageBuilder.buildExamCountdown(nextExam, 'exam_3d', {
    daysLeft: 3,
    timeZone,
  });

  await sendDiscordAndTrack(targetUrl, payload, {
    email: toEmail,
    eventType: 'preview_exam_countdown',
  });

  if (toEmail) {
    addNotificationHistoryLog(
      {
        title: `Sent Exam Countdown preview ('${nextExam.subjectName || nextExam.courseName || nextExam.courseCode}')`,
        type: 'discord_exam_preview',
        channel: 'discord',
        status: 'delivered',
        targetPath: '/exam-room',
      },
      toEmail
    );
  }
}

export async function runWeeklyDigestPreview(toEmail, contextOverrides = {}, webhookUrlOverride = '') {
  const alertSettings = getAlertSettings(toEmail);
  const targetUrl = (webhookUrlOverride || alertSettings.discordWebhookUrl || '').trim();
  const hiddenCourseIds = getHiddenCourses(toEmail);
  const cachedExamsRes = examRepository.getStoredExamsForNotifications(toEmail);
  const examData = cachedExamsRes.success && cachedExamsRes.data ? cachedExamsRes.data : {};

  const weekly = buildWeeklyDigestData({
    assignments: contextOverrides.assignments ?? getAssignments(toEmail),
    resources: contextOverrides.resources ?? getResources(toEmail),
    schedule: contextOverrides.schedule ?? getSchedule(toEmail),
    exams: contextOverrides.exams ?? examData.exams ?? [],
    manualExams: contextOverrides.manualExams ?? examData.manualExams ?? [],
    hiddenCourseIds,
    alertSettings,
    now: contextOverrides.now || new Date(),
  });

  await sendDiscordAndTrack(targetUrl, weekly.payload, {
    email: toEmail,
    eventType: 'preview_weekly_digest',
  });

  if (toEmail) {
    addNotificationHistoryLog(
      {
        title: 'Sent Weekly Academic Report preview to Discord',
        type: 'discord_weekly_preview',
        channel: 'discord',
        status: 'delivered',
        targetPath: '/dashboard',
      },
      toEmail
    );
  }
}
