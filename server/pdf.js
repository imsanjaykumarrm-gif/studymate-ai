import path from "node:path";
import { InvalidPDFException, PDFParse, PasswordException } from "pdf-parse";

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

export class PdfValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "PdfValidationError";
    this.statusCode = statusCode;
  }
}

export function sanitizeFileName(rawName) {
  const base = path.basename(String(rawName || "document.pdf"));
  const cleaned = base.replace(/[\r\n\0-\x1f\x7f<>:"/\\|?*]/g, "_").trim();
  return cleaned.slice(0, 180) || "document.pdf";
}

export function hasPdfMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) return false;
  // Standard PDF header starts with %PDF-
  return buffer.subarray(0, 5).toString("latin1") === "%PDF-";
}

export async function extractPdfText(buffer) {
  if (!hasPdfMagicBytes(buffer)) {
    throw new PdfValidationError(
      "The uploaded file does not appear to be a valid PDF. Please upload a real PDF document.",
      400,
    );
  }

  let parser;
  try {
    parser = new PDFParse({ data: buffer });
    const result = await parser.getText();
    const rawText = typeof result?.text === "string" ? result.text : "";
    const normalized = rawText
      .replace(/\r\n/g, "\n")
      .replace(/\u0000/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    // pdf-parse v2 can include page separator markers like "-- 1 of 1 --" even on blank/scanned PDFs
    const stripped = normalized
      .replace(/^--\s*\d+\s+of\s+\d+\s*--$/gm, "")
      .trim();

    if (stripped.length === 0) {
      throw new PdfValidationError(
        "This PDF has no readable text. It may be a scanned image or an empty PDF. Please upload a text-based PDF.",
        422,
      );
    }

    const pageCount =
      typeof result?.total === "number" && result.total > 0 ? result.total : 1;

    return {
      text: stripped,
      pageCount,
      charCount: stripped.length,
    };
  } catch (error) {
    if (error instanceof PdfValidationError) throw error;
    if (error instanceof PasswordException || error?.name === "PasswordException") {
      throw new PdfValidationError(
        "This PDF is password-protected. Please remove the password and upload it again.",
        422,
      );
    }
    if (error instanceof InvalidPDFException || error?.name === "InvalidPDFException") {
      throw new PdfValidationError(
        "This PDF file appears to be corrupted or invalid. Please try another PDF.",
        400,
      );
    }
    throw new PdfValidationError(
      "Could not extract text from this PDF. Please make sure it is a valid, unencrypted, text-based PDF.",
      422,
    );
  } finally {
    if (parser && typeof parser.destroy === "function") {
      await parser.destroy().catch(() => {});
    }
  }
}
