import { Check } from 'lucide-react';

function renderInlineMarkdown(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-medium text-[var(--text-heading)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-[var(--app-bg)] border border-[var(--border)] font-mono text-[11.5px] text-[var(--primary-bright)] break-words"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <span key={idx} className="text-[var(--text-secondary)]">
          {part.slice(1, -1)}
        </span>
      );
    }
    return part;
  });
}

/**
 * Renders structured Markdown notes (headings, inline bold/code, lists, and interactive checklists).
 */
export default function NoteMarkdownBody({ content, onToggleCheckbox = null, compact = false }) {
  const lines = String(content || '').split(/\r?\n/);
  const blocks = [];
  let currentList = null;

  const flushList = () => {
    if (!currentList) return;
    blocks.push(currentList);
    currentList = null;
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      return;
    }

    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushList();
      blocks.push({ type: 'heading', key: `h-${index}`, text: headingMatch[1] });
      return;
    }

    const checklistMatch = trimmed.match(/^[-*•]\s+\[([ xX])\]\s*(.*)$/);
    if (checklistMatch) {
      if (!currentList || currentList.listType !== 'checklist') {
        flushList();
        currentList = { type: 'list', listType: 'checklist', key: `chk-${index}`, items: [] };
      }
      currentList.items.push({
        lineIndex: index,
        checked: checklistMatch[1].toLowerCase() === 'x',
        text: checklistMatch[2] || ''
      });
      return;
    }

    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!currentList || currentList.listType !== 'ul') {
        flushList();
        currentList = { type: 'list', listType: 'ul', key: `ul-${index}`, items: [] };
      }
      currentList.items.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
    if (orderedMatch) {
      if (!currentList || currentList.listType !== 'ol') {
        flushList();
        currentList = { type: 'list', listType: 'ol', key: `ol-${index}`, items: [] };
      }
      currentList.items.push(orderedMatch[2]);
      return;
    }

    flushList();
    blocks.push({ type: 'p', key: `p-${index}`, text: trimmed });
  });

  flushList();

  return (
    <div
      className={`${compact ? 'space-y-1.5 text-[12.5px]' : 'space-y-2 text-[13px]'} leading-relaxed text-[var(--text-primary)] min-w-0 break-words [overflow-wrap:anywhere]`}
    >
      {blocks.map((block) => {
        if (block.type === 'heading') {
          return (
            <h5 key={block.key} className="text-[13.5px] font-medium text-[var(--text-heading)] pt-1">
              {renderInlineMarkdown(block.text)}
            </h5>
          );
        }

        if (block.type === 'list' && block.listType === 'checklist') {
          return (
            <ul key={block.key} className="space-y-1.5">
              {block.items.map((item) => {
                const interactive = typeof onToggleCheckbox === 'function';
                return (
                  <li key={item.lineIndex} className="flex items-start gap-2">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={item.checked}
                      disabled={!interactive}
                      onClick={() => interactive && onToggleCheckbox(item.lineIndex)}
                      className={`mt-0.5 w-4 h-4 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors ${
                        item.checked
                          ? 'bg-[var(--primary)] border-[var(--primary)] text-white'
                          : 'bg-[var(--app-bg)] border-[var(--border-strong)] hover:border-[var(--primary-bright)]'
                      } ${interactive ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                    >
                      {item.checked && <Check size={11} strokeWidth={2.2} />}
                    </button>
                    <span
                      className={
                        item.checked
                          ? 'line-through text-[var(--text-muted)]'
                          : 'text-[var(--text-primary)]'
                      }
                    >
                      {renderInlineMarkdown(item.text)}
                    </span>
                  </li>
                );
              })}
            </ul>
          );
        }

        if (block.type === 'list') {
          const ListTag = block.listType === 'ol' ? 'ol' : 'ul';
          const listClass =
            block.listType === 'ol'
              ? 'list-decimal pl-4 space-y-1 marker:text-[var(--text-muted)] marker:font-mono'
              : 'list-disc pl-4 space-y-1 marker:text-[var(--text-muted)]';
          return (
            <ListTag key={block.key} className={listClass}>
              {block.items.map((item, i) => (
                <li key={i}>{renderInlineMarkdown(item)}</li>
              ))}
            </ListTag>
          );
        }

        return <p key={block.key}>{renderInlineMarkdown(block.text)}</p>;
      })}
    </div>
  );
}
