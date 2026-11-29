import {
  MINUTE_SECONDS,
  getClientIp,
  hashIdentifier,
  buildAllowedOrigins,
  checkOriginAllowed,
  extractBearerToken,
  createInMemoryLimiter,
  createHybridRateLimiter,
  createTokenVerifier,
  applyApiSecurityHeaders,
  sendJson,
} from './_lib/security.js';

const UPSTREAM_EXAM_URL = 'http://www.scibase.kmutnb.ac.th/examroom/datatrain.php';

const PRE_AUTH_IP_LIMIT = 120;
const USER_RATE_LIMIT = 20;
const IP_RATE_LIMIT = 60;
const UPSTREAM_TIMEOUT_MS = 8500;
const MAX_UPSTREAM_BYTES = 2 * 1024 * 1024;
const STUDENT_ID_PIN_WINDOW_MS = 60 * 60 * 1000;

const createStudentIdPinTracker = (nowFn) => {
  const pins = new Map();

  const prune = (now) => {
    if (pins.size <= 1000) return;
    for (const [key, entry] of pins.entries()) {
      if (entry.expiresAt <= now) pins.delete(key);
    }
    while (pins.size > 2000) {
      const oldest = pins.keys().next().value;
      if (oldest === undefined) break;
      pins.delete(oldest);
    }
  };

  return (userKey, requestedStudentId) => {
    const now = nowFn();
    prune(now);
    const existing = pins.get(userKey);
    if (!existing || existing.expiresAt <= now) {
      pins.set(userKey, { studentId: requestedStudentId, expiresAt: now + STUDENT_ID_PIN_WINDOW_MS });
      return true;
    }
    if (existing.studentId !== requestedStudentId) {
      return false;
    }
    existing.expiresAt = now + STUDENT_ID_PIN_WINDOW_MS;
    return true;
  };
};

const parseStudentId = (req) => {
  let rawId;
  if (req?.query && typeof req.query === 'object') {
    rawId = req.query.IDcard;
  } else {
    try {
      const parsed = new URL(req?.url || '', 'http://localhost');
      const all = parsed.searchParams.getAll('IDcard');
      if (all.length > 1) return { valid: false, error: 'Duplicate IDcard parameter.' };
      rawId = all[0];
    } catch {
      return { valid: false, error: 'Invalid request URL.' };
    }
  }

  if (Array.isArray(rawId)) {
    return { valid: false, error: 'Duplicate IDcard parameter.' };
  }
  const cleanId = String(rawId || '').trim();
  if (!/^\d{13}$/.test(cleanId)) {
    return { valid: false, error: 'Student ID (IDcard) must be exactly 13 digits.' };
  }
  return { valid: true, studentId: cleanId };
};

export function createExamRoomHandler(deps = {}) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const env = deps.env || process.env;
  const nowFn = deps.nowFn || (() => Date.now());
  const allowedOrigins = buildAllowedOrigins(env);
  const preAuthIpLimit = createInMemoryLimiter(nowFn);
  const checkRateLimit = createHybridRateLimiter({ fetchImpl, env, nowFn });
  const verifyGoogleToken = createTokenVerifier({ fetchImpl, env, nowFn, logTag: 'api/exam-room' });
  const checkStudentIdPin = createStudentIdPinTracker(nowFn);
  const allowCrossStudentLookup = String(env?.ALLOW_CROSS_STUDENT_EXAM_LOOKUP || '').toLowerCase() === 'true';

  return async function handler(req, res) {
    applyApiSecurityHeaders(res);

    if (String(req?.method || '').toUpperCase() !== 'GET') {
      res.setHeader('Allow', 'GET');
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    if (!checkOriginAllowed(req, allowedOrigins)) {
      return sendJson(res, 403, { error: 'Forbidden origin.' });
    }

    const idCheck = parseStudentId(req);
    if (!idCheck.valid) {
      return sendJson(res, 400, { error: idCheck.error });
    }

    const clientIp = getClientIp(req);
    const ipHash = hashIdentifier(clientIp);
    const preAuthResult = preAuthIpLimit(`exam:preauth:${ipHash}`, PRE_AUTH_IP_LIMIT, MINUTE_SECONDS);
    if (!preAuthResult.allowed) {
      res.setHeader('Retry-After', String(preAuthResult.retryAfterSeconds));
      return sendJson(res, 429, { error: 'Too many requests. Please wait a minute and try again.' });
    }

    const bearerToken = extractBearerToken(req);
    if (!bearerToken) {
      return sendJson(res, 401, { error: 'Google sign-in required.' });
    }

    const authResult = await verifyGoogleToken(bearerToken);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    if (!allowCrossStudentLookup && !checkStudentIdPin(authResult.userKey, idCheck.studentId)) {
      return sendJson(res, 403, {
        error: 'Forbidden: Querying multiple different Student IDs from one account is not permitted.',
      });
    }

    const userLimit = await checkRateLimit(`exam:user:${hashIdentifier(authResult.userKey)}`, USER_RATE_LIMIT, MINUTE_SECONDS);
    if (!userLimit.allowed) {
      res.setHeader('Retry-After', String(userLimit.retryAfterSeconds));
      return sendJson(res, 429, { error: 'Rate limit exceeded. Please wait a minute before searching again.' });
    }

    const ipLimit = await checkRateLimit(`exam:ip:${ipHash}`, IP_RATE_LIMIT, MINUTE_SECONDS);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return sendJson(res, 429, { error: 'Rate limit exceeded for this network. Please try again shortly.' });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      const targetUrl = `${UPSTREAM_EXAM_URL}?IDcard=${encodeURIComponent(idCheck.studentId)}`;
      const upstreamRes = await fetchImpl(targetUrl, {
        method: 'GET',
        headers: {
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'User-Agent': 'ClassroomHub-ExamProxy/1.0',
        },
        redirect: 'manual',
        signal: controller.signal,
      });

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        return sendJson(res, 502, { error: 'Unexpected redirect from university exam server.' });
      }

      const contentLengthHeader = Number(upstreamRes.headers?.get?.('content-length') || 0);
      if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_UPSTREAM_BYTES) {
        return sendJson(res, 502, { error: 'Upstream exam server response exceeded size limit.' });
      }

      const contentType = upstreamRes.headers?.get?.('content-type') || 'text/html; charset=utf-8';
      const normalizedCt = String(contentType).toLowerCase();
      if (!normalizedCt.startsWith('text/html') && !normalizedCt.startsWith('text/plain')) {
        return sendJson(res, 502, { error: 'Unexpected content type from university exam server.' });
      }

      const bodyBuffer = Buffer.from(await upstreamRes.arrayBuffer());
      if (bodyBuffer.byteLength > MAX_UPSTREAM_BYTES) {
        return sendJson(res, 502, { error: 'Upstream exam server response exceeded size limit.' });
      }

      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Content-Type', contentType);
      return res.status(upstreamRes.status).send(bodyBuffer);
    } catch (error) {
      if (error?.name === 'AbortError') {
        return sendJson(res, 504, { error: 'University exam server timed out.' });
      }
      return sendJson(res, 502, { error: 'Could not reach university exam server.' });
    } finally {
      clearTimeout(timeoutId);
    }
  };
}

export default createExamRoomHandler();
