const assets = new URL('./vendor/ocr/', import.meta.url);

function linesFromBlocks(blocks) {
  const lines = (blocks ?? []).flatMap(block =>
    block.paragraphs.flatMap(paragraph => paragraph.lines));
  return lines.map(line => {
    const words = line.words
      .filter(word => word.text.trim())
      .map(word => ({ text: word.text.trim(), box: toBox(word.bbox) }));
    return {
      text: words.map(word => word.text).join(' '),
      confidence: Math.round(line.confidence),
      box: toBox(line.bbox),
      words,
    };
  }).filter(line => line.text).sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
}

function toBox({ x0, y0, x1, y1 }) {
  return [x0, y0, x1, y1];
}

async function waitFor(operation, signal, workerFailure, message) {
  let timer;
  let cancel;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), 30000);
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
  });
  try {
    return await Promise.race([operation, limit, workerFailure]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}

export async function withScanner(signal, scan, language = 'eng') {
  if (typeof WebAssembly !== 'object' || typeof Worker !== 'function') {
    throw new Error('Open the app in a current version of Edge, Chrome or Firefox to scan sketches.');
  }

  let worker;
  let closed = false;
  let workerFailed;
  const workerFailure = new Promise((_, reject) => {
    workerFailed = () => reject(new Error('The scan could not finish. Try a smaller cabinet area.'));
  });
  try {
    const start = async () => {
      const response = await fetch('/api/status', { signal });
      if (!response.ok || !(await response.json()).ocrAvailable) {
        throw new Error('The bundled writing scanner is unavailable. Reinstall the current Windows installer and restart the app.');
      }
      const { default: tesseract } = await import('./vendor/ocr/tesseract.esm.min.js');
      signal.throwIfAborted();
      const ready = await tesseract.createWorker(language === 'eng+ben' ? 'eng+ben' : 'eng', 1, {
        workerPath: new URL('worker.min.js', assets).href,
        corePath: new URL('tesseract-core-lstm.wasm.js', assets).href,
        langPath: assets.href,
        workerBlobURL: false,
        cacheMethod: 'none',
        errorHandler: workerFailed,
      });
      if (closed) await ready.terminate();
      else worker = ready;
    };

    await waitFor(start(), signal, workerFailure, 'The scanner took too long to start. Try again.');
    return await scan(async (canvas, pageMode = '11', deskew = false) => {
      signal.throwIfAborted();
      const result = await waitFor(worker.recognize(canvas, {
        tessedit_pageseg_mode: pageMode,
        rotateAuto: deskew,
      }, { blocks: true }), signal, workerFailure, 'Scanning timed out. Try a smaller cabinet area.');
      return linesFromBlocks(result.data.blocks);
    });
  } finally {
    closed = true;
    await worker?.terminate();
  }
}
