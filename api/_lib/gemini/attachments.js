export const MAX_FILES_PER_MESSAGE = 3;
export const MAX_REMOTE_FILES = 2;
const MAX_REMOTE_FILE_BYTES = 8 * 1024 * 1024;
const REMOTE_FETCH_TIMEOUT_MS = 10000;
const MAX_EXTRACTED_TEXT_CHARS = 30000;
const MAX_SINGLE_FILE_BASE64_CHARS = 3_000_000;
const MAX_TOTAL_FILES_BASE64_CHARS = 3_800_000;

export const DRIVE_FILE_ID_PATTERN = /^[A-Za-z0-9_-]{10,128}$/;
const GOOGLE_DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';

export const SUPPORTED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export const SUPPORTED_DOCUMENT_MIMES = new Set([
  'application/pdf',
  'text/csv',
]);

export const cleanText = (val, maxLen = 160) =>
  String(val ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);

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
    if (queryId && DRIVE_FILE_ID_PATTERN.test(queryId)) {
      return queryId;
    }
    return '';
  } catch {
    return '';
  }
};

export const isSafeExternalFetchUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      return false;
    }
    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
      if (
        a === 10 ||
        a === 127 ||
        a === 0 ||
        (a === 169 && b === 254) ||
        (a === 192 && b === 168) ||
        (a === 172 && b >= 16 && b <= 31)
      ) {
        return false;
      }
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

export const sanitizeAttachmentList = (rawList, maxItems = 6) => {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .slice(0, maxItems)
    .map((att) => {
      const link = cleanText(att?.link || att?.url, 240);
      const rawDriveId = cleanText(att?.driveFileId, 128);
      const driveFileId = DRIVE_FILE_ID_PATTERN.test(rawDriveId)
        ? rawDriveId
        : extractDriveFileId(link);
      return {
        name: cleanText(att?.name, 100),
        type: cleanText(att?.type || att?.size, 40),
        link,
        ...(driveFileId ? { driveFileId } : {}),
      };
    })
    .filter((att) => att.name);
};

export const validateAndNormalizeDriveFiles = (rawDriveFiles) => {
  if (rawDriveFiles === undefined || rawDriveFiles === null) {
    return { ok: true, driveFiles: [] };
  }
  if (!Array.isArray(rawDriveFiles)) {
    return { ok: false, status: 400, error: 'driveFiles field must be an array.' };
  }
  const normalized = [];
  for (const item of rawDriveFiles.slice(0, MAX_FILES_PER_MESSAGE)) {
    if (!item || typeof item !== 'object') continue;
    const name = cleanText(item.name || 'Classroom File', 120);
    const link = cleanText(item.link || item.url, 240);
    const rawId = cleanText(item.driveFileId, 128);
    const driveFileId = DRIVE_FILE_ID_PATTERN.test(rawId) ? rawId : extractDriveFileId(link);
    if (!driveFileId && !isSafeExternalFetchUrl(link)) continue;
    normalized.push({
      name,
      link,
      ...(driveFileId ? { driveFileId } : {}),
    });
  }
  return { ok: true, driveFiles: normalized };
};

export const validateAndNormalizeFiles = (rawFiles) => {
  if (rawFiles === undefined || rawFiles === null) {
    return { ok: true, files: [] };
  }
  if (!Array.isArray(rawFiles)) {
    return { ok: false, status: 400, error: 'Files field must be an array.' };
  }
  if (rawFiles.length > MAX_FILES_PER_MESSAGE) {
    return { ok: false, status: 400, error: `You can attach up to ${MAX_FILES_PER_MESSAGE} files per message.` };
  }

  const normalized = [];
  let totalBase64Chars = 0;

  for (const item of rawFiles) {
    if (!item || typeof item !== 'object') {
      return { ok: false, status: 400, error: 'Invalid file attachment entry.' };
    }
    const name = cleanText(item.name || 'attachment', 120);
    const mimeType = String(item.mimeType || item.mime_type || '').trim().toLowerCase();
    const isImage = SUPPORTED_IMAGE_MIMES.has(mimeType);
    const isDocument = SUPPORTED_DOCUMENT_MIMES.has(mimeType);

    if (!isImage && !isDocument) {
      return {
        ok: false,
        status: 400,
        error: `Unsupported file type (${mimeType || 'unknown'}). Allowed: PNG, JPG, WEBP, GIF, PDF, CSV.`,
      };
    }

    const rawData = String(item.data || '').trim();
    const strippedData = rawData.includes(';base64,')
      ? rawData.slice(rawData.indexOf(';base64,') + 8).trim()
      : rawData;

    if (!strippedData) {
      return { ok: false, status: 400, error: `Attached file "${name}" is empty.` };
    }
    if (strippedData.length > MAX_SINGLE_FILE_BASE64_CHARS) {
      return { ok: false, status: 413, error: `Attached file "${name}" exceeds the 2.2 MB size limit.` };
    }
    if (!/^[A-Za-z0-9+/=\s]+$/.test(strippedData)) {
      return { ok: false, status: 400, error: `Attached file "${name}" is not valid base64.` };
    }

    const cleanBase64 = strippedData.replace(/\s+/g, '');
    totalBase64Chars += cleanBase64.length;
    if (totalBase64Chars > MAX_TOTAL_FILES_BASE64_CHARS) {
      return { ok: false, status: 413, error: 'Combined attached files exceed the maximum size limit.' };
    }

    normalized.push({
      name,
      kind: isImage ? 'image' : 'document',
      mimeType,
      data: cleanBase64,
    });
  }

  return { ok: true, files: normalized };
};

const readResponseBuffer = async (res) => {
  if (typeof res?.arrayBuffer === 'function') {
    const ab = await res.arrayBuffer();
    return Buffer.isBuffer(ab) ? ab : Buffer.from(ab);
  }
  if (typeof res?.text === 'function') {
    const txt = await res.text();
    return Buffer.from(String(txt || ''), 'utf8');
  }
  return Buffer.alloc(0);
};

const stripHtmlToReadableText = (html) =>
  String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|br)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const collectCandidateRemoteTargets = ({
  rawMessage = '',
  explicitDriveFiles = [],
  context = {},
  maxTargets = MAX_REMOTE_FILES,
}) => {
  const targets = [];
  const seenKeys = new Set();

  const addTarget = (target) => {
    if (targets.length >= maxTargets) return;
    const driveFileId = target.driveFileId || extractDriveFileId(target.link);
    const link = target.link || '';
    const key = driveFileId ? `drive:${driveFileId}` : link ? `url:${link.toLowerCase()}` : '';
    if (!key || seenKeys.has(key)) return;
    if (!driveFileId && !isSafeExternalFetchUrl(link)) return;
    seenKeys.add(key);
    targets.push({
      name: cleanText(target.name || (driveFileId ? 'Google Drive File' : link), 120),
      link,
      ...(driveFileId ? { driveFileId } : {}),
    });
  };

  for (const item of Array.isArray(explicitDriveFiles) ? explicitDriveFiles : []) {
    addTarget(item);
  }

  const urlMatches = String(rawMessage || '').match(/https?:\/\/[^\s\n\r"'<>)]+/g) || [];
  for (const rawUrl of urlMatches) {
    const cleanUrl = rawUrl.replace(/[.,;!?]+$/, '');
    const driveFileId = extractDriveFileId(cleanUrl);
    if (driveFileId) {
      addTarget({ name: 'Linked Google Drive File', link: cleanUrl, driveFileId });
    } else if (isSafeExternalFetchUrl(cleanUrl)) {
      addTarget({ name: cleanUrl, link: cleanUrl });
    }
  }

  const hasExplicitDriveFiles = Array.isArray(explicitDriveFiles) && explicitDriveFiles.length > 0;
  const msgLower = String(rawMessage || '').toLowerCase();
  if (!hasExplicitDriveFiles && msgLower.length >= 3 && targets.length < maxTargets) {
    const allItems = [
      ...(Array.isArray(context?.assignments) ? context.assignments : []),
      ...(Array.isArray(context?.resources) ? context.resources : []),
    ];

    for (const parent of allItems) {
      for (const att of Array.isArray(parent?.attachments) ? parent.attachments : []) {
        if (!att?.driveFileId && !att?.link) continue;
        const attNameLower = String(att.name || '').toLowerCase().trim();
        const stem = attNameLower.replace(/\.[a-z0-9]{2,5}$/i, '').trim();
        if (
          (attNameLower.length >= 4 && msgLower.includes(attNameLower)) ||
          (stem.length >= 4 && msgLower.includes(stem))
        ) {
          addTarget(att);
        }
      }
    }

    if (targets.length < maxTargets) {
      for (const parent of allItems) {
        const attachmentsWithSource = (Array.isArray(parent?.attachments) ? parent.attachments : []).filter(
          (att) => att?.driveFileId || att?.link
        );
        if (attachmentsWithSource.length === 0) continue;

        const titleLower = String(parent?.title || '').toLowerCase().trim();
        if (!titleLower || titleLower.length < 3) continue;

        const prefixBeforeColon = titleLower.split(/[:\-–—]/)[0].trim();
        const matchesTitle =
          msgLower.includes(titleLower) ||
          (prefixBeforeColon.length >= 4 && msgLower.includes(prefixBeforeColon));

        if (matchesTitle) {
          for (const att of attachmentsWithSource) {
            addTarget(att);
          }
        }
      }
    }
  }

  return targets;
};

export const resolveRemoteAttachments = async ({
  fetchImpl,
  bearerToken,
  targets = [],
  lang = 'th',
}) => {
  const resolvedFiles = [];
  const textBlocks = [];
  const notes = [];
  const fetchedNames = [];
  let drivePermissionWarning = false;

  if (!Array.isArray(targets) || targets.length === 0) {
    return { files: resolvedFiles, textBlocks, notes, fetchedNames, drivePermissionWarning };
  }

  for (const target of targets) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REMOTE_FETCH_TIMEOUT_MS);

    try {
      if (target.driveFileId) {
        const fileId = target.driveFileId;
        const metaUrl = `${GOOGLE_DRIVE_FILES_API}/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size&supportsAllDrives=true`;
        const metaRes = await fetchImpl(metaUrl, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${bearerToken}`,
            Accept: 'application/json',
          },
          signal: controller.signal,
        });

        if (metaRes.status === 401 || metaRes.status === 403) {
          drivePermissionWarning = true;
          notes.push(
            lang === 'en'
              ? `Could not read Google Drive file "${target.name}" (HTTP ${metaRes.status}). The student may need to click "Reconnect Google Classroom" once to grant Google Drive read permission (drive.readonly).`
              : `ไม่สามารถเปิดอ่านไฟล์ "${target.name}" จาก Google Drive ได้ (HTTP ${metaRes.status}) เนื่องจากบัญชีอาจยังไม่ได้ให้สิทธิ์อ่านไฟล์ Google Drive (กรุณากดปุ่ม Reconnect / เชื่อมต่อสิทธิ์ Google Drive ใหม่ 1 ครั้ง)`
          );
          continue;
        }

        if (!metaRes.ok) {
          notes.push(
            lang === 'en'
              ? `Could not fetch metadata for Google Drive file "${target.name}" (HTTP ${metaRes.status}).`
              : `ไม่สามารถดึงข้อมูลไฟล์ "${target.name}" จาก Google Drive ได้ (HTTP ${metaRes.status})`
          );
          continue;
        }

        const meta = (await metaRes.json().catch(() => null)) || {};
        const fileName = cleanText(meta.name || target.name || 'Drive File', 120);
        const mimeType = String(meta.mimeType || '').toLowerCase().trim();
        const fileSize = Number(meta.size || 0);

        if (Number.isFinite(fileSize) && fileSize > MAX_REMOTE_FILE_BYTES) {
          const sizeMb = (fileSize / (1024 * 1024)).toFixed(1);
          notes.push(
            lang === 'en'
              ? `File "${fileName}" (${sizeMb} MB) exceeds the 8 MB direct-reading limit.`
              : `ไฟล์ "${fileName}" มีขนาด ${sizeMb} MB ซึ่งเกินขีดจำกัด 8 MB สำหรับการดึงมาอ่านอัตโนมัติ`
          );
          continue;
        }

        let downloadUrl = '';
        let targetKind = '';
        let targetMime = '';

        if (mimeType === 'application/vnd.google-apps.document' || mimeType === 'application/vnd.google-apps.presentation') {
          downloadUrl = `${GOOGLE_DRIVE_FILES_API}/${encodeURIComponent(fileId)}/export?mimeType=application/pdf`;
          targetKind = 'document';
          targetMime = 'application/pdf';
        } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
          downloadUrl = `${GOOGLE_DRIVE_FILES_API}/${encodeURIComponent(fileId)}/export?mimeType=text/csv`;
          targetKind = 'text';
          targetMime = 'text/csv';
        } else if (mimeType === 'application/vnd.google-apps.drawing') {
          downloadUrl = `${GOOGLE_DRIVE_FILES_API}/${encodeURIComponent(fileId)}/export?mimeType=image/png`;
          targetKind = 'image';
          targetMime = 'image/png';
        } else if (SUPPORTED_IMAGE_MIMES.has(mimeType)) {
          downloadUrl = `${GOOGLE_DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
          targetKind = 'image';
          targetMime = mimeType;
        } else if (SUPPORTED_DOCUMENT_MIMES.has(mimeType)) {
          downloadUrl = `${GOOGLE_DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
          targetKind = 'document';
          targetMime = mimeType;
        } else if (mimeType.startsWith('text/') || mimeType === 'application/json') {
          downloadUrl = `${GOOGLE_DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
          targetKind = 'text';
          targetMime = mimeType;
        } else {
          notes.push(
            lang === 'en'
              ? `File "${fileName}" has format (${mimeType || 'unknown'}) which cannot be read directly.`
              : `ไฟล์ "${fileName}" เป็นชนิดไฟล์ (${mimeType || 'ไม่ทราบชนิด'}) ที่ยังไม่รองรับการเปิดอ่านโดยตรง`
          );
          continue;
        }

        const contentRes = await fetchImpl(downloadUrl, {
          method: 'GET',
          headers: { Authorization: `Bearer ${bearerToken}` },
          signal: controller.signal,
        });

        if (!contentRes.ok) {
          notes.push(
            lang === 'en'
              ? `Failed downloading content for "${fileName}" (HTTP ${contentRes.status}).`
              : `ดาวน์โหลดเนื้อหาไฟล์ "${fileName}" ไม่สำเร็จ (HTTP ${contentRes.status})`
          );
          continue;
        }

        const buf = await readResponseBuffer(contentRes);
        if (!buf || buf.byteLength === 0) continue;
        if (buf.byteLength > MAX_REMOTE_FILE_BYTES) {
          notes.push(
            lang === 'en'
              ? `File "${fileName}" exceeds the 8 MB size limit.`
              : `ไฟล์ "${fileName}" มีขนาดเกิน 8 MB`
          );
          continue;
        }

        if (targetKind === 'text') {
          const textContent = buf.toString('utf8').slice(0, MAX_EXTRACTED_TEXT_CHARS).trim();
          if (textContent) {
            textBlocks.push({ name: fileName, content: textContent });
            fetchedNames.push(fileName);
          }
        } else {
          resolvedFiles.push({
            name: fileName,
            kind: targetKind,
            mimeType: targetMime,
            data: buf.toString('base64'),
          });
          fetchedNames.push(fileName);
        }
      } else if (target.link && isSafeExternalFetchUrl(target.link)) {
        const extRes = await fetchImpl(target.link, {
          method: 'GET',
          headers: {
            Accept: 'application/pdf,image/*,text/html,text/plain,text/csv;q=0.9',
          },
          signal: controller.signal,
        });

        if (!extRes.ok) {
          notes.push(
            lang === 'en'
              ? `Could not open external link "${target.link}" (HTTP ${extRes.status}).`
              : `ไม่สามารถเปิดอ่านลิงก์ "${target.link}" ได้ (HTTP ${extRes.status})`
          );
          continue;
        }

        const rawContentType =
          (typeof extRes.headers?.get === 'function'
            ? extRes.headers.get('content-type')
            : extRes.headers?.['content-type']) || '';
        const contentType = String(rawContentType).split(';')[0].trim().toLowerCase();
        const buf = await readResponseBuffer(extRes);
        if (!buf || buf.byteLength === 0 || buf.byteLength > MAX_REMOTE_FILE_BYTES) continue;

        if (SUPPORTED_IMAGE_MIMES.has(contentType)) {
          resolvedFiles.push({
            name: target.name || 'Linked Image',
            kind: 'image',
            mimeType: contentType,
            data: buf.toString('base64'),
          });
          fetchedNames.push(target.name || target.link);
        } else if (contentType === 'application/pdf') {
          resolvedFiles.push({
            name: target.name || 'Linked Document.pdf',
            kind: 'document',
            mimeType: 'application/pdf',
            data: buf.toString('base64'),
          });
          fetchedNames.push(target.name || target.link);
        } else if (
          contentType.startsWith('text/') ||
          contentType === 'application/json' ||
          contentType === 'application/xhtml+xml' ||
          !contentType
        ) {
          const rawText = buf.toString('utf8');
          const cleaned =
            contentType === 'text/html' || contentType === 'application/xhtml+xml' || rawText.includes('<html')
              ? stripHtmlToReadableText(rawText)
              : rawText.trim();
          const bounded = cleaned.slice(0, MAX_EXTRACTED_TEXT_CHARS);
          if (bounded) {
            textBlocks.push({ name: target.name || target.link, content: bounded });
            fetchedNames.push(target.name || target.link);
          }
        }
      }
    } catch {
      notes.push(
        lang === 'en'
          ? `Timed out or failed while reading "${target.name || target.link}".`
          : `ใช้เวลาอ่านไฟล์หรือลิงก์ "${target.name || target.link}" นานเกินกำหนด`
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    files: resolvedFiles,
    textBlocks,
    notes,
    fetchedNames,
    drivePermissionWarning,
  };
};
