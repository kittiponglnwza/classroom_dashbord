export function AssistantAvatar({ size = 'md', showStatus = false }) {
  const dimClass =
    size === 'lg'
      ? 'w-14 h-14'
      : size === 'sm'
        ? 'w-7 h-7'
        : 'w-9 h-9';
  const imgClass =
    size === 'lg'
      ? 'w-8 h-8'
      : size === 'sm'
        ? 'w-4 h-4'
        : 'w-5 h-5';

  return (
    <div className={`relative ${dimClass} rounded-full bg-[var(--surface-elevated)] border border-[var(--border-strong)] flex items-center justify-center shrink-0 select-none`}>
      <img src="/Logo.svg" alt="Study Assistant" className={`${imgClass} rounded select-none`} />
      {showStatus && (
        <span
          className={`absolute bottom-0 right-0 ${
            size === 'lg' ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'
          } rounded-full bg-[#31A24C] ring-2 ring-[#12151E]`}
        />
      )}
    </div>
  );
}

function renderInlineSegments(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-medium text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded-md bg-black/30 border border-white/10 font-mono text-[11.5px] text-[#7CC4FA] break-words [overflow-wrap:anywhere]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-[#D6DCE8]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

export function FormattedAssistantReply({ content }) {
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
    <div className="space-y-2 text-[13.5px] leading-[1.48] text-[#EEF0F5] min-w-0 break-words [overflow-wrap:anywhere]">
      {blocks.map((block) => {
        if (block.type === 'heading') {
          return (
            <h4 key={block.key} className="text-[13.5px] font-medium text-white pt-0.5 break-words">
              {renderInlineSegments(block.text)}
            </h4>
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
                <li key={i} className="break-words [overflow-wrap:anywhere]">{renderInlineSegments(item)}</li>
              ))}
            </ListTag>
          );
        }
        return <p key={block.key} className="break-words [overflow-wrap:anywhere]">{renderInlineSegments(block.text)}</p>;
      })}
    </div>
  );
}
