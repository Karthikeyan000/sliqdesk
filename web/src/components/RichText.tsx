import { Fragment, type ReactNode } from 'react';

function isSafeLinkUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeImageUrl(url: string): boolean {
  if (/^\/api\/uploads\/[0-9a-f-]{36}$/i.test(url)) {
    return true;
  }
  return isSafeLinkUrl(url);
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(!\[[^\]]*\]\([^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${partIdx++}`;

    if (token.startsWith('![')) {
      const imgMatch = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(token);
      if (imgMatch && imgMatch[2] && isSafeImageUrl(imgMatch[2])) {
        nodes.push(
          <a key={key} href={imgMatch[2]} target="_blank" rel="noopener noreferrer">
            <img src={imgMatch[2]} alt={imgMatch[1] || 'Attachment'} className="rich-image" />
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={key} className="rich-inline-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
      if (linkMatch && linkMatch[1] && linkMatch[2] && isSafeLinkUrl(linkMatch[2])) {
        nodes.push(
          <a key={key} href={linkMatch[2]} target="_blank" rel="noopener noreferrer">
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function RichText({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let blockIdx = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const items = listItems;
    listItems = [];
    blocks.push(
      <ul key={`ul-${blockIdx++}`} className="rich-list">
        {items.map((item, idx) => (
          <li key={idx}>{renderInline(item, `li-${blockIdx}-${idx}`)}</li>
        ))}
      </ul>,
    );
  };

  for (const line of lines) {
    const bulletMatch = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bulletMatch && bulletMatch[1] !== undefined) {
      listItems.push(bulletMatch[1]);
      continue;
    }

    flushList();
    if (line.trim() === '') {
      blocks.push(<div key={`br-${blockIdx++}`} className="rich-spacer" />);
    } else {
      blocks.push(
        <Fragment key={`p-${blockIdx++}`}>
          <div className="rich-line">{renderInline(line, `ln-${blockIdx}`)}</div>
        </Fragment>,
      );
    }
  }

  flushList();
  return <div className="rich-content">{blocks}</div>;
}
