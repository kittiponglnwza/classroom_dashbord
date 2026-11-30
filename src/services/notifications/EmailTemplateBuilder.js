import { examRepository } from '../../repositories/examRepository';
import { parseExamDate } from '../../utils/examDate';
import { getMergedExams } from '../../utils/examMerger';
import { escapeHtml } from '../../utils/sanitize';
import { getCalendarDaysDiff } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';

/**
 * Wraps email body HTML in Classroom Hub's dark-mode responsive email shell.
 */
export function wrapHtmlEmail(title, contentHtml) {
  return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${escapeHtml(title)}</title>
        <style>
          body {
            margin: 0;
            padding: 0;
            background-color: #11141C;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #E2E5EE;
            -webkit-font-smoothing: antialiased;
          }
          .container {
            max-width: 600px;
            margin: 0 auto;
            padding: 36px 20px;
          }
          .header {
            text-align: center;
            padding-bottom: 20px;
          }
          .logo-badge {
            display: inline-block;
            padding: 6px 14px;
            background-color: #171B24;
            border: 1px solid #2A3140;
            border-radius: 8px;
            margin-bottom: 10px;
          }
          .logo-text {
            font-size: 12px;
            font-weight: 600;
            color: #60A5FA;
            margin: 0;
          }
          .tagline {
            font-size: 11px;
            color: #7C8598;
            margin-top: 4px;
          }
          .card {
            background-color: #171B24;
            border: 1px solid #2A3140;
            border-radius: 12px;
            padding: 28px;
            margin-top: 12px;
          }
          .title {
            font-size: 19px;
            font-weight: 600;
            color: #EEF0F5;
            margin-top: 0;
            margin-bottom: 10px;
            letter-spacing: -0.02em;
          }
          .desc {
            font-size: 13px;
            color: #A1AAB9;
            line-height: 1.6;
            margin-bottom: 20px;
          }
          .footer {
            text-align: center;
            padding-top: 28px;
            font-size: 11px;
            color: #7C8598;
            line-height: 1.6;
          }
          .button {
            display: inline-block;
            background-color: #2563EB;
            color: #FFFFFF !important;
            font-weight: 500;
            font-size: 13px;
            padding: 10px 20px;
            border-radius: 8px;
            text-decoration: none;
            margin-top: 18px;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <div class="logo-badge">
              <div class="logo-text">Classroom Hub</div>
            </div>
            <div class="tagline">Learning • Schedule • Exams</div>
          </div>
          <div class="card">
            ${contentHtml}
          </div>
          <div class="footer">
            This email was sent automatically from your browser via Classroom Hub Integration.<br>
            To change your email settings, open the Notifications panel in Classroom Hub.
          </div>
        </div>
      </body>
      </html>
    `;
}

/**
 * Generates Upcoming Exams HTML table for Gmail digests using canonical `getMergedExams()`.
 */
export function buildExamsHtml(toEmail, isWeeklyDigest = false, now = new Date()) {
  if (!toEmail) return '';
  const emailKey = toEmail.toLowerCase().trim();

  try {
    const cachedRes = examRepository.getStoredExamsForNotifications(emailKey);
    if (!cachedRes.success || !cachedRes.data) return '';

    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const exams = getMergedExams(
      cachedRes.data.exams || [],
      cachedRes.data.manualExams || [],
      { todayIso }
    );
    if (exams.length === 0) return '';

    const upcomingExams = exams.filter((exam) => {
      const parsedDate = parseExamDate(exam.rawIsoDate || exam.date);
      return parsedDate ? parsedDate >= today : false;
    });

    if (upcomingExams.length === 0) return '';

    upcomingExams.sort((a, b) => {
      const dateA = parseExamDate(a.rawIsoDate || a.date);
      const dateB = parseExamDate(b.rawIsoDate || b.date);
      return dateA - dateB;
    });

    const nextExam = upcomingExams[0];
    const nextExamDate = parseExamDate(nextExam.rawIsoDate || nextExam.date);

    const getRemainingLabel = (examDate) => {
      const diffDays = getCalendarDaysDiff(examDate, today) ?? 0;
      if (diffDays <= 0) return 'Today';
      if (diffDays === 1) return 'Tomorrow';
      return `${diffDays} days left`;
    };

    const nextExamRemaining = getRemainingLabel(nextExamDate);
    const nextName = nextExam.courseName || nextExam.subjectName || '';
    const nextCode = nextExam.courseCode || nextExam.subjectCode || '';

    const highlightHtml = `
        <div style="margin-top: 25px; border: 1px dashed #FBBF24; background-color: #11141C; border-radius: 10px; padding: 15px; margin-bottom: 20px;">
          <span style="font-size: 11px; color: #FBBF24; font-weight: 600;">Next Exam</span>
          <h4 style="color: #EEF0F5; margin: 6px 0 2px 0; font-size: 14px;">${escapeHtml(nextCode)} • ${escapeHtml(nextName)}</h4>
          <div style="font-size: 12px; color: #A1AAB9; margin-top: 4px; line-height: 1.5;">
            <strong>Date:</strong> ${escapeHtml(nextExam.date)} (${nextExamRemaining})<br/>
            <strong>Time:</strong> ${escapeHtml(nextExam.time || '-')}<br/>
            <strong>Room:</strong> ${escapeHtml(nextExam.room || '-')} ${nextExam.seat ? `• <strong>Seat:</strong> ${escapeHtml(nextExam.seat)}` : ''}
          </div>
        </div>
      `;

    const limit = isWeeklyDigest ? 5 : 999;
    const displayExams = upcomingExams.slice(0, limit);
    const hiddenCount = upcomingExams.length - displayExams.length;

    let tableRows = '';
    displayExams.forEach((exam) => {
      const examDate = parseExamDate(exam.rawIsoDate || exam.date);
      const remainingLabel = getRemainingLabel(examDate);
      const isManualLabel = exam.isManual
        ? ' <span style="font-size: 11px; color: #A78BFA; background-color: #1F2532; padding: 1px 5px; border-radius: 4px;">Manual</span>'
        : '';
      const seatText = exam.seat || '-';

      tableRows += `
        <tr style="border-bottom: 1px solid #2A3140;">
          <td style="padding: 12px 8px; font-size: 12px; color: #EEF0F5;">
            <strong>${escapeHtml(exam.courseCode || exam.subjectCode || '')}</strong><br/>
            <span style="font-size: 11px; color: #A1AAB9;">${escapeHtml(exam.courseName || exam.subjectName || '')}</span>${isManualLabel ? '<br/>' + isManualLabel : ''}
          </td>
          <td style="padding: 12px 8px; font-size: 12px; color: #E2E5EE; white-space: nowrap;">
            ${escapeHtml(exam.date || '-')}<br/>
            <span style="font-size: 11px; color: #A1AAB9;">${escapeHtml(exam.time || '')}</span>
          </td>
          <td style="padding: 12px 8px; font-size: 11px; color: #FBBF24; white-space: nowrap; font-weight: 600;">
            ${remainingLabel}
          </td>
          <td style="padding: 12px 8px; font-size: 12px; color: #E2E5EE; text-align: center;">
            ${escapeHtml(exam.room || '-')}
          </td>
          <td style="padding: 12px 8px; font-size: 12px; color: #34D399; font-weight: 600; text-align: center;">
            ${escapeHtml(seatText)}
          </td>
        </tr>
        `;
    });

    const extraFooterHtml = hiddenCount > 0
      ? `<div style="text-align: center; font-size: 12px; color: #A78BFA; padding: 10px; font-weight: 600;">+ And ${hiddenCount} more upcoming exam${hiddenCount > 1 ? 's' : ''}...</div>`
      : '';

    return `
        <div style="margin-top: 25px; border-top: 1px solid #2A3140; padding-top: 20px;">
          <h3 style="color: #EEF0F5; margin: 0 0 15px 0; font-size: 15px; font-weight: 600;">
            Upcoming Exam Schedule (${upcomingExams.length})
          </h3>
          ${highlightHtml}
          <div style="overflow-x: auto;">
            <table style="width: 100%; border-collapse: collapse; text-align: left; background-color: #11141C;">
              <thead>
                <tr style="border-bottom: 2px solid #2A3140; background-color: #1F2532;">
                  <th style="padding: 10px 8px; font-size: 11px; color: #A1AAB9; font-weight: 500;">Subject</th>
                  <th style="padding: 10px 8px; font-size: 11px; color: #A1AAB9; font-weight: 500;">Date & Time</th>
                  <th style="padding: 10px 8px; font-size: 11px; color: #A1AAB9; font-weight: 500;">Remaining</th>
                  <th style="padding: 10px 8px; font-size: 11px; color: #A1AAB9; font-weight: 500; text-align: center;">Room</th>
                  <th style="padding: 10px 8px; font-size: 11px; color: #A1AAB9; font-weight: 500; text-align: center;">Seat</th>
                </tr>
              </thead>
              <tbody>
                ${tableRows}
              </tbody>
            </table>
          </div>
          ${extraFooterHtml}
        </div>
      `;
  } catch (err) {
    logger.error('Error generating exams HTML for email digest', err);
    return '';
  }
}
