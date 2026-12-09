'use client';

import { useState } from 'react';

export function CopyCode({ code, title }: { code: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return <div className="code-box">
    <div className="code-head"><span className="code-dots" aria-hidden="true"><i/><i/><i/></span><span>{title ?? 'terminal'}</span><button className="copy-button" onClick={copy} type="button" aria-label={copied ? 'Copied' : 'Copy command'}>{copied ? 'Copied ✓' : 'Copy'}</button></div>
    <pre><code>{code}</code></pre>
  </div>;
}
