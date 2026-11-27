import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";
import { fileURLToPath } from "node:url";
export function extractText(name, buffer) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { name, buffer },
      resourceLimits: { maxOldGenerationSizeMb: 192 },
    });
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error("A extracção excedeu o tempo disponível."));
    }, 20000);
    worker.once("message", (message) => {
      clearTimeout(timer);
      worker.terminate();
      message.error
        ? reject(new Error(message.error, { cause: message.cause }))
        : resolve(message.text);
    });
    worker.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    worker.once("exit", (code) => {
      clearTimeout(timer);
      if (code) reject(new Error("Não foi possível extrair texto."));
    });
  });
}
if (!isMainThread) {
  try {
    const buffer = Buffer.from(workerData.buffer);
    let text = "";
    if (/\.pdf$/i.test(workerData.name)) {
      const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const fontPath = fileURLToPath(
        new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url),
      ).replaceAll("\\", "/");
      const task = getDocument({
        data: new Uint8Array(buffer),
        isEvalSupported: false,
        useSystemFonts: false,
        standardFontDataUrl: fontPath,
      });
      const doc = await task.promise;
      if (doc.numPages > 200)
        throw new Error("Máximo de 200 páginas para extracção.");
      for (let page = 1; page <= doc.numPages; page++) {
        const content = await (await doc.getPage(page)).getTextContent();
        text += content.items.map((item) => item.str || "").join(" ") + "\n";
      }
      await task.destroy();
    } else if (/\.docx$/i.test(workerData.name)) {
      const mammoth = await import("mammoth");
      text = (await mammoth.default.extractRawText({ buffer })).value;
    } else {
      text = buffer.toString("utf8");
    }
    parentPort.postMessage({ text: text.slice(0, 300000).trim() });
  } catch (error) {
    parentPort.postMessage({
      error:
        "Não foi possível extrair texto deste ficheiro. Pode adicionar uma transcrição.",
      cause: error.message,
    });
  }
}
