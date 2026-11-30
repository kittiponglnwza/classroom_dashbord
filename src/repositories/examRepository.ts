import { Result, ValidationError } from '../utils/result';
import { fetchExamHtml } from '../services/api/examApi';
import { parseExamHtml } from '../services/parsers/examParser';
import { StorageRepository } from './StorageRepository';
import { STORAGE_CONFIG } from '../config/storage';
import { logger } from '../utils/logger';
import { ExamData, Exam, ManualExam, UnlistedExamInfo } from '../types/models';

const KEYS = STORAGE_CONFIG.keys;

export const examRepository = {
  /**
   * Validates student ID
   */
  validateStudentId(studentId: string, lang: string): Result<string, ValidationError> {
    const cleanId = String(studentId || '').replace(/[\s-]/g, '').trim();
    if (!/^\d{13}$/.test(cleanId)) {
      return Result.fail(new ValidationError(lang === 'en' ? 'Student ID must be exactly 13 digits.' : 'รหัสนักศึกษาต้องมีความยาว 13 หลัก'));
    }
    return Result.ok(cleanId);
  },

  /**
   * Fetches exams (network + parse)
   */
  async fetchExams(cleanId: string, lang: string, signal?: AbortSignal): Promise<Result<ExamData, Error>> {
    const htmlResult = await fetchExamHtml(cleanId, signal as AbortSignal);
    
    if (!htmlResult.success) {
      return Result.fail(htmlResult.error || new Error('Failed to fetch exam HTML'));
    }

    return parseExamHtml(htmlResult.data || '', lang);
  },

  /**
   * Gets cached exams, checking TTL
   */
  getCachedExams(activeEmail: string): Result<ExamData, Error> {
    try {
      // 1. Try to load cached exams within TTL
      const data = StorageRepository.get<ExamData>(KEYS.exams, activeEmail, false);
      if (data) {
        return Result.ok(data);
      }

      // 2. If expired, load raw cache without TTL check to recover manualExams
      const rawData = StorageRepository.get<ExamData>(KEYS.exams, activeEmail, true);
      if (!rawData) {
        return Result.ok({ exams: [], manualExams: [], unlisted: null });
      }

      // 3. TTL has expired — return expired view WITHOUT mutating storage on read
      // (mutating storage during read would bump wrapper timestamps and clobber `unlisted` on Drive).
      logger.info(`Exam cache expired for ${activeEmail}. Returning manual exams only without mutating storage.`);
      return Result.ok({
        exams: [],
        manualExams: rawData.manualExams || [],
        unlisted: null
      });

    } catch (e) {
      logger.error('Failed reading exam cache', e);
      return Result.fail(e instanceof Error ? e : new Error(String(e)));
    }
  },

  /**
   * Returns persisted official + manual exams ignoring the 10-minute UI refresh TTL so
   * background Discord/Gmail notifications never silently drop SciBase exams after 10 minutes.
   */
  getStoredExamsForNotifications(activeEmail: string): Result<ExamData, Error> {
    try {
      const rawData = StorageRepository.get<ExamData>(KEYS.exams, activeEmail, true);
      if (!rawData) {
        return Result.ok({ exams: [], manualExams: [], unlisted: null });
      }
      return Result.ok({
        exams: Array.isArray(rawData.exams) ? rawData.exams : [],
        manualExams: Array.isArray(rawData.manualExams) ? rawData.manualExams : [],
        unlisted: rawData.unlisted ?? null
      });
    } catch (e) {
      logger.error('Failed reading stored exams for notifications', e);
      return Result.fail(e instanceof Error ? e : new Error(String(e)));
    }
  },

  /**
   * Saves exams to cache
   */
  saveToCache(activeEmail: string, exams: Exam[], manualExams: ManualExam[], unlisted: UnlistedExamInfo | null): Result<boolean, Error> {
    try {
      const cacheData = {
        exams,
        manualExams,
        unlisted
      };
      StorageRepository.set(KEYS.exams, cacheData, activeEmail);
      return Result.ok(true);
    } catch (e) {
      logger.error('Failed writing exam cache', e);
      return Result.fail(e instanceof Error ? e : new Error(String(e)));
    }
  },

  /**
   * Clears exams from cache (leaves manual exams intact)
   */
  clearExamsCache(activeEmail: string) {
    const cached = this.getCachedExams(activeEmail);
    if (cached.success && cached.data) {
      const { manualExams } = cached.data;
      this.saveToCache(activeEmail, [], manualExams || [], null);
    }
  }
};
