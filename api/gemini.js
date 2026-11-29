import {
  MINUTE_SECONDS,
  DAY_SECONDS,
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
  parseJsonBody,
} from './_lib/security.js';
import {
  MAX_FILES_PER_MESSAGE,
  MAX_REMOTE_FILES,
  extractDriveFileId,
  isSafeExternalFetchUrl,
  validateAndNormalizeDriveFiles,
  validateAndNormalizeFiles,
  collectCandidateRemoteTargets,
  resolveRemoteAttachments,
} from './_lib/gemini/attachments.js';
import {
  sanitizeWorkspaceContext,
  buildSystemInstruction,
  extractOutputText,
} from './_lib/gemini/prompt.js';

export {
  extractDriveFileId,
  isSafeExternalFetchUrl,
  validateAndNormalizeDriveFiles,
  validateAndNormalizeFiles,
  collectCandidateRemoteTargets,
  resolveRemoteAttachments,
  buildSystemInstruction,
  extractOutputText,
};

const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1/interactions';
const GEMINI_API_REVISION = '2026-05-20';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemma-4-26b-a4b-it',
  'gemini-4-hydrogen',
];
const ALLOWED_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemma-4-31b-it',
  'gemma-4-26b-a4b-it',
]);

const PRE_AUTH_IP_LIMIT = 60;
const DEFAULT_USER_RPM_LIMIT = 10;
const DEFAULT_USER_DAILY_LIMIT = 60;
const IP_RPM_LIMIT = 30;
const GEMINI_TIMEOUT_MS = 35000;
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_MESSAGE_CHARS = 4000;
const MAX_OUTPUT_TOKENS = 2048;
const INTERACTION_ID_PATTERN = /^[A-Za-z0-9._:=-]{1,512}$/;

const createRestInteractionsClient = (fetchImpl, apiKey) => ({
  interactions: {
    async create(payload) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
      try {
        const res = await fetchImpl(GEMINI_INTERACTIONS_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'x-goog-api-key': apiKey,
            'api-revision': GEMINI_API_REVISION,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const message = data?.error?.message || data?.message || `Gemini API error (${res.status})`;
          const err = new Error(message);
          err.status = res.status;
          err.code = data?.error?.code || '';
          throw err;
        }

        return {
          ...data,
          output_text: extractOutputText(data),
        };
      } finally {
        clearTimeout(timeoutId);
      }
    },
  },
});

const isInvalidPreviousInteractionError = (error) => {
  const status = Number(error?.status || error?.statusCode || 0);
  const msg = String(error?.message || '').toLowerCase();
  if (status === 404) return true;
  if (status === 400 && (msg.includes('previous_interaction_id') || msg.includes('interaction') || msg.includes('not found'))) {
    return true;
  }
  return false;
};

const resolvePositiveInt = (rawValue, fallback) => {
  const parsed = Number(rawValue);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

const resolveModelChain = (env) => {
  const configured = String(env?.GEMINI_MODEL || '').trim();
  if (configured && ALLOWED_MODELS.has(configured)) {
    const rest = FALLBACK_MODEL_CHAIN.filter((m) => m !== configured);
    return [configured, ...rest];
  }
  return [...FALLBACK_MODEL_CHAIN];
};

export function createGeminiHandler(deps = {}) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const env = deps.env || process.env;
  const nowFn = deps.nowFn || (() => Date.now());
  const createGenAIClient = deps.createGenAIClient || ((apiKey) => createRestInteractionsClient(fetchImpl, apiKey));

  const allowedOrigins = buildAllowedOrigins(env);
  const preAuthIpLimit = createInMemoryLimiter(nowFn);
  const checkRateLimit = createHybridRateLimiter({ fetchImpl, env, nowFn });
  const verifyGoogleToken = createTokenVerifier({ fetchImpl, env, nowFn, logTag: 'api/gemini' });

  const userRpmLimit = resolvePositiveInt(env?.GEMINI_USER_RPM_LIMIT, DEFAULT_USER_RPM_LIMIT);
  const userDailyLimit = resolvePositiveInt(env?.GEMINI_USER_DAILY_LIMIT, DEFAULT_USER_DAILY_LIMIT);

  return async function handler(req, res) {
    applyApiSecurityHeaders(res);

    if (String(req?.method || '').toUpperCase() !== 'POST') {
      res.setHeader('Allow', 'POST');
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    if (!checkOriginAllowed(req, allowedOrigins)) {
      return sendJson(res, 403, { error: 'Forbidden origin.' });
    }

    const apiKey = String(env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY || '').trim();
    if (!apiKey) {
      return sendJson(res, 503, {
        error: 'Gemini API key is not configured on the server (GEMINI_API_KEY).',
        code: 'MISSING_API_KEY',
      });
    }

    const clientIp = getClientIp(req);
    const ipHash = hashIdentifier(clientIp);
    const preAuthResult = preAuthIpLimit(`gemini:preauth:${ipHash}`, PRE_AUTH_IP_LIMIT, MINUTE_SECONDS);
    if (!preAuthResult.allowed) {
      res.setHeader('Retry-After', String(preAuthResult.retryAfterSeconds));
      return sendJson(res, 429, { error: 'Too many requests. Please wait a minute and try again.' });
    }

    const bearerToken = extractBearerToken(req);
    if (!bearerToken) {
      return sendJson(res, 401, { error: 'Google sign-in required to use Study Assistant.' });
    }

    const authResult = await verifyGoogleToken(bearerToken);
    if (!authResult.ok) {
      return sendJson(res, authResult.status, { error: authResult.error });
    }

    const bodyResult = await parseJsonBody(req, MAX_BODY_BYTES);
    if (!bodyResult.ok) {
      return sendJson(res, bodyResult.status, { error: bodyResult.error });
    }

    const filesResult = validateAndNormalizeFiles(bodyResult.data.files);
    if (!filesResult.ok) {
      return sendJson(res, filesResult.status, { error: filesResult.error });
    }
    const attachedFiles = filesResult.files;

    const driveFilesResult = validateAndNormalizeDriveFiles(bodyResult.data.driveFiles);
    if (!driveFilesResult.ok) {
      return sendJson(res, driveFilesResult.status, { error: driveFilesResult.error });
    }
    const explicitDriveFiles = driveFilesResult.driveFiles;

    const rawMessage = typeof bodyResult.data.message === 'string' ? bodyResult.data.message.trim() : '';
    if (!rawMessage && attachedFiles.length === 0 && explicitDriveFiles.length === 0) {
      return sendJson(res, 400, { error: 'Message or file attachment is required.' });
    }
    if (rawMessage.length > MAX_MESSAGE_CHARS) {
      return sendJson(res, 400, { error: `Message must not exceed ${MAX_MESSAGE_CHARS} characters.` });
    }

    let previousInteractionId = '';
    if (bodyResult.data.previousInteractionId !== undefined && bodyResult.data.previousInteractionId !== null && bodyResult.data.previousInteractionId !== '') {
      const candidateId = String(bodyResult.data.previousInteractionId).trim();
      if (!INTERACTION_ID_PATTERN.test(candidateId)) {
        return sendJson(res, 400, { error: 'Invalid previousInteractionId format.' });
      }
      previousInteractionId = candidateId;
    }

    const userHash = hashIdentifier(authResult.userKey);
    const rpmCheck = await checkRateLimit(`gemini:rpm:${userHash}`, userRpmLimit, MINUTE_SECONDS);
    if (!rpmCheck.allowed) {
      res.setHeader('Retry-After', String(rpmCheck.retryAfterSeconds));
      return sendJson(res, 429, {
        error: 'Rate limit exceeded. Please wait a moment before sending another message.',
        code: 'USER_RPM_LIMIT',
      });
    }

    const dailyCheck = await checkRateLimit(`gemini:daily:${userHash}`, userDailyLimit, DAY_SECONDS);
    if (!dailyCheck.allowed) {
      res.setHeader('Retry-After', String(dailyCheck.retryAfterSeconds));
      return sendJson(res, 429, {
        error: 'Daily AI assistant quota reached for your account. Please try again tomorrow.',
        code: 'USER_DAILY_LIMIT',
      });
    }

    const ipCheck = await checkRateLimit(`gemini:ip:${ipHash}`, IP_RPM_LIMIT, MINUTE_SECONDS);
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSeconds));
      return sendJson(res, 429, { error: 'Network rate limit exceeded. Please try again shortly.' });
    }

    const modelCandidates = resolveModelChain(env);
    const sanitizedContext = sanitizeWorkspaceContext(bodyResult.data.context);

    const remainingFileSlots = Math.max(0, MAX_FILES_PER_MESSAGE - attachedFiles.length);
    const candidateTargets = collectCandidateRemoteTargets({
      rawMessage,
      explicitDriveFiles,
      context: sanitizedContext,
      maxTargets: Math.min(MAX_REMOTE_FILES, Math.max(1, remainingFileSlots)),
    });

    const remoteResult =
      candidateTargets.length > 0
        ? await resolveRemoteAttachments({
            fetchImpl,
            bearerToken,
            targets: candidateTargets,
            lang: sanitizedContext.lang,
          })
        : { files: [], textBlocks: [], notes: [], fetchedNames: [], drivePermissionWarning: false };

    const allFiles = [...attachedFiles, ...remoteResult.files].slice(0, MAX_FILES_PER_MESSAGE);
    const systemInstruction = buildSystemInstruction(sanitizedContext, remoteResult);

    const effectivePrompt =
      rawMessage ||
      (sanitizedContext.lang === 'en'
        ? 'Please read and explain or summarize the attached file(s).'
        : 'ช่วยอ่านและสรุปหรืออธิบายเนื้อหาในไฟล์ที่แนบมานี้ให้หน่อย');

    const interactionInput =
      allFiles.length > 0
        ? [
            {
              type: 'user_input',
              content: [
                ...allFiles.map((fileItem) => ({
                  type: fileItem.kind,
                  mime_type: fileItem.mimeType,
                  data: fileItem.data,
                })),
                {
                  type: 'text',
                  text: effectivePrompt,
                },
              ],
            },
          ]
        : effectivePrompt;

    try {
      const client = createGenAIClient(apiKey);
      const runWithModel = (modelName, prevId) =>
        client.interactions.create({
          model: modelName,
          input: interactionInput,
          system_instruction: systemInstruction,
          generation_config: {
            max_output_tokens: MAX_OUTPUT_TOKENS,
          },
          ...(prevId ? { previous_interaction_id: prevId } : {}),
        });

      let interaction = null;
      let usedModel = modelCandidates[0] || DEFAULT_MODEL;
      let lastError = null;

      for (let idx = 0; idx < modelCandidates.length; idx += 1) {
        const candidateModel = modelCandidates[idx];
        const prevIdForAttempt = idx === 0 ? previousInteractionId : '';
        try {
          try {
            interaction = await runWithModel(candidateModel, prevIdForAttempt);
          } catch (err) {
            if (prevIdForAttempt && isInvalidPreviousInteractionError(err)) {
              interaction = await runWithModel(candidateModel, '');
            } else {
              throw err;
            }
          }
          usedModel = candidateModel;
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          const status = Number(err?.status || err?.statusCode || 0);
          if (status === 429 && idx < modelCandidates.length - 1) {
            continue;
          }
          throw err;
        }
      }

      if (!interaction && lastError) {
        throw lastError;
      }

      const replyText = extractOutputText(interaction);
      if (!replyText) {
        return sendJson(res, 502, { error: 'Gemini returned an empty response. Please try rephrasing your question.' });
      }

      return sendJson(res, 200, {
        reply: replyText,
        interactionId: interaction?.id || null,
        model: usedModel,
        remainingDaily: dailyCheck.remaining,
        ...(remoteResult.drivePermissionWarning ? { drivePermissionWarning: true } : {}),
        ...(remoteResult.fetchedNames.length > 0 ? { fetchedRemoteFiles: remoteResult.fetchedNames } : {}),
      });
    } catch (error) {
      const upstreamStatus = Number(error?.status || error?.statusCode || 0);
      if (upstreamStatus === 429) {
        return sendJson(res, 429, {
          error: 'Shared Gemini API quota is temporarily busy. Please try again in a minute.',
          code: 'UPSTREAM_QUOTA_EXCEEDED',
        });
      }
      if (upstreamStatus === 401 || upstreamStatus === 403) {
        return sendJson(res, 502, {
          error: 'Server Gemini API key was rejected by Google AI Studio.',
          code: 'INVALID_GEMINI_KEY',
        });
      }
      if (error?.name === 'AbortError' || upstreamStatus === 504) {
        return sendJson(res, 504, { error: 'Gemini request timed out. Please try a shorter question.' });
      }
      return sendJson(res, 502, { error: 'Failed to communicate with Gemini service.' });
    }
  };
}

export default createGeminiHandler();
