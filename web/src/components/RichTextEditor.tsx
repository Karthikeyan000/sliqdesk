import { useRef } from 'react';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  minHeight?: number;
}

export function RichTextEditor({
  value,
  onChange,
  placeholder,
  required = false,
  disabled = false,
  minHeight = 96,
}: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const wrapSelection = (before: string, after: string, fallback: string) => {
    const el = textareaRef.current;
    if (!el || disabled) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || fallback;
    const next = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const prefixLine = (prefix: string) => {
    const el = textareaRef.current;
    if (!el || disabled) return;
    const start = el.selectionStart;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const next = `${value.slice(0, lineStart)}${prefix}${value.slice(lineStart)}`;
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length);
    });
  };

  return (
    <div className="rich-editor">
      <div className="rich-toolbar" role="toolbar" aria-label="Formatting">
        <button
          type="button"
          className="rich-tool-btn"
          title="Bold"
          disabled={disabled}
          onClick={() => wrapSelection('**', '**', 'bold text')}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          className="rich-tool-btn"
          title="Italic"
          disabled={disabled}
          onClick={() => wrapSelection('*', '*', 'italic text')}
        >
          <em>I</em>
        </button>
        <button
          type="button"
          className="rich-tool-btn"
          title="Inline code"
          disabled={disabled}
          onClick={() => wrapSelection('`', '`', 'code')}
        >
          {'</>'}
        </button>
        <button
          type="button"
          className="rich-tool-btn"
          title="Bullet list"
          disabled={disabled}
          onClick={() => prefixLine('- ')}
        >
          • List
        </button>
        <button
          type="button"
          className="rich-tool-btn"
          title="Link"
          disabled={disabled}
          onClick={() => wrapSelection('[', '](https://example.com)', 'link text')}
        >
          Link
        </button>
      </div>
      <textarea
        ref={textareaRef}
        required={required}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        style={{ minHeight }}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
