# Bundled sketch recognition

These browser assets run OCR offline with English and Bengali text models. The WebAssembly build uses the baseline LSTM core for browser compatibility. Files are copied from the following upstream distributions.

| npm distribution | Files used | Tarball integrity (SHA-512) |
| --- | --- | --- |
| [tesseract.js 7.0.0](https://www.npmjs.com/package/tesseract.js/v/7.0.0) | `dist/tesseract.esm.min.js`, `dist/worker.min.js`, license and notices | `exPBkd+z+wM1BuMkx/Bjv43OeLBxhL5kKWsz/9JY+DXcXdiBjiAch0V49QR3oAJqCaL5qURE0vx9Eo+G5YE7mA==` |
| [tesseract.js-core 7.0.0](https://www.npmjs.com/package/tesseract.js-core/v/7.0.0) | `tesseract-core-lstm.wasm.js`, license | `WnNH518NzmbSq9zgTPeoF8c+xmilS8rFIl1YKbk/ptuuc7p6cLNELNuPAzcmsYw450ca6bLa8j3t0VAtq435Vw==` |
| [@tesseract.js-data/eng 1.0.0](https://www.npmjs.com/package/@tesseract.js-data/eng/v/1.0.0) | `4.0.0_best_int/eng.traineddata.gz` | `mbTumm6KQPUHyzTPQaF3ObXYnx0SqqfV2nabqFVQBwD6Kl7PhGSLSzOlfFTWy0P3BjghaSKA2W9GB19Jk+ZcTg==` |
| [@tesseract.js-data/ben 1.0.0](https://www.npmjs.com/package/@tesseract.js-data/ben/v/1.0.0) | `4.0.0_best_int/ben.traineddata.gz` | `KFbl8YlVGZnhlJmlM45j1Cndek8QCGMwXu8JNtE8c4oDgKCy8c1PviIWC5ih5hBGjMPHi6yBaR+Gr0FRda/pIg==` |

The language models are based on [Tesseract tessdata_best](https://github.com/tesseract-ocr/tessdata_best). Original notices and the model license are included in this directory.
