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

    const processCourse = async (course) => {
      const courseToken = (typeof reqOptions.getToken === 'function' ? reqOptions.getToken() : null) || accessToken;
      try {
        const [cwRes, subRes, annRes, matRes, topicsRes] = await Promise.allSettled([
          GoogleRepository.fetchCoursework(courseToken, course.id, reqOptions),
          GoogleRepository.fetchSubmissions(courseToken, course.id, reqOptions),
          GoogleRepository.fetchAnnouncements(courseToken, course.id, reqOptions),
          GoogleRepository.fetchMaterials(courseToken, course.id, reqOptions),
          GoogleRepository.fetchTopics(courseToken, course.id, reqOptions)
        ]);

        // Propagate auth/abort errors immediately instead of masking them
        for (const settled of [cwRes, subRes, annRes, matRes, topicsRes]) {
          if (settled.status === 'rejected') {
            const reason = settled.reason;
            if (reason?.name === 'AbortError' || reason instanceof AuthError || reason?.code === 401) {
              throw reason;
            }
          }
        }

        const rawCW = cwRes.status === 'fulfilled' ? cwRes.value : [];
        const rawSub = subRes.status === 'fulfilled' ? subRes.value : [];
        const rawAnn = annRes.status === 'fulfilled' ? annRes.value : [];
        const rawMat = matRes.status === 'fulfilled' ? matRes.value : [];
        const rawTopics = topicsRes.status === 'fulfilled' ? topicsRes.value : [];

        const courseworkFailed = cwRes.status === 'rejected';
        const submissionsFailed = subRes.status === 'rejected';
        const announcementsFailed = annRes.status === 'rejected';
        const materialsFailed = matRes.status === 'rejected';
        const topicsFailed = topicsRes.status === 'rejected';

        if (courseworkFailed) failedFeeds.coursework.add(course.id);
        if (submissionsFailed) failedFeeds.submissions.add(course.id);
        if (announcementsFailed) failedFeeds.announcements.add(course.id);
        if (materialsFailed) failedFeeds.materials.add(course.id);
        if (topicsFailed) failedFeeds.topics.add(course.id);

        const submissionMap = new Map(rawSub.map(sub => [sub.courseWorkId, sub]));
        const courseDetails = courseMap.get(course.id) || { name: course.name, color: 'blue', code: 'CLASSROOM' };

        // 1. Process Assignments
        const pad = (n) => String(n).padStart(2, '0');
        const mappedAssignments = rawCW.map(cw => {
          const submission = submissionMap.get(cw.id);
          let apiStatus = submissionsFailed ? null : 'todo';
          if (submission) {
            const state = submission.state; // TURNED_IN, RETURNED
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
              // Google Classroom date-only due date (no dueTime) represents the local calendar day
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

        // 2. Process Announcements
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

        // 3. Process Course Materials
        const mappedMaterials = rawMat.map(mat => {
          return {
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
          };
        });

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

      } catch (e) {
        if (e?.name === 'AbortError' || e instanceof AuthError || e?.code === 401) {
          throw e;
        }
        logger.error(`Error processing course: ${course.name}`, e);
        failedFeeds.coursework.add(course.id);
        failedFeeds.submissions.add(course.id);
        failedFeeds.announcements.add(course.id);
        failedFeeds.materials.add(course.id);
        failedFeeds.topics.add(course.id);
        return { assignments: [], resources: [], topics: [] };
      }
    };

    const concurrencyLimit = Math.min(5, coursesToFetch.length);
    const results = new Array(coursesToFetch.length);
    let cursor = 0;

    const runWorker = async () => {
      while (cursor < coursesToFetch.length) {
        if (reqOptions.signal?.aborted) {
          const abortErr = new Error('Classroom sync aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        const index = cursor++;
        results[index] = await processCourse(coursesToFetch[index]);
      }
    };

    if (concurrencyLimit > 0) {
      await Promise.all(Array.from({ length: concurrencyLimit }, () => runWorker()));
    }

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