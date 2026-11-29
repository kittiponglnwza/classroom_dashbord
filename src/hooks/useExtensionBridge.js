import { useState, useEffect, useCallback } from 'react';
import { getActiveEmail, getProfile } from '../utils/storage';
import { hashStudentIdForBridge } from '../utils/kmutnbStudentId';
import { isKmutnbEmail } from '../utils/accountMode';
import { logger } from '../utils/logger';

const BRIDGE_CHANNEL = 'CH_EXTENSION_BRIDGE';

/**
 * Manages the Chrome/Edge Extension Auto-Sync Bridge for KMUTNB Reg snapshots.
 * Lazily loads `kmutnbRegParser` only when an authenticated KMUTNB snapshot arrives,
 * keeping the parser out of the initial application bundle.
 */
export function useExtensionBridge({
  hasWorkspaceSession,
  isLoggedIn,
  coursesRef,
  langRef,
  handleImportRegData,
  addToast,
}) {
  const [extensionStatus, setExtensionStatus] = useState({ connected: false });

  const requestExtensionSync = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.postMessage(
      {
        channel: BRIDGE_CHANNEL,
        source: 'app',
        type: 'REQUEST_SYNC_NOW',
      },
      window.location.origin
    );
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    const handleBridgeMessage = async (event) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const msg = event.data;
      if (!msg || msg.channel !== BRIDGE_CHANNEL || msg.source !== 'extension') return;

      if (msg.status && typeof msg.status === 'object') {
        setExtensionStatus({ connected: true, ...msg.status });
      }

      if (msg.type === 'REG_SYNC_EMPTY') {
        addToast(
          langRef.current === 'th'
            ? 'ยังไม่มีข้อมูลจาก Reg มจพ. ใน Extension — ลองเปิดหน้าตารางเรียนหรือผลการศึกษาบน reg.kmutnb.ac.th ก่อนครับ'
            : 'No captured KMUTNB Reg data in Extension yet — visit Timetable or Grades on reg.kmutnb.ac.th first.',
          'info'
        );
        return;
      }

      if (msg.type === 'REG_SNAPSHOT_DATA') {
        if (!isLoggedIn || !hasWorkspaceSession) return;
        const activeEmail = getActiveEmail();
        if (!isKmutnbEmail(activeEmail)) return;
        const storedProfile = activeEmail ? getProfile(activeEmail) : null;
        const cleanProfileId = String(storedProfile?.studentId || '').replace(/[\s-]/g, '').trim();
        const activeStudentId = /^\d{13}$/.test(cleanProfileId)
          ? cleanProfileId
          : (String(activeEmail || '').match(/\d{13}/)?.[0] || '');
        const expectedSidHash = hashStudentIdForBridge(activeStudentId);
        const incomingSidHashes = [
          msg.payload?.timetable?.studentIdHash,
          msg.payload?.grade?.studentIdHash,
        ].filter((h) => typeof h === 'string' && h.trim().length > 0);

        if (incomingSidHashes.length > 0 && !expectedSidHash) {
          logger.warn('[Extension Bridge] Blocked snapshot import because logged-in account has no verified Student ID.');
          addToast(
            langRef.current === 'th'
              ? 'กรุณาระบุรหัสนักศึกษา 13 หลักในหน้าตั้งค่าก่อนซิงค์จาก Extension เพื่อยืนยันความเป็นเจ้าของบัญชี'
              : 'Set your 13-digit Student ID in Settings before syncing from Extension to verify account ownership.',
            'warning'
          );
          return;
        }

        if (expectedSidHash && incomingSidHashes.length > 0 && incomingSidHashes.some((h) => h !== expectedSidHash)) {
          logger.warn('[Extension Bridge] Blocked snapshot import due to Student ID hash mismatch.');
          addToast(
            langRef.current === 'th'
              ? 'ข้อมูลใน Extension เป็นของรหัสนักศึกษาอื่น — ระบบบล็อกการเขียนทับข้อมูลของคุณแล้ว'
              : 'Extension snapshot belongs to a different Student ID — auto-sync blocked to protect your account.',
            'warning'
          );
          return;
        }

        const timetableText = msg.payload?.timetable?.text || '';
        const gradeText = msg.payload?.grade?.text || '';
        const combined = [timetableText, gradeText].filter(Boolean).join('\n\n');
        if (!combined.trim()) return;

        try {
          const { parseKmutnbRegInput } = await import('../services/parsers/kmutnbRegParser');
          if (cancelled) return;

          const parsed = parseKmutnbRegInput(combined, coursesRef.current || []);
          if (!parsed.success) return;

          handleImportRegData(parsed, {
            importSchedule: Boolean(parsed.meta.totalScheduleSlots > 0),
            replaceRegSchedule: true,
            importExams: Boolean(parsed.meta.totalExams > 0),
            importGrades: Boolean(parsed.meta.hasGrades || parsed.meta.totalEnrolledCourses > 0),
          });

          window.postMessage(
            {
              channel: BRIDGE_CHANNEL,
              source: 'app',
              type: 'ACK_SYNC_COMPLETE',
              timetableHash: parsed.meta.totalScheduleSlots > 0 ? (msg.payload?.timetable?.hash || null) : null,
              gradeHash: parsed.meta.hasGrades ? (msg.payload?.grade?.hash || null) : null,
            },
            window.location.origin
          );

          const parts = [];
          const isTh = langRef.current === 'th';
          if (parsed.meta.totalScheduleSlots > 0) {
            parts.push(isTh ? `ตารางเรียน ${parsed.meta.totalScheduleSlots} คาบ` : `${parsed.meta.totalScheduleSlots} classes`);
          }
          if (parsed.meta.totalExams > 0) {
            parts.push(isTh ? `วันสอบ ${parsed.meta.totalExams} รายการ` : `${parsed.meta.totalExams} exams`);
          }
          if (parsed.meta.hasGrades) {
            parts.push(isTh ? `เกรด ${parsed.meta.totalSemesters} เทอม` : `${parsed.meta.totalSemesters} semesters`);
          }
          if (parts.length > 0) {
            addToast(
              isTh
                ? `ซิงค์อัตโนมัติจาก KMUTNB Reg สำเร็จ: ${parts.join(', ')}`
                : `Auto-synced from KMUTNB Reg: ${parts.join(', ')}`,
              'success'
            );
          }
        } catch (err) {
          logger.warn('[Extension Bridge] Failed to parse KMUTNB Reg snapshot:', err?.message || err);
        }
      }
    };

    window.addEventListener('message', handleBridgeMessage);
    window.postMessage(
      {
        channel: BRIDGE_CHANNEL,
        source: 'app',
        type: 'PING_EXTENSION',
      },
      window.location.origin
    );

    return () => {
      cancelled = true;
      window.removeEventListener('message', handleBridgeMessage);
    };
  }, [hasWorkspaceSession, isLoggedIn, coursesRef, langRef, handleImportRegData, addToast]);

  return { extensionStatus, requestExtensionSync };
}
