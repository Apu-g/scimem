/** `scimem-<project>.md` — the name the chat shows for an attached context. */
export function contextFilename(projectName: string, kind?: 'compressed'|'full'): string {
  const slug = projectName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `scimem-${slug || 'project'}${kind==='full'?'-full-project-readme':kind==='compressed'?'-compressed-handoff':''}.md`;
}

/**
 * Fills the drag with the context three ways: plain text for editors that only
 * read text, HTML for rich editors, and a real .md file so ChatGPT / Claude /
 * Gemini attach it instead of pasting a wall of text. DownloadURL is the one
 * Chrome serialises to a real file when the drag leaves this document (the side
 * panel is its own document), so drop targets that only look at files still get
 * one; if neither file path is supported, the text drop is still there.
 */
export function setContextDragData(dt: DataTransfer, text: string, projectName: string, kind?: 'compressed'|'full'): void {
  const filename = contextFilename(projectName, kind);

  try {
    dt.items.add(new File([text], filename, { type: 'text/markdown' }));
  } catch {
    // text/plain still drops; a failed file item must not cancel the drag.
  }

  dt.setData('text/plain', text);
  dt.setData(
    'text/html',
    `<pre>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>`,
  );
  dt.setData(
    'DownloadURL',
    `text/markdown:${filename}:data:text/markdown;charset=utf-8,${encodeURIComponent(text)}`,
  );
  dt.effectAllowed = 'copy';
}
