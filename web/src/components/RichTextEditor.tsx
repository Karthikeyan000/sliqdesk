import { useRef, useState, type ChangeEvent } from 'react';
import { api, ApiError } from '../api';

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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    const next = `${value.slice(0, start)}${snippet}${value.slice(end)}`;
    onChange(next);
    window.requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const pos = start + snippet.length;
        el.setSelectionRange(pos, pos);
      }
    });
  };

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

  const handleFileChange = async (evt: ChangeEvent<HTMLInputElement>) => {
    const file = evt.target.files?.[0];
    evt.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const uploaded = await api.uploadImage(file);
      const alt = file.name.replace(/[\[\]]/g, '').trim() || 'image';
      const prefix = value.length > 0 && !value.endsWith('\n') ? '\n' : '';
      insertAtCursor(`${prefix}![${alt}](${uploaded.url})\n`);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Failed to upload image');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rich-editor">
      <div className="rich-toolbar" role="toolbar" aria-label="Formatting">
        <button
          type="button"
          className="rich-tool-btn"
          title="Bold"
          disabled={disabled || uploading}
          onClick={() => wrapSelection('**', '**', 'bold text')}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          className="rich-tool-btn"
          title="Italic"
          disabled={disabled || uploading}
          onClick={() => wrapSelection('*', '*', 'italic text')}
        >
          <em>I</em>
        </button>
        <button
          type="button"
          className="rich-tool-btn"
          title="Inline code"
          disabled={disabled || uploading}
          onClick={() => wrapSelection('`', '`', 'code')}
        >
          {'</>'}
        </button>
        <button
          type="button"
          className="rich-tool-btn"
          title="Bullet list"
          disabled={disabled || uploading}
          onClick={() => prefixLine('- ')}
        >
          • List
        </button>
        <button
          type="button"
          className="rich-tool-btn"
          title="Link"
          disabled={disabled || uploading}
          onClick={() => wrapSelection('[', '](https://example.com)', 'link text')}
        >
          Link
        </button>
        <button
          type="button"
          className="rich-tool-btn"
          title="Upload image (PNG, JPEG, WebP, GIF, max 2 MB)"
          disabled={disabled || uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploading ? 'Uploading...' : 'Image'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={(e) => void handleFileChange(e)}
        />
      </div>
      {uploadError && <div className="rich-upload-error">{uploadError}</div>}
      <textarea
        ref={textareaRef}
        required={required}
        disabled={disabled || uploading}
        value={value}
        placeholder={placeholder}
        style={{ minHeight }}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
