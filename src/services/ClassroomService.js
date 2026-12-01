import { GoogleRepository } from '../repositories/GoogleRepository';
import { AuthError, ValidationError } from '../utils/errors';
import { sanitizeExternalUrl } from '../utils/sanitize';
import { logger } from '../utils/logger';

const isHostMatch = (url, allowedHosts) => {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return allowedHosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
};

export const extractDriveFileId = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const isDriveOrDocs =
      host === 'drive.google.com' ||
      host.endsWith('.drive.google.com') ||
      host === 'docs.google.com' ||
      host.endsWith('.docs.google.com');
    if (!isDriveOrDocs) return '';

    const pathMatch = parsed.pathname.match(
      /\/(?:file|document|presentation|spreadsheets|drawings)\/d\/([A-Za-z0-9_-]{10,128})/
    );
    if (pathMatch?.[1]) return pathMatch[1];

    const queryId = parsed.searchParams.get('id');
    if (queryId && /^[A-Za-z0-9_-]{10,128}$/.test(queryId)) {
      return queryId;
    }
    return '';
  } catch {
    return '';
  }
};

export class ClassroomService {
  /**
   * Fetch and format user profile
   * @param {string} accessToken
   * @param {{signal?: AbortSignal}} [options]
   * @returns {Promise<{name: string, studentId: string, email: string, major: string, avatarUrl: string}>}
   */
  static async fetchProfile(accessToken, options = {}) {
    const data = await GoogleRepository.fetchUserProfile(accessToken, options);
    if (!data || !data.email) {
      throw new ValidationError('Google profile response did not contain a valid email address.');
    }
    const normalizedEmail = String(data.email).trim().toLowerCase();
    const implicitStudentId = normalizedEmail.match(/\d{13}/)?.[0] || '';
    return {
      name: data.name || 'Google User',
      studentId: implicitStudentId,
      email: normalizedEmail,
      major: '',
      avatarUrl: sanitizeExternalUrl(data.picture) || ''
    };
  }

  /**
   * Helper to map materials and links to attachments list
   * @param {any[]} [materials=[]]
   * @param {string} [textDescription='']
   * @returns {{name: string, link: string, size: string}[]}
   */
  static mapAttachments(materials = [], textDescription = '') {
    const attachments = [];
    const seenLinks = new Set();

    (Array.isArray(materials) ? materials : []).forEach(mat => {
      if (!mat) return;
      let name = '';
      let rawLink = '';
      let size = '';
      let rawDriveId = '';

      if (mat.driveFile?.driveFile) {
        name = mat.driveFile.driveFile.title || 'Google Drive File';
        rawLink = mat.driveFile.driveFile.alternateLink;
        size = 'Google Drive File';
        rawDriveId = String(mat.driveFile.driveFile.id || '').trim();
      } else if (mat.link) {
        name = mat.link.title || 'Attachment Link';
        rawLink = mat.link.url;
        size = 'External Link';
      } else if (mat.youtubeVideo) {
        name = mat.youtubeVideo.title || 'YouTube Video';
        rawLink = mat.youtubeVideo.alternateLink;
        size = 'Video';
      } else if (mat.form) {
        name = mat.form.title || 'Google Form';
        rawLink = mat.form.formUrl || mat.form.responseUrl;
        size = 'Google Form';
      }

      const safeLink = sanitizeExternalUrl(rawLink);
      const driveFileId = rawDriveId || extractDriveFileId(safeLink);
      if (safeLink && !seenLinks.has(safeLink.toLowerCase())) {
        attachments.push({
          name,
          link: safeLink,
          size,
          ...(driveFileId ? { driveFileId } : {})
        });
        seenLinks.add(safeLink.toLowerCase());
      }
    });

    if (textDescription && typeof textDescription === 'string') {
      const urlRegex = /(https?:\/\/[^\s\n\r]+)/g;
      const matches = textDescription.match(urlRegex) || [];
      matches.forEach(url => {
        const cleanUrl = url.replace(/[.,;)]+$/, '');
        const safeUrl = sanitizeExternalUrl(cleanUrl);
        if (!safeUrl) return;
        const lowerUrl = safeUrl.toLowerCase();
        if (!seenLinks.has(lowerUrl)) {
          let name = 'External Document Link';
          let size = 'External Link';
          
          if (isHostMatch(safeUrl, ['drive.google.com', 'docs.google.com'])) {
            name = 'Google Drive Document';
            size = 'Google Drive File';
          } else if (isHostMatch(safeUrl, ['youtube.com', 'youtu.be'])) {
            name = 'YouTube Video';
            size = 'Video';
          }

          const driveFileId = extractDriveFileId(safeUrl);
          attachments.push({
            name,
            link: safeUrl,
            size,
            ...(driveFileId ? { driveFileId } : {})
          });
          seenLinks.add(lowerUrl);
        }
      });
    }

    return attachments;
  }

  /**
   * Map student submission attachments (Google Classroom Attachment schema: direct driveFile, youTubeVideo, link, form)
   * @param {any[]} [rawAttachments=[]]
   * @returns {{name: string, link: string, size: string, driveFileId?: string}[]}
   */
  static mapSubmissionAttachments(rawAttachments = []) {
    const attachments = [];
    const seenKeys = new Set();

    (Array.isArray(rawAttachments) ? rawAttachments : []).forEach((att) => {
      if (!att || typeof att !== 'object') return;
      let name;
      let rawLink;
      let size;
      let rawDriveId = '';

      const driveFile = att.driveFile?.driveFile || att.driveFile;
      const ytVideo = att.youTubeVideo || att.youtubeVideo;

      if (driveFile && typeof driveFile === 'object') {
        rawDriveId = String(driveFile.id || '').trim();
        name = driveFile.title || 'Google Drive File';
        rawLink = driveFile.alternateLink || (rawDriveId ? `https://drive.google.com/file/d/${encodeURIComponent(rawDriveId)}/view` : '');
        size = 'Google Drive File';
      } else if (att.link && typeof att.link === 'object') {
        name = att.link.title || att.link.url || 'Attachment Link';
        rawLink = att.link.url || '';
        size = 'External Link';
      } else if (ytVideo && typeof ytVideo === 'object') {
        name = ytVideo.title || 'YouTube Video';
        rawLink = ytVideo.alternateLink || '';
        size = 'Video';
      } else if (att.form && typeof att.form === 'object') {
        name = att.form.title || 'Google Form';
        rawLink = att.form.responseUrl || att.form.formUrl || '';
        size = 'Google Form';
      } else {
        return;
      }

      const safeLink = sanitizeExternalUrl(rawLink);
      if (rawLink && !safeLink) return;
      const driveFileId = rawDriveId || extractDriveFileId(safeLink);
      const dedupeKey = safeLink ? safeLink.toLowerCase() : (driveFileId ? `drive:${driveFileId}` : `name:${name.toLowerCase()}`);

      if ((safeLink || name) && !seenKeys.has(dedupeKey)) {
        attachments.push({
          name,
          link: safeLink || '',
          size,
          ...(driveFileId ? { driveFileId } : {})
        });
        seenKeys.add(dedupeKey);
      }
    });

    return attachments;
  }

  /**
   * Map a Google Classroom StudentSubmission resource into a compact serializable object
   * @param {any} rawSubmission
   * @returns {{state: string, late: boolean, assignedGrade?: number, updateTime?: string, alternateLink?: string, courseWorkType?: string, attachments: any[], answer?: string} | null}
   */
  static mapSubmission(rawSubmission) {
    if (!rawSubmission || typeof rawSubmission !== 'object') return null;

    const state = typeof rawSubmission.state === 'string' && rawSubmission.state
      ? rawSubmission.state
      : 'CREATED';
    const late = Boolean(rawSubmission.late);
    const assignedGrade = typeof rawSubmission.assignedGrade === 'number' && Number.isFinite(rawSubmission.assignedGrade)
      ? rawSubmission.assignedGrade
      : null;
    const updateTime = typeof rawSubmission.updateTime === 'string' ? rawSubmission.updateTime : '';
    const alternateLink = sanitizeExternalUrl(rawSubmission.alternateLink) || '';
    const courseWorkType = typeof rawSubmission.courseWorkType === 'string' ? rawSubmission.courseWorkType : '';
    const attachments = this.mapSubmissionAttachments(rawSubmission.assignmentSubmission?.attachments);

    const shortAnswer = typeof rawSubmission.shortAnswerSubmission?.answer === 'string'
      ? rawSubmission.shortAnswerSubmission.answer.trim()
      : '';
    const mcAnswer = typeof rawSubmission.multipleChoiceSubmission?.answer === 'string'
      ? rawSubmission.multipleChoiceSubmission.answer.trim()
      : '';
    const answer = shortAnswer || mcAnswer;

    return {
      state,
      late,
      ...(assignedGrade !== null ? { assignedGrade } : {}),
      ...(updateTime ? { updateTime } : {}),
      ...(alternateLink ? { alternateLink } : {}),
      ...(courseWorkType ? { courseWorkType } : {}),
      attachments,
      ...(answer ? { answer } : {})
    };
  }

  /**
   * Fetch and consolidate Google Classroom courses, coursework, announcements, and materials.
   * Utilizes a sliding-window worker pool (concurrency = 5) and optionally skips hidden courses.
   * @param {string} accessToken
   * @param {{signal?: AbortSignal, getToken?: (() => string|null), hiddenCourseIds?: string[], onlyCourseIds?: string[]|null, knownCourses?: any[]|null}} [options]
   * @returns {Promise<{courses: any[], assignments: any[], resources: any[], topics: any[], failedCourseIds?: string[], failedFeeds?: object, skippedCourseIds?: string[]}>}
   */
  static async fetchClassroomData(accessToken, options = {}) {
    const reqOptions = {
      signal: options.signal,
      getToken: options.getToken
    };
    const currentToken = (typeof reqOptions.getToken === 'function' ? reqOptions.getToken() : null) || accessToken;
    const onlySet = Array.isArray(options.onlyCourseIds) ? new Set(options.onlyCourseIds) : null;
    const hiddenSet = onlySet ? new Set() : new Set(Array.isArray(options.hiddenCourseIds) ? options.hiddenCourseIds : []);

    let mappedCourses;
    let activeCourses;
    if (onlySet && Array.isArray(options.knownCourses) && options.knownCourses.length > 0) {
      mappedCourses = options.knownCourses;
      activeCourses = options.knownCourses.map(c => ({ id: c.id, name: c.name, courseState: 'ACTIVE' }));
    } else {
      const rawCourses = await GoogleRepository.fetchCourses(currentToken, reqOptions);
      // Filter active courses
      activeCourses = rawCourses.filter(c => c.courseState === 'ACTIVE');
      const colorPalette = ['emerald', 'blue', 'amber', 'rose', 'purple'];

      mappedCourses = activeCourses.map((c, index) => ({
        id: c.id,
        name: c.name || 'Untitled Course',
        code: c.section || 'CLASSROOM',
        instructor: c.descriptionHeading || c.room || 'Google Classroom',
        color: colorPalette[index % colorPalette.length]
      }));
    }

    const courseMap = new Map(mappedCourses.map(c => [c.id, c]));
    const skippedCourseIds = activeCourses.filter(c => hiddenSet.has(c.id)).map(c => c.id);
    const coursesToFetch = activeCourses.filter(c => {
      if (onlySet) return onlySet.has(c.id);
      return !hiddenSet.has(c.id);
    });

    const failedFeeds = {
      coursework: new Set(),
      submissions: new Set(),
      announcements: new Set(),
      materials: new Set(),
      topics: new Set()
    };

    // Flat bounded request pool (max 10 concurrent Google Classroom requests across all courses)
    // avoids bursting 25+ requests at once (prevents 429 rate-limit backoff delays) while eliminating
    // head-of-line blocking when one course has many paginated items.
    const MAX_CONCURRENT_FEED_REQUESTS = 10;
    const perCourseRaw = new Map(
      coursesToFetch.map((course) => [
        course.id,
        {
          course,
          coursework: [],
          submissions: [],
          announcements: [],
          materials: [],
          topics: [],
          submissionsFailed: false
        }
      ])
    );

    const feedTasks = [];
    for (const course of coursesToFetch) {
      feedTasks.push(
        { course, feed: 'coursework', fn: (tok) => GoogleRepository.fetchCoursework(tok, course.id, reqOptions) },
        { course, feed: 'submissions', fn: (tok) => GoogleRepository.fetchSubmissions(tok, course.id, reqOptions) },
        { course, feed: 'announcements', fn: (tok) => GoogleRepository.fetchAnnouncements(tok, course.id, reqOptions) },
        { course, feed: 'materials', fn: (tok) => GoogleRepository.fetchMaterials(tok, course.id, reqOptions) },
        { course, feed: 'topics', fn: (tok) => GoogleRepository.fetchTopics(tok, course.id, reqOptions) }
      );
    }

    let taskCursor = 0;
    let fatalError = null;
    const workerCount = Math.min(MAX_CONCURRENT_FEED_REQUESTS, feedTasks.length);

    const runFeedWorker = async () => {
      while (!fatalError && taskCursor < feedTasks.length) {
        if (reqOptions.signal?.aborted) {
          const abortErr = new Error('Classroom sync aborted');
          abortErr.name = 'AbortError';
          fatalError = abortErr;
          throw abortErr;
        }
        const task = feedTasks[taskCursor++];
        const courseToken = (typeof reqOptions.getToken === 'function' ? reqOptions.getToken() : null) || accessToken;
        try {
          const data = await task.fn(courseToken);
          const bucket = perCourseRaw.get(task.course.id);
          if (bucket) {
            bucket[task.feed] = Array.isArray(data) ? data : [];
          }
        } catch (reason) {
          if (reason?.name === 'AbortError' || reason instanceof AuthError || reason?.code === 401) {
            fatalError = reason;
            throw reason;
          }
          logger.error(`Error fetching ${task.feed} for course: ${task.course.name}`, reason);
          failedFeeds[task.feed].add(task.course.id);
          if (task.feed === 'submissions') {
            const bucket = perCourseRaw.get(task.course.id);
            if (bucket) bucket.submissionsFailed = true;
          }
        }
      }
    };

    if (workerCount > 0) {
      await Promise.all(Array.from({ length: workerCount }, () => runFeedWorker()));
    }

    const pad = (n) => String(n).padStart(2, '0');
    const results = coursesToFetch.map((course) => {
      const bucket = perCourseRaw.get(course.id);
      const rawCW = bucket?.coursework || [];
      const rawSub = bucket?.submissions || [];
      const rawAnn = bucket?.announcements || [];
      const rawMat = bucket?.materials || [];
      const rawTopics = bucket?.topics || [];
      const submissionsFailed = Boolean(bucket?.submissionsFailed);

      const submissionMap = new Map(rawSub.map(sub => [sub.courseWorkId, sub]));
      const courseDetails = courseMap.get(course.id) || { name: course.name, color: 'blue', code: 'CLASSROOM' };

      const mappedAssignments = rawCW.map(cw => {
        const submission = submissionMap.get(cw.id);
        const mappedSubmission = submissionsFailed ? undefined : this.mapSubmission(submission);
        let apiStatus = submissionsFailed ? null : 'todo';
        if (submission) {
          const state = submission.state;
          if (state === 'TURNED_IN' || state === 'RETURNED') {
            apiStatus = 'done';
          }
        }

        let formattedDueDate = '';
        if (cw.dueDate?.year && cw.dueDate?.month && cw.dueDate?.day) {
          if (cw.dueTime) {
            const utcMs = Date.UTC(
              cw.dueDate.year,
              cw.dueDate.month - 1,
              cw.dueDate.day,
              cw.dueTime.hours || 0,
              cw.dueTime.minutes || 0,
              cw.dueTime.seconds || 0
            );
            formattedDueDate = new Date(utcMs).toISOString();
          } else {
            formattedDueDate = `${cw.dueDate.year}-${pad(cw.dueDate.month)}-${pad(cw.dueDate.day)}`;
          }
        }

        return {
          id: cw.id,
          title: cw.title || 'Untitled Assignment',
          course: courseDetails.name,
          courseCode: courseDetails.code,
          dueDate: formattedDueDate,
          status: apiStatus,
          ...(submissionsFailed
            ? {}
            : {
                submissionState: mappedSubmission?.state || null,
                submission: mappedSubmission
              }),
          points: typeof cw.maxPoints === 'number' ? cw.maxPoints : null,
          description: cw.description || '',
          attachments: this.mapAttachments(cw.materials, cw.description),
          courseColor: courseDetails.color,
          courseId: course.id,
          googleLink: sanitizeExternalUrl(cw.alternateLink),
          topicId: cw.topicId || null,
          creationTime: cw.creationTime || new Date().toISOString(),
          updateTime: cw.updateTime || new Date().toISOString(),
          updatedAt: cw.updateTime || cw.creationTime || new Date().toISOString()
        };
      });

      const mappedAnnouncements = rawAnn.map(ann => {
        const text = ann.text || '';
        const firstLine = text.split('\n')[0].trim();
        const title = firstLine.substring(0, 80) + (firstLine.length > 80 ? '...' : '') || 'Announcement';

        return {
          id: ann.id,
          courseId: course.id,
          course: courseDetails.name,
          courseCode: courseDetails.code,
          courseColor: courseDetails.color,
          type: 'announcement',
          title: title,
          description: text,
          creationTime: ann.creationTime || new Date().toISOString(),
          attachments: this.mapAttachments(ann.materials, text),
          googleLink: sanitizeExternalUrl(ann.alternateLink)
        };
      });

      const mappedMaterials = rawMat.map(mat => ({
        id: mat.id,
        courseId: course.id,
        course: courseDetails.name,
        courseCode: courseDetails.code,
        courseColor: courseDetails.color,
        type: 'material',
        title: mat.title || 'Course Material',
        description: mat.description || '',
        creationTime: mat.creationTime || new Date().toISOString(),
        attachments: this.mapAttachments(mat.materials, mat.description),
        googleLink: sanitizeExternalUrl(mat.alternateLink),
        topicId: mat.topicId || null
      }));

      const mappedTopics = rawTopics.map(t => ({
        id: t.topicId,
        courseId: course.id,
        name: t.name
      }));

      return {
        assignments: mappedAssignments,
        resources: [...mappedAnnouncements, ...mappedMaterials],
        topics: mappedTopics
      };
    });

    const assignments = results.map(r => r?.assignments || []).flat();
    const resources = results.map(r => r?.resources || []).flat();
    const topics = results.map(r => r?.topics || []).flat();
    const failedCourseIds = Array.from(new Set([
      ...failedFeeds.coursework,
      ...failedFeeds.submissions,
      ...failedFeeds.announcements,
      ...failedFeeds.materials,
      ...failedFeeds.topics
    ]));

    return {
      courses: mappedCourses,
      assignments,
      resources,
      topics,
      failedCourseIds,
      skippedCourseIds,
      failedFeeds: {
        coursework: Array.from(failedFeeds.coursework),
        submissions: Array.from(failedFeeds.submissions),
        announcements: Array.from(failedFeeds.announcements),
        materials: Array.from(failedFeeds.materials),
        topics: Array.from(failedFeeds.topics)
      }
    };
  }
}