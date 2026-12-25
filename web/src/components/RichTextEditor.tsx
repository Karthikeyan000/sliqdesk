import { useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react';
import { api, ApiError } from '../api';
import { RichText } from './RichText';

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
  const [mode, setMode] = useState<'write' | 'preview'>('write');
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

  const uploadAndInsert = async (file: File) => {
    setUploadError(null);
    setUploading(true);
    try {
      const uploaded = await api.uploadImage(file);
      const rawName = file.name || 'pasted-image';
      const alt = rawName.replace(/[[\]]/g, '').trim() || 'image';
      const el = textareaRef.current;
      const cursor = el ? el.selectionStart : value.length;
      const before = value.slice(0, cursor);
      const after = value.slice(cursor);
      const prefix = before.length > 0 && !before.endsWith('\n') ? '\n' : '';
      const suffix = after.length > 0 && !after.startsWith('\n') ? '\n' : '\n';
      insertAtCursor(`${prefix}![${alt}](${uploaded.url})${suffix}`);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Failed to upload image');
    } finally {
      setUploading(false);
    }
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
    setMode('write');
    await uploadAndInsert(file);
  };

  const handlePaste = async (evt: ClipboardEvent<HTMLTextAreaElement>) => {
    if (disabled || uploading) return;
    const items = Array.from(evt.clipboardData.items);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (!imageItem) return;

    const file = imageItem.getAsFile();
    if (!file) return;

    evt.preventDefault();
    await uploadAndInsert(file);
  };

  return (
    <div className="rich-editor">
      <div className="rich-toolbar" role="toolbar" aria-label="Formatting">
        <div className="rich-toolbar-group">
          <button
            type="button"
            className="rich-tool-btn"
            title="Bold"
            disabled={disabled || uploading || mode === 'preview'}
            onClick={() => wrapSelection('**', '**', 'bold text')}
          >
            <strong>B</strong>
          </button>
          <button
            type="button"
            className="rich-tool-btn"
            title="Italic"
            disabled={disabled || uploading || mode === 'preview'}
            onClick={() => wrapSelection('*', '*', 'italic text')}
          >
            <em>I</em>
          </button>
          <button
            type="button"
            className="rich-tool-btn"
            title="Inline code"
            disabled={disabled || uploading || mode === 'preview'}
            onClick={() => wrapSelection('`', '`', 'code')}
          >
            {'</>'}
          </button>
          <button
            type="button"
            className="rich-tool-btn"
            title="Bullet list"
            disabled={disabled || uploading || mode === 'preview'}
            onClick={() => prefixLine('- ')}
          >
            • List
          </button>
          <button
            type="button"
            className="rich-tool-btn"
            title="Link"
            disabled={disabled || uploading || mode === 'preview'}
            onClick={() => wrapSelection('[', '](https://example.com)', 'link text')}
          >
            Link
          </button>
          <button
            type="button"
            className="rich-tool-btn"
            title="Upload or paste image (PNG, JPEG, WebP, GIF, max 2 MB)"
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

        <div className="rich-toolbar-group">
          <button
            type="button"
            className={`rich-tool-btn ${mode === 'write' ? 'active' : ''}`}
            onClick={() => setMode('write')}
          >
            Write
          </button>
          <button
            type="button"
            className={`rich-tool-btn ${mode === 'preview' ? 'active' : ''}`}
            onClick={() => setMode('preview')}
          >
            Preview
          </button>
        </div>
      </div>

      {uploadError && <div className="rich-upload-error">{uploadError}</div>}

      {mode === 'write' ? (
        <textarea
          ref={textareaRef}
          required={required}
          disabled={disabled || uploading}
          value={value}
          placeholder={placeholder ?? 'Write text or paste an image...'}
          style={{ minHeight }}
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => void handlePaste(e)}
        />
      ) : (
        <div className="rich-preview" style={{ minHeight }}>
          {value.trim() ? (
            <RichText text={value} />
          ) : (
            <span className="muted">Nothing to preview yet.</span>
          )}
        </div>
      )}
    </div>
  );
}
