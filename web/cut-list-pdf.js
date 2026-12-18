import { parseCutList } from './cut-list.js';

export async function readCutListPDF(file, signal, progress) {
  if (file.size > 28 * 1024 * 1024) throw new Error('This PDF exceeds the 28 MB import limit.');
  const pdf = await import('./vendor/pdf/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf/pdf.worker.min.mjs', import.meta.url).href;
  const data = new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  const task = pdf.getDocument({
    data, useWasm: false, useSystemFonts: false, disableFontFace: true, isEvalSupported: false,
  });
  const locked = new Promise((_, reject) => {
    task.onPassword = () => reject(new Error('Open the cut list as an unlocked PDF.'));
  });
  let closing;
  const cancel = () => { closing ??= task.destroy().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const document = await Promise.race([task.promise, locked]);
    const pages = [];
    for (let index = 1; index <= document.numPages; index++) {
      signal.throwIfAborted();
      progress('Reading cut list page ' + index + ' of ' + document.numPages + '…');
      const page = await document.getPage(index);
      const content = await page.getTextContent();
      pages.push(content.items.filter(item => typeof item.str === 'string' && item.str.trim())
        .map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5] })));
      page.cleanup();
    }
    signal.throwIfAborted();
    return parseCutList(pages, file.name);
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    await closing;
  }
}
