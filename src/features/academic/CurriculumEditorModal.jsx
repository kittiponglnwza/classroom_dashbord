import { useState, useRef } from 'react';
import { SlidersHorizontal, Plus, Trash2, X } from 'lucide-react';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap';
import { CURRICULUM_PRESETS } from '../../utils/academicUtils';
import { CATEGORY_COLORS } from './academicHelpers';

export default function CurriculumEditorModal({ isOpen, curriculum, minGpax, isTh, onSave, onClose }) {
  const [categories, setCategories] = useState(() =>
    (curriculum || []).map((c) => ({ ...c }))
  );
  const [targetMinGpax, setTargetMinGpax] = useState(() => String(minGpax ?? 2.0));
  const dialogRef = useRef(null);

  useDialogFocusTrap(isOpen, dialogRef, { onClose });

  if (!isOpen) return null;

  const totalCredits = categories.reduce((sum, c) => sum + (Math.max(0, Number(c.requiredCredits) || 0)), 0);

  const handleApplyPreset = (preset) => {
    setCategories(preset.categories.map((c) => ({ ...c })));
    setTargetMinGpax(String(preset.minGpax));
  };

  const handleUpdateCat = (idx, field, val) => {
    setCategories((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: val } : item))
    );
  };

  const handleAddCat = () => {
    const id = `cat_${Date.now()}`;
    setCategories((prev) => [
      ...prev,
      {
        id,
        nameTh: 'หมวดวิชาใหม่',
        nameEn: 'New Category',
        requiredCredits: 6,
        color: CATEGORY_COLORS[prev.length % CATEGORY_COLORS.length],
      },
    ]);
  };

  const handleRemoveCat = (idx) => {
    if (categories.length <= 1) return;
    setCategories((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = categories
      .filter((c) => (c.nameTh || c.nameEn || '').trim())
      .map((c) => ({
        ...c,
        nameTh: (c.nameTh || c.nameEn).trim(),
        nameEn: (c.nameEn || c.nameTh).trim(),
        requiredCredits: Math.max(0, parseInt(c.requiredCredits, 10) || 0),
      }));
    const parsedMinGpax = Math.min(4.0, Math.max(1.0, parseFloat(targetMinGpax) || 2.0));
    onSave(cleaned, parsedMinGpax);
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isTh ? 'ตั้งค่าเกณฑ์จบหลักสูตร' : 'Edit Graduation Criteria'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-[var(--surface)] border border-[var(--border-strong)] rounded-2xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <div>
            <h2 className="text-base font-medium text-[var(--text-heading)] flex items-center gap-2">
              <SlidersHorizontal size={16} strokeWidth={1.5} className="text-[var(--primary-bright)]" />
              <span>{isTh ? 'ตั้งค่าเกณฑ์จบหลักสูตรของสาขา' : 'Customize Graduation Criteria'}</span>
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 font-mono tabular-nums">
              {isTh ? `หน่วยกิตรวมตามเกณฑ์ปัจจุบัน: ${totalCredits} หน่วยกิต` : `Total required credits: ${totalCredits} cr`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isTh ? 'ปิดหน้าต่างตั้งค่าเกณฑ์จบ' : 'Close graduation criteria modal'}
            className="w-11 h-11 sm:w-9 sm:h-9 -mr-2 sm:mr-0 flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              {isTh ? 'เลือกแม่แบบหลักสูตร มจพ.:' : 'KMUTNB Presets:'}
            </span>
            <div className="flex flex-wrap gap-2">
              {CURRICULUM_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="text-xs px-3 py-1.5 rounded-lg bg-[var(--app-bg)] border border-[var(--border)] hover:border-[var(--primary)] text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  {isTh ? preset.labelTh : preset.labelEn}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg px-3.5 py-2.5">
            <label htmlFor="min-gpax-input" className="text-xs font-medium text-[var(--text-primary)]">
              {isTh ? 'เกณฑ์ GPAX ขั้นต่ำจบการศึกษา' : 'Minimum Graduation GPAX'}
            </label>
            <input
              id="min-gpax-input"
              type="number"
              step="0.05"
              min="1.00"
              max="4.00"
              value={targetMinGpax}
              onChange={(e) => setTargetMinGpax(e.target.value)}
              className="w-24 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-2.5 py-1 text-xs text-right text-[var(--text-heading)] font-mono tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-primary)]">
                {isTh ? 'หมวดรายวิชา & หน่วยกิตที่ต้องผ่าน' : 'Curriculum Categories & Credits'}
              </span>
              <button
                type="button"
                onClick={handleAddCat}
                className="text-xs text-[var(--primary-bright)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} strokeWidth={1.5} />
                <span>{isTh ? 'เพิ่มหมวด' : 'Add Category'}</span>
              </button>
            </div>

            {categories.map((cat, idx) => (
              <div
                key={cat.id}
                className="flex items-center gap-2 bg-[var(--app-bg)] border border-[var(--border)] rounded-lg p-2.5"
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color || '#3B82F6' }} />
                <input
                  type="text"
                  value={isTh ? cat.nameTh : cat.nameEn}
                  onChange={(e) => handleUpdateCat(idx, isTh ? 'nameTh' : 'nameEn', e.target.value)}
                  className="flex-1 min-w-0 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-heading)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  placeholder={isTh ? 'ชื่อหมวดวิชา' : 'Category name'}
                />
                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="number"
                    min="0"
                    max="200"
                    value={cat.requiredCredits}
                    onChange={(e) => handleUpdateCat(idx, 'requiredCredits', e.target.value)}
                    aria-label="Required credits"
                    className="w-16 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-xs text-right text-[var(--text-heading)] font-mono tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  />
                  <span className="text-[11px] text-[var(--text-muted)]">{isTh ? 'นก.' : 'cr'}</span>
                </div>
                <button
                  type="button"
                  disabled={categories.length <= 1}
                  onClick={() => handleRemoveCat(idx)}
                  aria-label="Delete category"
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-400 disabled:opacity-30 cursor-pointer transition-colors"
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border)] bg-[var(--app-bg)] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer transition-colors"
          >
            {isTh ? 'ยกเลิก' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white cursor-pointer transition-colors"
          >
            {isTh ? 'บันทึกเกณฑ์หลักสูตร' : 'Save Criteria'}
          </button>
        </div>
      </form>
    </div>
  );
}
