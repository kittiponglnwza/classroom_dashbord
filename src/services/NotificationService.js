import {
  getEnableEmailAlerts,
  getAlertSettings,
  getSundayDigestTime,
  getSentNotifications,
  saveSentNotifications,
  getDailyEmailLimit,
  saveDailyEmailLimit,
  addNotificationHistoryLog,
  getHiddenCourses,
  getLastSync,
  getSchedule,
  getAssignments,
  getResources,
  getDeletedIds
} from '../utils/storage';
import { GoogleRepository } from '../repositories/GoogleRepository';
import { examRepository } from '../repositories/examRepository';
import { getMergedExams } from '../utils/examMerger';
import { escapeHtml, sanitizeExternalUrl } from '../utils/sanitize';
import { NOTIFICATION_CONFIG } from '../config/notification';
import { DISCORD_NOTIFICATIONS_ENABLED } from '../config/notificationChannels';
import { logger } from '../utils/logger';
import { getCalendarDaysDiff, parseLocalDateInput } from '../utils/dateUtils';
import { getHexColor } from '../utils/colors';
import { DiscordService } from './DiscordService';
import {
  buildEventIdentity,
  NotificationLedger
} from './notifications/NotificationLedger';
import {
  buildAcademicSnapshot,
  buildWeeklyDigestData,
  checkDeliveryGate,
  evaluateAssignmentCandidates,
  evaluateExamCandidates,
  evaluateScheduleAndBriefingCandidates,
  filterNewClassroomItems,
  isWeeklyDigestWindowDue
} from './notifications/NotificationEngine';
import { PRIORITY } from './notifications/notificationSchema';
import {
  getZonedDateParts,
  hasTimePassedToday,
  normalizeTimezone
} from './notifications/timeUtils';
import { wrapHtmlEmail, buildExamsHtml } from './notifications/EmailTemplateBuilder';
import {
  sendDiscordAndTrack,
  dispatchDiscordCandidate,
  runTestDiscord,
  runManualDiscordDigest,
  runMorningBriefingPreview,
  runAssignmentReminderPreview,
  runExamCountdownPreview,
  runWeeklyDigestPreview
} from './notifications/DiscordDispatcher';

const SENT_RECORD_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const NEW_POST_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_NEW_POST_RECORDS = 500;
const NEW_POST_RECORD_TYPE = 'new_post';
const DISCORD_NEW_POST_RECORD_TYPE = 'discord_new_post';
const isNewPostRecordType = (type) =>
  type === NEW_POST_RECORD_TYPE || type === DISCORD_NEW_POST_RECORD_TYPE;
const inTabLocks = new Map();

export class NotificationService {
  /**
   * Wraps email body in a clean dark HTML email template
   */
  static wrapHtmlEmail(title, contentHtml) {
    return wrapHtmlEmail(title, contentHtml);
  }

  static localDateStamp(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  static hasDailyQuota(email) {
    const limit = getDailyEmailLimit(email);
    const sentToday = limit.lastSentDate === this.localDateStamp() ? Number(limit.count) || 0 : 0;
    return sentToday < NOTIFICATION_CONFIG.maxDailyEmails;
  }

  static recordEmailSent(email) {
    const todayStr = this.localDateStamp();
    const limit = getDailyEmailLimit(email);
    if (limit.lastSentDate === todayStr) {
      limit.count = (Number(limit.count) || 0) + 1;
    } else {
      limit.lastSentDate = todayStr;
      limit.count = 1;
    }
    saveDailyEmailLimit(limit, email);
  }

  static persistSentRecord(email, record) {
    this.persistSentRecords(email, [record]);
  }

  static persistSentRecords(email, records) {
    const current = getSentNotifications(email);
    const isKnown = (rec, list) =>
      list.some((r) => r.assignmentId === rec.assignmentId && r.type === rec.type);
    const additions = [];
    records.forEach((rec) => {
      if (!isKnown(rec, current) && !isKnown(rec, additions)) additions.push(rec);
    });
    if (additions.length === 0) return;
    const cutoff = Date.now() - SENT_RECORD_RETENTION_MS;
    const newPostRecords = current.filter((r) => isNewPostRecordType(r.type));
    const otherPruned = current.filter((r) => {
      if (isNewPostRecordType(r.type)) return false;
      const t = new Date(r.sentAt).getTime();
      return Number.isNaN(t) || t >= cutoff;
    });
    const combinedNewPosts = [
      ...newPostRecords,
      ...additions.filter((r) => isNewPostRecordType(r.type))
    ].slice(-MAX_NEW_POST_RECORDS);
    const combinedOthers = [
      ...otherPruned,
      ...additions.filter((r) => !isNewPostRecordType(r.type))
    ];
    saveSentNotifications([...combinedNewPosts, ...combinedOthers], email);
  }

  /**
   * Serializes notification evaluation per user across tabs (Web Locks API) and within a tab
   * (promise chain fallback) so two concurrent runs cannot send duplicate notifications.
   */
  static async withNotificationLock(email, fn) {
    const lockName = `classroom_hub_notify_${(email || '').toLowerCase().trim()}`;
    if (
      typeof navigator !== 'undefined' &&
      navigator.locks &&
      typeof navigator.locks.request === 'function'
    ) {
      return navigator.locks.request(lockName, () => fn());
    }
    const previous = inTabLocks.get(lockName) || Promise.resolve();
    const run = previous.catch(() => {}).then(() => fn());
    const tail = run.catch(() => {});
    inTabLocks.set(lockName, tail);
    try {
      return await run;
    } finally {
      if (inTabLocks.get(lockName) === tail) inTabLocks.delete(lockName);
    }
  }

  /**
   * Generates Upcoming Exams HTML table for Gmail digests using canonical `getMergedExams()`.
   */
  static buildExamsHtml(toEmail, isWeeklyDigest = false, now = new Date()) {
    return buildExamsHtml(toEmail, isWeeklyDigest, now);
  }

  static async sendDiscordAndTrack(targetUrl, payload, options = {}) {
    return sendDiscordAndTrack(targetUrl, payload, options);
  }

  /**
   * Internal unified Discord event dispatcher with Ledger claiming, backoff, quiet hours,
   * independent notification history logging (even when Gmail is active!), and error telemetry.
   */
  static async dispatchDiscordCandidate(
    toEmail,
    webhookUrl,
    candidate,
    alertSettings,
    now = new Date(),
    options = {}
  ) {
    return dispatchDiscordCandidate(toEmail, webhookUrl, candidate, alertSettings, now, options);
  }

  static async triggerTestEmail(accessToken, toEmail) {
    return this.withNotificationLock(toEmail, async () => {
      if (!this.hasDailyQuota(toEmail)) {
        throw new Error(
          `Failed to send test email: Daily email limit (${NOTIFICATION_CONFIG.maxDailyEmails}) reached.`
        );
      }

      const alertSettings = getAlertSettings(toEmail);
      const time = getSundayDigestTime(toEmail);

      const body = `
        <h2 class="title" style="color: #34D399;">Gmail Integration Connected</h2>
        <p class="desc">
          Classroom Hub is connected to your Gmail account and will send alerts based on your trigger preferences below.
        </p>
        <div style="border-top: 1px solid #2A3140; padding-top: 15px; margin-top: 15px;">
          <h3 style="font-size: 13px; color: #EEF0F5; margin-top: 0;">Active Trigger Summary:</h3>
          <ul style="font-size: 12px; color: #A1AAB9; padding-left: 20px; line-height: 1.8;">
            <li>7 Days Before Due: <strong>${alertSettings.due7Days ? 'Enabled' : 'Disabled'}</strong></li>
            <li>3 Days Before Due: <strong>${alertSettings.due3Days ? 'Enabled' : 'Disabled'}</strong></li>
            <li>1 Day Before Due: <strong>${alertSettings.due1Day ? 'Enabled' : 'Disabled'}</strong></li>
            <li>Due Today: <strong>${alertSettings.dueToday ? 'Enabled' : 'Disabled'}</strong></li>
            <li>Overdue Catch-Up: <strong>${alertSettings.overdue1Day ? 'Enabled' : 'Disabled'}</strong></li>
            <li>New Posts (Consolidated): <strong>${alertSettings.newPosts ? 'Enabled' : 'Disabled'}</strong></li>
            <li>Sunday Digest: <strong>${alertSettings.sundayDigest ? `Every Sunday at ${escapeHtml(time)}` : 'Disabled'}</strong></li>
          </ul>
        </div>
      `;

      const html = this.wrapHtmlEmail('Classroom Hub: Gmail Integration Success', body);
      await GoogleRepository.sendEmail(accessToken, toEmail, 'Classroom Hub: Gmail Integration Success', html);
      this.recordEmailSent(toEmail);

      addNotificationHistoryLog(
        {
          title: 'Sent connection test email successfully',
          type: 'test_email',
          channel: 'email',
          targetPath: '/settings'
        },
        toEmail
      );
    });
  }

  static async triggerTestDiscord(toEmail, webhookUrlOverride = '') {
    return this.withNotificationLock(toEmail || 'default', () =>
      runTestDiscord(toEmail, webhookUrlOverride)
    );
  }

  static async triggerManualDiscordDigest(toEmail, assignments = [], webhookUrlOverride = '') {
    return this.withNotificationLock(toEmail || 'default', () =>
      runManualDiscordDigest(toEmail, assignments, webhookUrlOverride)
    );
  }

  /**
   * Sends a live Morning Briefing preview to Discord using the user's real schedule, tasks, and exams
   * without consuming the daily automated Morning Briefing deduplication key.
   */
  static async triggerMorningBriefingPreview(toEmail, contextOverrides = {}, webhookUrlOverride = '') {
    return this.withNotificationLock(toEmail || 'default', () =>
      runMorningBriefingPreview(toEmail, contextOverrides, webhookUrlOverride)
    );
  }

  /**
   * Sends a live Assignment Reminder preview using the nearest real pending assignment.
   */
  static async triggerAssignmentReminderPreview(toEmail, assignmentsInput = null, webhookUrlOverride = '') {
    return this.withNotificationLock(toEmail || 'default', () =>
      runAssignmentReminderPreview(toEmail, assignmentsInput, webhookUrlOverride)
    );
  }

  /**
   * Sends a live Exam Countdown preview using the next upcoming merged exam.
   */
  static async triggerExamCountdownPreview(toEmail, webhookUrlOverride = '') {
    return this.withNotificationLock(toEmail || 'default', () =>
      runExamCountdownPreview(toEmail, webhookUrlOverride)
    );
  }

  /**
   * Sends a live Weekly Academic Report preview to Discord.
   */
  static async triggerWeeklyDigestPreview(toEmail, contextOverrides = {}, webhookUrlOverride = '') {
    return this.withNotificationLock(toEmail || 'default', () =>
      runWeeklyDigestPreview(toEmail, contextOverrides, webhookUrlOverride)
    );
  }

  static async triggerManualDigest(accessToken, toEmail, assignments) {
    return this.withNotificationLock(toEmail, async () => {
      if (!this.hasDailyQuota(toEmail)) {
        throw new Error(
          `Failed to send task digest: Daily email limit (${NOTIFICATION_CONFIG.maxDailyEmails}) reached.`
        );
      }

      const alertSettings = getAlertSettings(toEmail);
      const hiddenCourseIds = getHiddenCourses(toEmail);

      const todoTasks = assignments.filter((a) => {
        if (a.status === 'done' || a.status === 'read') return false;
        if (a.courseId && hiddenCourseIds.includes(a.courseId)) return false;
        return true;
      });

      const hasUpcomingExams = alertSettings.includeExams && this.buildExamsHtml(toEmail, false) !== '';

      if (todoTasks.length === 0 && !hasUpcomingExams) {
        throw new Error('You have no pending assignments or upcoming exams to digest!');
      }

      let tasksHtml = '';
      if (todoTasks.length > 0) {
        const courseGroups = {};
        todoTasks.forEach((task) => {
          if (!courseGroups[task.course]) courseGroups[task.course] = [];
          courseGroups[task.course].push(task);
        });

        Object.keys(courseGroups).forEach((courseName) => {
          const list = courseGroups[courseName];
          const borderHex = getHexColor(list[0].courseColor);

          tasksHtml += `
            <div style="margin-top: 16px; border: 1px solid #2A3140; border-left: 4px solid ${borderHex}; background-color: #11141C; border-radius: 10px; padding: 16px;">
              <h4 style="color: #EEF0F5; margin: 0 0 12px 0; font-size: 14px; font-weight: 600;">${escapeHtml(courseName)}</h4>
              <div style="font-size: 13px; color: #E2E5EE; line-height: 1.6; margin-top: 8px;">
          `;

          list.forEach((t) => {
            const parsedDue = parseLocalDateInput(t.dueDate);
            const dueLabel = parsedDue
              ? parsedDue.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })
              : 'No Due Date';
            tasksHtml += `
              <div style="padding: 10px 0; border-bottom: 1px solid #2A3140;">
                <div style="font-weight: 500; color: #EEF0F5; display: inline-block; max-width: 70%; vertical-align: middle;">${escapeHtml(t.title)}</div>
                <div style="display: inline-block; font-size: 11px; background-color: #1B2942; color: #60A5FA; padding: 2px 8px; border-radius: 6px; font-weight: 500; float: right; vertical-align: middle; margin-top: 2px;">${escapeHtml(dueLabel)}</div>
                <div style="clear: both;"></div>
              </div>
            `;
          });

          tasksHtml += `</div></div>`;
        });
      } else {
        tasksHtml = `<p style="font-size: 12px; color: #A1AAB9; margin-top: 15px;">No pending assignments.</p>`;
      }

      const examsHtml = alertSettings.includeExams ? this.buildExamsHtml(toEmail, false) : '';
      const body = `
        <h2 class="title">Pending Assignments Digest</h2>
        <p class="desc">Here is a summary of all your currently unfinished coursework in Classroom Hub.</p>
        ${tasksHtml}
        ${examsHtml}
      `;

      const html = this.wrapHtmlEmail('Pending Assignments Digest', body);
      await GoogleRepository.sendEmail(accessToken, toEmail, 'Pending Assignments Digest - Classroom Hub', html);
      this.recordEmailSent(toEmail);

      addNotificationHistoryLog(
        {
          title: `Sent pending assignments digest (Total ${todoTasks.length} items)`,
          type: 'manual_digest',
          channel: 'email',
          targetPath: '/dashboard'
        },
        toEmail
      );
    });
  }

  /**
   * Evaluates time-sensitive schedule notifications (07:00 Morning Briefing, 30m/5m Pre-Class alerts,
   * and optional Daily Digest) when the workspace is active.
   */
  static async evaluateScheduleTick(toEmail, context = {}) {
    if (!DISCORD_NOTIFICATIONS_ENABLED) {
      return { sentCount: 0, candidateCount: 0, deferredCount: 0, failedCount: 0, skippedReason: 'discord_disabled' };
    }
    if (!toEmail) {
      return { sentCount: 0, candidateCount: 0, deferredCount: 0, failedCount: 0, skippedReason: 'missing_email' };
    }
    return this.withNotificationLock(toEmail, async () => {
      const alertSettings = getAlertSettings(toEmail);
      const webhookValid = DiscordService.validateWebhookUrl(alertSettings.discordWebhookUrl).valid;
      if (!webhookValid) {
        return { sentCount: 0, candidateCount: 0, deferredCount: 0, failedCount: 0, skippedReason: 'invalid_webhook' };
      }
      if (!alertSettings.discordEnabled) {
        return { sentCount: 0, candidateCount: 0, deferredCount: 0, failedCount: 0, skippedReason: 'discord_disabled' };
      }
      if (alertSettings.deliveryAuthority === 'apps_script') {
        return { sentCount: 0, candidateCount: 0, deferredCount: 0, failedCount: 0, skippedReason: 'apps_script_authority' };
      }

      const summary = {
        sentCount: 0,
        candidateCount: 0,
        deferredCount: 0,
        alreadyHandledCount: 0,
        failedCount: 0,
        skippedReason: null
      };

      const trackDispatch = async (cand) => {
        summary.candidateCount++;
        const res = await this.dispatchDiscordCandidate(
          toEmail,
          alertSettings.discordWebhookUrl,
          cand,
          alertSettings,
          now
        );
        if (res?.sent) summary.sentCount++;
        else if (res?.deferred) summary.deferredCount++;
        else if (res?.failed) summary.failedCount++;
        else summary.alreadyHandledCount++;
        return res;
      };

      const now = context.now ? new Date(context.now) : new Date();
      const hiddenCourseIds = getHiddenCourses(toEmail);
      const cachedExamsRes = examRepository.getStoredExamsForNotifications(toEmail);
      const examData = cachedExamsRes.success && cachedExamsRes.data ? cachedExamsRes.data : {};

      const assignments = context.assignments ?? getAssignments(toEmail);
      const resources = context.resources ?? getResources(toEmail);
      const schedule = context.schedule ?? getSchedule(toEmail);
      const exams = context.exams ?? examData.exams ?? [];
      const manualExams = context.manualExams ?? examData.manualExams ?? [];

      const { briefingCandidate, classCandidates } = evaluateScheduleAndBriefingCandidates({
        schedule,
        assignments,
        resources,
        exams,
        manualExams,
        hiddenCourseIds,
        alertSettings,
        now
      });

      if (briefingCandidate) {
        await trackDispatch(briefingCandidate);
      }

      for (const clsCand of classCandidates) {
        await trackDispatch(clsCand);
      }

      // Optional Daily Digest (e.g. 20:00 summary)
      const timeZone = normalizeTimezone(alertSettings.timezone);
      const nowParts = getZonedDateParts(now, timeZone);
      if (
        alertSettings.dailyDigestEnabled &&
        nowParts &&
        hasTimePassedToday(now, alertSettings.dailyDigestTime || '20:00', timeZone)
      ) {
        const dailyData = buildWeeklyDigestData({
          assignments,
          resources,
          schedule,
          exams,
          manualExams,
          hiddenCourseIds,
          alertSettings,
          now
        });
        if (dailyData.hasContent) {
          const dailyPayload = {
            ...dailyData.payload,
            embeds: dailyData.payload.embeds.map((e) => ({
              ...e,
              title: `Daily Academic Summary — ${nowParts.dateStr}`,
              footer: { text: `Classroom Hub • Daily Digest • ${timeZone}` }
            }))
          };
          await trackDispatch({
            eventKey: buildEventIdentity('digest', 'daily', 'summary', nowParts.dateStr),
            eventType: 'digest',
            sourceId: 'daily',
            stage: 'summary',
            priority: PRIORITY.P3_DIGEST,
            payload: dailyPayload,
            historyTitle: `Sent Daily Academic Digest (${dailyData.pendingTasks.length} pending tasks)`,
            targetPath: '/dashboard'
          });
        }
      }

      // Optional background rollover evaluation (midnight assignment deadlines, exam countdowns, and weekly digest)
      if (context.includeDeadlinesAndWeekly) {
        const deletedTaskIds = (getDeletedIds(toEmail) || [])
          .filter((d) => d.entityType === 'assignments')
          .map((d) => d.id);

        const assignCandidates = evaluateAssignmentCandidates({
          assignments,
          hiddenCourseIds,
          deletedTaskIds,
          alertSettings,
          prevSnapshot: null,
          authoritativeSync: false,
          now
        });
        for (const cand of assignCandidates) {
          await trackDispatch(cand);
        }

        const { candidates: examCandidates } = evaluateExamCandidates({
          exams,
          manualExams,
          alertSettings,
          prevSnapshot: null,
          explicitExamSync: false,
          now
        });
        for (const examCand of examCandidates) {
          await trackDispatch(examCand);
        }

        if (alertSettings.sundayDigest) {
          const targetTimeStr = alertSettings.weeklyDigestTime || getSundayDigestTime(toEmail);
          const windowState = isWeeklyDigestWindowDue({
            now,
            targetDayKey: alertSettings.weeklyDigestDay || 'sun',
            targetTimeStr,
            timeZone: alertSettings.timezone,
            prevLastSync: null
          });
          if (windowState.due && windowState.anchorDateStr) {
            const anchorStamp = windowState.anchorDateStr;
            const weeklyData = buildWeeklyDigestData({
              assignments,
              resources,
              schedule,
              exams,
              manualExams,
              hiddenCourseIds,
              alertSettings,
              now
            });
            if (weeklyData.hasContent) {
              await trackDispatch({
                eventKey: buildEventIdentity('digest', 'weekly', 'summary', anchorStamp),
                eventType: 'digest',
                sourceId: 'sunday_digest_overall',
                stage: 'weekly',
                legacyDiscordType: `discord_sunday_digest_${anchorStamp}`,
                priority: PRIORITY.P3_DIGEST,
                payload: weeklyData.payload,
                historyTitle: `Sent Weekly Academic Report to Discord (${weeklyData.pendingTasks.length} pending, ${weeklyData.upcomingExams.length} exams)`,
                targetPath: '/dashboard'
              });
            }
          }
        }
      }

      return summary;
    });
  }

  /**
   * Main evaluator to scan deadlines, exam countdowns, lifecycle changes, and weekly digests.
   */
  static async evaluateNotifications(accessToken, toEmail, assignments, courses, resources, options = {}) {
    return this.withNotificationLock(toEmail, () =>
      this.evaluateNotificationsLocked(accessToken, toEmail, assignments, courses, resources, options)
    );
  }

  static async evaluateNotificationsLocked(
    accessToken,
    toEmail,
    assignments = [],
    courses = [],
    resources = [],
    options = {}
  ) {
    void courses;
    const isEmailEnabled = getEnableEmailAlerts(toEmail);
    const alertSettings = getAlertSettings(toEmail);
    const isDiscordValid = DiscordService.validateWebhookUrl(alertSettings.discordWebhookUrl).valid;
    const isDiscordAutomatedHere = Boolean(
      DISCORD_NOTIFICATIONS_ENABLED &&
      alertSettings.discordEnabled &&
        isDiscordValid &&
        alertSettings.deliveryAuthority !== 'apps_script'
    );

    const now = options.now ? new Date(options.now) : new Date();
    const hiddenCourseIds = getHiddenCourses(toEmail);
    const cachedExamsRes = examRepository.getStoredExamsForNotifications(toEmail);
    const examData = cachedExamsRes.success && cachedExamsRes.data ? cachedExamsRes.data : {};
    const rawSciExams = options.exams ?? examData.exams ?? [];
    const rawManualExams = options.manualExams ?? examData.manualExams ?? [];
    const prevSnapshot = NotificationLedger.getSnapshot(toEmail);

    // Keep academic snapshot warm even if automated Discord authority is delegated to Apps Script
    const mergedForSnapshot = getMergedExams(rawSciExams, rawManualExams);
    const nextSnapshot = buildAcademicSnapshot({
      assignments,
      mergedExams: mergedForSnapshot,
      hiddenCourseIds,
      timeZone: alertSettings.timezone,
      prevSnapshot,
      failedCourseIds: options.failedCourseIds || [],
      preserveSciBaseSnapshot: rawSciExams.length === 0 && !options.explicitExamSync
    });

    if (!isEmailEnabled && !isDiscordAutomatedHere) {
      NotificationLedger.saveSnapshot(toEmail, nextSnapshot);
      return;
    }

    const sentRecords = getSentNotifications(toEmail);
    const wasSentEmail = (assignmentId, type) =>
      sentRecords.some((r) => r.assignmentId === assignmentId && r.type === type);
    const markSentEmail = (assignmentId, type) => {
      const record = { assignmentId, type, sentAt: new Date().toISOString() };
      sentRecords.push(record);
      this.persistSentRecord(toEmail, record);
    };

    const activeTodoAssignments = (Array.isArray(assignments) ? assignments : []).filter((a) => {
      if (!a || a.status === 'done' || a.status === 'read') return false;
      if (a.courseId && hiddenCourseIds.includes(a.courseId)) return false;
      return true;
    });

    // ── CHANNEL 1: Gmail Notifications (isolated so Gmail errors never abort Discord delivery) ──
    let gmailError = null;
    if (isEmailEnabled) {
      try {
        for (const task of activeTodoAssignments) {
          if (!task.dueDate) continue;
          const diffDays = getCalendarDaysDiff(task.dueDate, now);
          if (diffDays === null) continue;

          let triggerType = null;
          let subject = '';
          let warningLabel = '';

          if (diffDays === 3 && alertSettings.due3Days) {
            triggerType = 'due_3_days';
            subject = `[Classroom Hub] Reminder: 3 Days Before Due: ${task.title}`;
            warningLabel = 'Due in 3 days';
          } else if (diffDays === 1 && alertSettings.due1Day) {
            triggerType = 'due_1_day';
            subject = `[Classroom Hub] Urgent: Due Tomorrow: ${task.title}`;
            warningLabel = 'Due tomorrow';
          } else if (diffDays === 0 && alertSettings.dueToday) {
            triggerType = 'due_today';
            subject = `[Classroom Hub] Due Today: ${task.title}`;
            warningLabel = 'Due today';
          } else if (diffDays === -1 && alertSettings.overdue1Day) {
            triggerType = 'overdue_1_day';
            subject = `[Classroom Hub] Overdue: ${task.title}`;
            warningLabel = 'Overdue by 1 day';
          }

          if (!triggerType || wasSentEmail(task.id, triggerType)) continue;

          if (!this.hasDailyQuota(toEmail)) {
            logger.info(`[Notify] Daily email quota reached; deferring '${triggerType}' for ${task.id}.`);
          } else {
            const safeLink = sanitizeExternalUrl(task.googleLink);
            const body = `
              <h2 class="title" style="color: ${triggerType.includes('overdue') ? '#F87171' : '#FBBF24'};">
                ${escapeHtml(warningLabel)}
              </h2>
              <div style="border-left: 4px solid ${getHexColor(task.courseColor)}; background-color: #11141C; border: 1px solid #2A3140; border-left-width: 4px; border-radius: 8px; padding: 15px; margin-top: 15px;">
                <span style="font-size: 11px; color: #A1AAB9; font-weight: 500;">${escapeHtml(task.courseCode)} • ${escapeHtml(task.course)}</span>
                <h3 style="color: #EEF0F5; margin: 4px 0 10px 0; font-size: 15px;">${escapeHtml(task.title)}</h3>
                <p style="font-size: 12px; color: #E2E5EE; line-height: 1.6; margin: 0;">${escapeHtml(task.description || 'No description provided.')}</p>
              </div>
              ${safeLink ? `<a href="${escapeHtml(safeLink)}" target="_blank" rel="noopener noreferrer" class="button">View on Google Classroom</a>` : ''}
            `;
            const html = this.wrapHtmlEmail(subject, body);
            await GoogleRepository.sendEmail(accessToken, toEmail, subject, html);
            this.recordEmailSent(toEmail);
            markSentEmail(task.id, triggerType);

            addNotificationHistoryLog(
              {
                title: `Sent reminder for '${task.title}' (${warningLabel})`,
                type: triggerType,
                channel: 'email',
                assignmentId: task.id,
                targetPath: `/assignments/${task.id}`,
                read: false
              },
              toEmail
            );
          }
        }
      } catch (emailErr) {
        gmailError = emailErr;
        logger.warn('[Notify] Gmail reminder channel failed; continuing with remaining channels:', emailErr?.message || emailErr);
      }
    }

    // ── CHANNEL 2: Discord Personal Academic Assistant ──
    let hadRetryableDiffFailure = false;
    let firstDiscordError = null;

    if (isDiscordAutomatedHere) {
      const deletedTaskIds = (getDeletedIds(toEmail) || [])
        .filter((d) => d.entityType === 'assignments')
        .map((d) => d.id);

      // 2a. Assignment Reminders (7d / 3d / 1d / Today / Overdue catch-up) & Lifecycle Diffs
      const assignCandidates = evaluateAssignmentCandidates({
        assignments,
        hiddenCourseIds,
        deletedTaskIds,
        alertSettings,
        prevSnapshot,
        failedCourseIds: options.failedCourseIds || [],
        authoritativeSync: Boolean(options.authoritativeSync),
        now
      });

      for (const cand of assignCandidates) {
        const res = await this.dispatchDiscordCandidate(
          toEmail,
          alertSettings.discordWebhookUrl,
          cand,
          alertSettings,
          now
        );
        if (res.failed && !firstDiscordError && res.error) {
          firstDiscordError = res.error;
        }
        if (
          res.failed &&
          res.retryable &&
          (cand.stage === 'deadline_changed' || cand.stage === 'deleted' || cand.stage === 'status_changed')
        ) {
          hadRetryableDiffFailure = true;
        }
      }

      // 2b. Examination Countdown (7d / 3d / 1d / Exam Day) & Reschedule/Cancellation Alerts
      const { candidates: examCandidates } = evaluateExamCandidates({
        exams: rawSciExams,
        manualExams: rawManualExams,
        alertSettings,
        prevSnapshot,
        explicitExamSync: Boolean(options.explicitExamSync),
        now
      });

      for (const examCand of examCandidates) {
        const res = await this.dispatchDiscordCandidate(
          toEmail,
          alertSettings.discordWebhookUrl,
          examCand,
          alertSettings,
          now
        );
        if (res.failed && !firstDiscordError && res.error) {
          firstDiscordError = res.error;
        }
        if (res.failed && res.retryable && (examCand.stage === 'exam_changed' || examCand.stage === 'exam_cancelled')) {
          hadRetryableDiffFailure = true;
        }
      }

      // 2c. Morning Briefing & Class Reminders (when triggered from full workspace sync/tick)
      if (options.allowMorningBriefing || options.allowScheduleAlerts) {
        const schedule = options.schedule ?? getSchedule(toEmail);
        const { briefingCandidate, classCandidates } = evaluateScheduleAndBriefingCandidates({
          schedule,
          assignments,
          resources,
          exams: rawSciExams,
          manualExams: rawManualExams,
          hiddenCourseIds,
          alertSettings,
          now
        });

        if (options.allowMorningBriefing && briefingCandidate) {
          const res = await this.dispatchDiscordCandidate(
            toEmail,
            alertSettings.discordWebhookUrl,
            briefingCandidate,
            alertSettings,
            now
          );
          if (res.failed && !firstDiscordError && res.error) {
            firstDiscordError = res.error;
          }
        }
        if (options.allowScheduleAlerts) {
          for (const clsCand of classCandidates) {
            const res = await this.dispatchDiscordCandidate(
              toEmail,
              alertSettings.discordWebhookUrl,
              clsCand,
              alertSettings,
              now
            );
            if (res.failed && !firstDiscordError && res.error) {
              firstDiscordError = res.error;
            }
          }
        }
      }
    }

    // ── 3. Weekly Sunday Digest (Email + Enhanced Discord Academic Report) ──
    if (alertSettings.sundayDigest) {
      const targetTimeStr = alertSettings.weeklyDigestTime || getSundayDigestTime(toEmail);
      const prevSyncIso = options?.prevLastSync !== undefined ? options.prevLastSync : getLastSync(toEmail);

      const windowState = isWeeklyDigestWindowDue({
        now,
        targetDayKey: alertSettings.weeklyDigestDay || 'sun',
        targetTimeStr,
        timeZone: alertSettings.timezone,
        prevLastSync: prevSyncIso
      });

      if (windowState.due && windowState.anchorDateStr) {
        const anchorStamp = windowState.anchorDateStr;
        const emailDigestRecordType = `sunday_digest_${anchorStamp}`;
        const discordDigestRecordType = `discord_sunday_digest_${anchorStamp}`;

        const noDueDateTasks = activeTodoAssignments.filter((a) => !a.dueDate);
        const hasUpcomingExams = alertSettings.includeExams && this.buildExamsHtml(toEmail, true) !== '';

        // 3a. Gmail Sunday Digest (isolated so Gmail errors never abort Discord Weekly Report)
        if (
          isEmailEnabled &&
          (noDueDateTasks.length > 0 || hasUpcomingExams) &&
          !wasSentEmail('sunday_digest_overall', emailDigestRecordType) &&
          this.hasDailyQuota(toEmail)
        ) {
          try {
            let itemsHtml = '';
            if (noDueDateTasks.length > 0) {
              const courseGroups = {};
              noDueDateTasks.forEach((task) => {
                if (!courseGroups[task.course]) courseGroups[task.course] = [];
                courseGroups[task.course].push(task);
              });

              Object.keys(courseGroups).forEach((courseName) => {
                const list = courseGroups[courseName];
                const borderHex = getHexColor(list[0].courseColor);
                itemsHtml += `
                  <div style="margin-top: 16px; border: 1px solid #2A3140; border-left: 4px solid ${borderHex}; background-color: #11141C; border-radius: 10px; padding: 16px;">
                    <h4 style="color: #EEF0F5; margin: 0 0 12px 0; font-size: 14px; font-weight: 600;">${escapeHtml(courseName)}</h4>
                    <div style="font-size: 13px; color: #E2E5EE; line-height: 1.6; margin-top: 8px;">
                `;
                list.forEach((t) => {
                  itemsHtml += `
                    <div style="padding: 8px 0; border-bottom: 1px solid #2A3140; color: #EEF0F5; font-weight: 500;">
                      • ${escapeHtml(t.title)}
                    </div>
                  `;
                });
                itemsHtml += `</div></div>`;
              });
            } else {
              itemsHtml = `<p style="font-size: 12px; color: #A1AAB9; margin-top: 15px;">No pending assignments with no due date.</p>`;
            }

            const examsHtml = alertSettings.includeExams ? this.buildExamsHtml(toEmail, true) : '';
            const body = `
              <h2 class="title" style="color: #60A5FA;">Sunday Digest: Weekly Summary</h2>
              <p class="desc">Here is your weekly summary of pending tasks and upcoming exams.</p>
              ${itemsHtml}
              ${examsHtml}
            `;
            const digestSubject = `[Classroom Hub] Sunday Digest: Weekly summary`;
            const html = this.wrapHtmlEmail(digestSubject, body);
            await GoogleRepository.sendEmail(accessToken, toEmail, digestSubject, html);
            this.recordEmailSent(toEmail);
            markSentEmail('sunday_digest_overall', emailDigestRecordType);

            addNotificationHistoryLog(
              {
                title: `Sent Sunday Digest email (Total ${noDueDateTasks.length} tasks)`,
                type: 'sunday_digest',
                channel: 'email',
                targetPath: '/dashboard',
                read: false
              },
              toEmail
            );
          } catch (emailDigestErr) {
            if (!gmailError) gmailError = emailDigestErr;
            logger.warn('[Notify] Gmail Sunday digest failed; continuing with Discord Weekly Report:', emailDigestErr?.message || emailDigestErr);
          }
        }

        // 3b. Enhanced Discord Weekly Academic Report
        if (isDiscordAutomatedHere) {
          const schedule = options.schedule ?? getSchedule(toEmail);
          const weeklyData = buildWeeklyDigestData({
            assignments,
            resources,
            schedule,
            exams: rawSciExams,
            manualExams: rawManualExams,
            hiddenCourseIds,
            alertSettings,
            now
          });

          if (weeklyData.hasContent) {
            const res = await this.dispatchDiscordCandidate(
              toEmail,
              alertSettings.discordWebhookUrl,
              {
                eventKey: buildEventIdentity('digest', 'weekly', 'summary', anchorStamp),
                eventType: 'digest',
                sourceId: 'sunday_digest_overall',
                stage: 'weekly',
                legacyDiscordType: discordDigestRecordType,
                priority: PRIORITY.P3_DIGEST,
                payload: weeklyData.payload,
                historyTitle: `Sent Weekly Academic Report to Discord (${weeklyData.pendingTasks.length} pending, ${weeklyData.upcomingExams.length} exams)`,
                targetPath: '/dashboard'
              },
              alertSettings,
              now
            );
            if (res.failed && !firstDiscordError && res.error) {
              firstDiscordError = res.error;
            }
          }
        }
      }
    }

    if (!hadRetryableDiffFailure) {
      NotificationLedger.saveSnapshot(toEmail, nextSnapshot);
    }

    if (!isDiscordAutomatedHere && gmailError) {
      throw gmailError;
    }
    if (!isEmailEnabled && firstDiscordError) {
      throw firstDiscordError;
    }
  }

  /**
   * Evaluates and groups genuinely new Classroom coursework, announcements, and materials.
   */
  static async evaluateNewPostDigest(
    accessToken,
    toEmail,
    freshAssignments,
    freshResources,
    cachedAssignmentIds,
    cachedResourceIds,
    options = {}
  ) {
    return this.withNotificationLock(toEmail, () =>
      this.evaluateNewPostDigestLocked(
        accessToken,
        toEmail,
        freshAssignments,
        freshResources,
        cachedAssignmentIds,
        cachedResourceIds,
        options
      )
    );
  }

  static async evaluateNewPostDigestLocked(
    accessToken,
    toEmail,
    freshAssignments = [],
    freshResources = [],
    cachedAssignmentIds = [],
    cachedResourceIds = [],
    options = {}
  ) {
    const isEmailEnabled = getEnableEmailAlerts(toEmail);
    const alertSettings = getAlertSettings(toEmail);
    const isDiscordAutomatedHere = Boolean(
      DISCORD_NOTIFICATIONS_ENABLED &&
      alertSettings.discordEnabled &&
        alertSettings.deliveryAuthority !== 'apps_script' &&
        DiscordService.validateWebhookUrl(alertSettings.discordWebhookUrl).valid
    );

    if ((!isEmailEnabled && !isDiscordAutomatedHere) || !alertSettings.newPosts) return;

    const now = options.now ? new Date(options.now) : new Date();
    const nowMs = now.getTime();
    const sentRecords = getSentNotifications(toEmail);
    const hiddenCourseIds = getHiddenCourses(toEmail);
    const cutoffRecentMs = nowMs - NEW_POST_MAX_AGE_MS;

    // 1. Gmail New-Post Digest (isolated so Gmail errors never abort Discord new-post alerts)
    let gmailError = null;
    if (isEmailEnabled) {
      try {
        const alreadyAnnouncedEmail = (id) =>
          sentRecords.some((r) => r.assignmentId === id && r.type === NEW_POST_RECORD_TYPE);

        const isRecentEnough = (item) => {
          if (!item?.creationTime) return true;
          const t = new Date(item.creationTime).getTime();
          return Number.isNaN(t) || t >= cutoffRecentMs;
        };

        const filterEmailCandidates = (items, cachedIds, typeFilter = null) =>
          (Array.isArray(items) ? items : []).filter((item) => {
            if (!item?.id || cachedIds.includes(item.id)) return false;
            if (item.courseId && hiddenCourseIds.includes(item.courseId)) return false;
            if (typeFilter && !typeFilter(item)) return false;
            if (alreadyAnnouncedEmail(item.id)) return false;
            if (!isRecentEnough(item)) return false;
            return true;
          });

        const newAssignments = alertSettings.newAssignments === false
          ? []
          : filterEmailCandidates(freshAssignments, cachedAssignmentIds);
        const newResources = filterEmailCandidates(
          freshResources,
          cachedResourceIds,
          (r) =>
            (r.type !== 'announcement' || alertSettings.newAnnouncements !== false) &&
            (r.type !== 'material' || alertSettings.newMaterials !== false)
        );
        const totalNew = newAssignments.length + newResources.length;

        if (totalNew > 0) {
          if (!this.hasDailyQuota(toEmail)) {
            logger.info('[Notify] Daily email quota reached; skipping new-post digest.');
          } else {
            const courseGroups = {};
            newAssignments.forEach((t) => {
              if (!courseGroups[t.course]) {
                courseGroups[t.course] = { color: t.courseColor, assigns: [], resources: [] };
              }
              courseGroups[t.course].assigns.push(t);
            });
            newResources.forEach((r) => {
              if (!courseGroups[r.course]) {
                courseGroups[r.course] = { color: r.courseColor, assigns: [], resources: [] };
              }
              courseGroups[r.course].resources.push(r);
            });

            let groupHtml = '';
            Object.keys(courseGroups).forEach((courseName) => {
              const group = courseGroups[courseName];
              const borderHex = getHexColor(group.color);

              groupHtml += `
                <div style="margin-top: 15px; border: 1px solid #2A3140; border-left: 4px solid ${borderHex}; background-color: #11141C; border-radius: 8px; padding: 12px 15px;">
                  <h4 style="color: #EEF0F5; margin: 0 0 8px 0; font-size: 13px;">${escapeHtml(courseName)}</h4>
              `;

              if (group.assigns.length > 0) {
                groupHtml += `<p style="font-size: 11px; font-weight: 600; color: #A78BFA; margin: 8px 0 4px 0;">New Assignments (${group.assigns.length})</p>`;
                group.assigns.forEach((t) => {
                  groupHtml += `<div style="font-size: 12px; color: #EEF0F5; padding: 4px 0; border-bottom: 1px solid #2A3140;">• <strong>${escapeHtml(t.title)}</strong></div>`;
                });
              }

              if (group.resources.length > 0) {
                const anns = group.resources.filter((r) => r.type === 'announcement');
                const mats = group.resources.filter((r) => r.type === 'material');

                if (anns.length > 0) {
                  groupHtml += `<p style="font-size: 11px; font-weight: 600; color: #FBBF24; margin: 10px 0 4px 0;">New Announcements (${anns.length})</p>`;
                  anns.forEach((r) => {
                    groupHtml += `<div style="font-size: 12px; color: #EEF0F5; padding: 4px 0; border-bottom: 1px solid #2A3140;">• <strong>${escapeHtml(r.title)}</strong></div>`;
                  });
                }

                if (mats.length > 0) {
                  groupHtml += `<p style="font-size: 11px; font-weight: 600; color: #60A5FA; margin: 10px 0 4px 0;">New Course Materials (${mats.length})</p>`;
                  mats.forEach((r) => {
                    groupHtml += `<div style="font-size: 12px; color: #EEF0F5; padding: 4px 0; border-bottom: 1px solid #2A3140;">• <strong>${escapeHtml(r.title)}</strong></div>`;
                  });
                }
              }
              groupHtml += `</div>`;
            });

            const subject = `[Classroom Hub] Detected ${totalNew} new items in classroom`;
            const body = `
              <h2 class="title" style="color: #60A5FA;">New Classroom Activity Detected</h2>
              <p class="desc">Detected ${totalNew} new assignment(s), announcement(s), or material(s) uploaded by your instructors.</p>
              ${groupHtml}
            `;

            const html = this.wrapHtmlEmail(subject, body);
            await GoogleRepository.sendEmail(accessToken, toEmail, subject, html);
            this.recordEmailSent(toEmail);
            const sentAt = new Date().toISOString();
            this.persistSentRecords(
              toEmail,
              [...newAssignments, ...newResources].map((item) => ({
                assignmentId: item.id,
                type: NEW_POST_RECORD_TYPE,
                sentAt
              }))
            );

            addNotificationHistoryLog(
              {
                title: `Detected and sent new posts email (Total ${totalNew} items)`,
                type: 'new_posts_digest',
                channel: 'email',
                targetPath:
                  newAssignments.length === 1 && newResources.length === 0
                    ? `/assignments/${newAssignments[0].id}`
                    : '/dashboard',
                read: false
              },
              toEmail
            );
          }
        }
      } catch (emailErr) {
        gmailError = emailErr;
        logger.warn('[Notify] Gmail new-post digest failed; continuing with Discord:', emailErr?.message || emailErr);
      }
    }

    // 2. Discord Grouped Classroom Activity Digest
    let discordError = null;
    if (isDiscordAutomatedHere) {
      const gate = checkDeliveryGate(PRIORITY.P2_NORMAL, alertSettings, now);
      if (gate.allowed) {
        const isItemAlreadyNotified = (evtType, idStr) => {
          const key = buildEventIdentity(evtType, idStr, 'new');
          const check = NotificationLedger.evaluateEligibility(toEmail, key, {
            nowMs,
            legacyCheck: { assignmentId: idStr, type: DISCORD_NEW_POST_RECORD_TYPE },
            maxRetries: alertSettings.maxRetries ?? 3
          });
          return !check.eligible;
        };

        const { newAssignments: discordNewAssigns, newResources: discordNewResources } =
          filterNewClassroomItems({
            freshAssignments,
            freshResources,
            cachedAssignmentIds,
            cachedResourceIds,
            hiddenCourseIds,
            alertSettings,
            isAlreadyNotified: isItemAlreadyNotified,
            now
          });

        const totalDiscordNew = discordNewAssigns.length + discordNewResources.length;

        if (totalDiscordNew > 0) {
          const itemKeys = [
            ...discordNewAssigns.map((a) => ({
              key: buildEventIdentity('assignment', a.id, 'new'),
              type: 'assignment',
              id: String(a.id)
            })),
            ...discordNewResources.map((r) => ({
              key: buildEventIdentity(r.type === 'material' ? 'material' : 'announcement', r.id, 'new'),
              type: r.type === 'material' ? 'material' : 'announcement',
              id: String(r.id)
            }))
          ];

          for (const item of itemKeys) {
            NotificationLedger.claim(
              toEmail,
              {
                eventKey: item.key,
                eventType: item.type,
                sourceId: item.id,
                stage: 'new',
                priority: PRIORITY.P2_NORMAL,
                channel: 'discord'
              },
              nowMs
            );
          }

          try {
            const discordPayload = DiscordService.buildNewPostsPayload(
              discordNewAssigns,
              discordNewResources
            );
            await DiscordService.sendWebhook(alertSettings.discordWebhookUrl, discordPayload, {
              email: toEmail,
              eventType: 'classroom_activity_digest',
              maxRetries: Math.min(Number(alertSettings.maxRetries ?? 2), 3)
            });

            const legacyRecords = [...discordNewAssigns, ...discordNewResources].map((item) => ({
              assignmentId: item.id,
              type: DISCORD_NEW_POST_RECORD_TYPE
            }));

            itemKeys.forEach((item, idx) => {
              NotificationLedger.markDelivered(toEmail, item.key, {
                legacyRecords: idx === 0 ? legacyRecords : null,
                nowMs
              });
            });

            // Always log Discord activity digest independently of Gmail state
            addNotificationHistoryLog(
              {
                title: `Detected and sent new posts to Discord (Total ${totalDiscordNew} items)`,
                type: 'discord_new_posts_digest',
                channel: 'discord',
                priority: PRIORITY.P2_NORMAL,
                status: 'delivered',
                targetPath:
                  discordNewAssigns.length === 1 && discordNewResources.length === 0
                    ? `/assignments/${discordNewAssigns[0].id}`
                    : '/dashboard',
                read: false
              },
              toEmail
            );
          } catch (discordErr) {
            const retryable = Boolean(discordErr?.retryable);
            const ambiguousTimeout = Boolean(discordErr?.ambiguousTimeout);
            for (const item of itemKeys) {
              NotificationLedger.markFailed(toEmail, item.key, {
                errorMessage: DiscordService.scrubSecrets(discordErr?.message || 'Activity digest failed'),
                retryable,
                ambiguousTimeout,
                maxRetries: alertSettings.maxRetries ?? 3,
                nowMs
              });
            }
            logger.warn('[Notify] Discord new-post digest failed:', DiscordService.scrubSecrets(discordErr?.message));
            discordError = discordErr;
          }
        }
      }
    }

    if (!isDiscordAutomatedHere && gmailError) {
      throw gmailError;
    }
    if (!isEmailEnabled && discordError) {
      throw discordError;
    }
  }
}
