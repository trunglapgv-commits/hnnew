import path from 'path';
import zlib from 'zlib';
import AdmZip from 'adm-zip';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { createExtractorFromData } from 'node-unrar-js';
import type {
  AiDocumentAnalysisResult,
  AnnouncementCategory,
  ArchiveEntrySummary,
} from '../types/school';
import { formatStructuredNotification } from '../utils/schoolLogic';

export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024; // 20MB max document upload
const MAX_ARCHIVE_FILES = 25;
const MAX_ARCHIVE_ENTRY_BYTES = 10 * 1024 * 1024; // 10MB per inner file
const MAX_ARCHIVE_TOTAL_BYTES = 30 * 1024 * 1024; // 30MB zip-bomb guard
const MAX_EXTRACTED_CHARS = 18000;

export type MultimodalBlock =
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string };

export interface DocumentExtractionOutcome {
  ok: boolean;
  error?: string;
  extractedText: string;
  multimodalBlock: MultimodalBlock | null;
  archiveEntries?: ArchiveEntrySummary[];
  detectedFormat: string;
}

const SUPPORTED_INNER_EXTS = new Set([
  '.pdf',
  '.docx',
  '.doc',
  '.xlsx',
  '.xls',
  '.csv',
  '.pptx',
  '.ppt',
  '.txt',
  '.md',
  '.rtf',
  '.html',
  '.htm',
  '.xml',
  '.json',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
]);

export const ALLOWED_DOCUMENT_EXTS = new Set([
  ...SUPPORTED_INNER_EXTS,
  '.zip',
  '.rar',
  '.7z',
  '.odt',
  '.ods',
  '.odp',
]);

function isSafeArchiveEntryPath(entryName: string): boolean {
  if (!entryName || entryName.includes('\0')) return false;
  const normalized = entryName.replace(/\\/g, '/');
  if (normalized.startsWith('/') || normalized.startsWith('../') || normalized.includes('/../')) {
    return false;
  }
  if (normalized.includes('__MACOSX/') || path.basename(normalized).startsWith('._')) {
    return false;
  }
  return true;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractPptxText(buf: Buffer): string {
  const zip = new AdmZip(buf);
  const slideEntries = zip
    .getEntries()
    .filter((e) => /^ppt\/slides\/slide\d+\.xml$/i.test(e.entryName))
    .sort((a, b) => {
      const na = Number(/slide(\d+)\.xml/i.exec(a.entryName)?.[1] || 0);
      const nb = Number(/slide(\d+)\.xml/i.exec(b.entryName)?.[1] || 0);
      return na - nb;
    });

  const slides: string[] = [];
  for (const entry of slideEntries.slice(0, 60)) {
    const xml = entry.getData().toString('utf8');
    const paragraphs: string[] = [];
    const pMatches = xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) || [];
    for (const pXml of pMatches) {
      const texts = Array.from(pXml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
        decodeXmlEntities(m[1])
      );
      const line = texts.join('').trim();
      if (line) paragraphs.push(line);
    }
    if (paragraphs.length > 0) {
      const slideNum = /slide(\d+)\.xml/i.exec(entry.entryName)?.[1] || '';
      slides.push(`--- Slide ${slideNum} ---\n${paragraphs.join('\n')}`);
    }
  }
  return slides.join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
}

function extractOpenDocumentXmlText(buf: Buffer): string {
  try {
    const zip = new AdmZip(buf);
    const contentEntry = zip.getEntry('content.xml');
    if (!contentEntry) return '';
    const xml = contentEntry.getData().toString('utf8');
    return decodeXmlEntities(
      xml
        .replace(/<text:line-break\s*\/>/g, '\n')
        .replace(/<\/text:p>/g, '\n')
        .replace(/<[^>]+>/g, ' ')
    )
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, MAX_EXTRACTED_CHARS);
  } catch {
    return '';
  }
}

/**
 * Safe legacy binary Office (.doc / .ppt) printable-text extractor.
 * Never returns raw binary garbage — extracts only coherent readable runs.
 */
function extractLegacyBinaryOfficeText(buf: Buffer): string {
  const chunks: string[] = [];
  // Scan UTF-16LE runs (Word/PowerPoint legacy format stores Vietnamese Unicode in UTF-16LE)
  const utf16 = buf.toString('utf16le');
  const unicodeMatches =
    utf16.match(/[\p{L}\p{N}\s.,;:!?/()\-–—"'%:@]{12,}/gu) || [];
  for (const run of unicodeMatches) {
    const cleaned = run.replace(/\s+/g, ' ').trim();
    if (cleaned.length >= 12 && !/^[A-Za-z0-9_]+$/.test(cleaned)) {
      chunks.push(cleaned);
    }
  }
  if (chunks.length < 3) {
    // Also check UTF-8 / ASCII runs
    const utf8 = buf.toString('utf8');
    const asciiMatches = utf8.match(/[A-Za-z0-9À-ỹ\s.,;:!?/()\-–—"'%]{16,}/g) || [];
    for (const run of asciiMatches) {
      const cleaned = run.replace(/\s+/g, ' ').trim();
      if (cleaned.length >= 16) chunks.push(cleaned);
    }
  }
  const unique = Array.from(new Set(chunks));
  return unique.join('\n').slice(0, MAX_EXTRACTED_CHARS);
}

function extractRtfText(raw: string): string {
  return raw
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\'[0-9a-fA-F]{2}/g, ' ')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

/**
 * Lightweight local PDF text extractor (zero extra dependency) for digital text-based PDFs.
 * Scanned/image PDFs return '' so the pipeline seamlessly delegates OCR to Gemini API when configured.
 */
function extractBasicPdfText(buf: Buffer): string {
  const chunks: string[] = [];
  const latin = buf.toString('latin1');
  const collectTextOps = (content: string) => {
    const tjMatches = content.match(/\((?:\\.|[^\\()])*\)\s*Tj/g) || [];
    for (const m of tjMatches) {
      const inner = m.replace(/\)\s*Tj$/, '').slice(1);
      const txt = decodePdfLiteralString(inner).trim();
      if (txt) chunks.push(txt);
    }
    const tjArrMatches = content.match(/\[(?:[^\]]*)\]\s*TJ/g) || [];
    for (const m of tjArrMatches) {
      const parts = m.match(/\((?:\\.|[^\\()])*\)/g) || [];
      const joined = parts.map((p) => decodePdfLiteralString(p.slice(1, -1))).join('');
      if (joined.trim()) chunks.push(joined.trim());
    }
  };

  collectTextOps(latin);

  // Also attempt FlateDecode stream inflation for compressed text PDFs
  let offset = 0;
  let streamsChecked = 0;
  while (streamsChecked < 40) {
    const startIdx = buf.indexOf(Buffer.from('stream'), offset);
    if (startIdx === -1) break;
    let dataStart = startIdx + 6;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buf[dataStart] === 0x0a) dataStart += 1;
    const endIdx = buf.indexOf(Buffer.from('endstream'), dataStart);
    if (endIdx === -1) break;
    offset = endIdx + 9;
    streamsChecked++;
    const slice = buf.subarray(dataStart, endIdx);
    if (slice.length > 0 && slice.length < 2 * 1024 * 1024) {
      try {
        const inflated = zlib.inflateSync(slice).toString('latin1');
        collectTextOps(inflated);
      } catch {
        // Non-FlateDecode or binary image stream — skip safely
      }
    }
  }

  const combined = chunks
    .join(' ')
    .replace(/[^\x20-\x7E\nÀ-ỹ]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return combined.length >= 20 ? combined.slice(0, MAX_EXTRACTED_CHARS) : '';
}

function extractHtmlText(raw: string): string {
  return decodeXmlEntities(
    raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<\/(p|div|li|tr|h[1-6]|br)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function extractSingleSupportedBuffer(
  buf: Buffer,
  fileName: string,
  mimeType = ''
): Promise<{ text: string; multimodal: MultimodalBlock | null; format: string }> {
  const ext = path.extname(fileName).toLowerCase();
  const safeMime = mimeType.toLowerCase();

  if (ext === '.docx' || safeMime.includes('wordprocessingml')) {
    const result = await mammoth.extractRawText({ buffer: buf });
    return { text: (result.value || '').trim().slice(0, MAX_EXTRACTED_CHARS), multimodal: null, format: 'DOCX' };
  }

  if (ext === '.doc' || safeMime === 'application/msword') {
    // Check if the .doc file is actually a ZIP/DOCX renamed as .doc
    if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b) {
      try {
        const result = await mammoth.extractRawText({ buffer: buf });
        if (result.value?.trim()) {
          return { text: result.value.trim().slice(0, MAX_EXTRACTED_CHARS), multimodal: null, format: 'DOC (DOCX)' };
        }
      } catch {
        // Fallback to legacy extractor
      }
    }
    return { text: extractLegacyBinaryOfficeText(buf), multimodal: null, format: 'DOC' };
  }

  if (
    ext === '.xlsx' ||
    ext === '.xls' ||
    ext === '.csv' ||
    safeMime.includes('spreadsheetml') ||
    safeMime.includes('ms-excel')
  ) {
    const workbook = XLSX.read(buf, { type: 'buffer' });
    const sheets = workbook.SheetNames.slice(0, 6).map((name) => {
      const csv = XLSX.utils.sheet_to_csv(workbook.Sheets[name]);
      return `--- Trang tính: ${name} ---\n${csv}`;
    });
    return {
      text: sheets.join('\n').slice(0, MAX_EXTRACTED_CHARS),
      multimodal: null,
      format: ext.replace('.', '').toUpperCase() || 'EXCEL',
    };
  }

  if (ext === '.pptx' || safeMime.includes('presentationml')) {
    return { text: extractPptxText(buf), multimodal: null, format: 'PPTX' };
  }

  if (ext === '.ppt' || safeMime === 'application/vnd.ms-powerpoint') {
    if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b) {
      try {
        const pptxText = extractPptxText(buf);
        if (pptxText) return { text: pptxText, multimodal: null, format: 'PPT (PPTX)' };
      } catch {
        // Fallback
      }
    }
    return { text: extractLegacyBinaryOfficeText(buf), multimodal: null, format: 'PPT' };
  }

  if (ext === '.odt' || ext === '.ods' || ext === '.odp') {
    return { text: extractOpenDocumentXmlText(buf), multimodal: null, format: ext.replace('.', '').toUpperCase() };
  }

  if (ext === '.pdf' || safeMime === 'application/pdf') {
    const localPdfText = extractBasicPdfText(buf);
    return {
      text: localPdfText,
      multimodal: {
        type: 'document',
        mime_type: 'application/pdf',
        data: buf.toString('base64'),
      },
      format: localPdfText ? 'PDF (TEXT)' : 'PDF (SCAN)',
    };
  }

  if (
    ext === '.png' ||
    ext === '.jpg' ||
    ext === '.jpeg' ||
    ext === '.webp' ||
    safeMime.startsWith('image/')
  ) {
    const resolvedMime =
      ext === '.png' || safeMime === 'image/png'
        ? 'image/png'
        : ext === '.webp' || safeMime === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
    return {
      text: '',
      multimodal: {
        type: 'image',
        mime_type: resolvedMime,
        data: buf.toString('base64'),
      },
      format: ext.replace('.', '').toUpperCase() || 'IMAGE',
    };
  }

  if (ext === '.rtf') {
    return {
      text: extractRtfText(buf.toString('utf8')).slice(0, MAX_EXTRACTED_CHARS),
      multimodal: null,
      format: 'RTF',
    };
  }

  if (ext === '.html' || ext === '.htm' || ext === '.xml') {
    return {
      text: extractHtmlText(buf.toString('utf8')).slice(0, MAX_EXTRACTED_CHARS),
      multimodal: null,
      format: ext.replace('.', '').toUpperCase(),
    };
  }

  if (ext === '.txt' || ext === '.md' || ext === '.json' || safeMime.startsWith('text/')) {
    return {
      text: buf.toString('utf8').slice(0, MAX_EXTRACTED_CHARS),
      multimodal: null,
      format: ext.replace('.', '').toUpperCase() || 'TEXT',
    };
  }

  return { text: '', multimodal: null, format: 'UNSUPPORTED' };
}

async function extractZipArchive(buf: Buffer): Promise<DocumentExtractionOutcome> {
  try {
    const zip = new AdmZip(buf);
    const entries = zip.getEntries();
    const archiveEntries: ArchiveEntrySummary[] = [];
    const textParts: string[] = [];
    let firstMultimodal: MultimodalBlock | null = null;
    let totalBytes = 0;
    let processedCount = 0;

    for (const entry of entries) {
      if (entry.isDirectory) continue;
      if (!isSafeArchiveEntryPath(entry.entryName)) continue;
      if (processedCount >= MAX_ARCHIVE_FILES) break;

      const innerName = path.basename(entry.entryName);
      const ext = path.extname(innerName).toLowerCase();
      const size = entry.header.size || 0;
      const supported = SUPPORTED_INNER_EXTS.has(ext);

      if (!supported) {
        archiveEntries.push({ name: entry.entryName, sizeBytes: size, supported: false, extracted: false });
        continue;
      }

      if (size > MAX_ARCHIVE_ENTRY_BYTES || totalBytes + size > MAX_ARCHIVE_TOTAL_BYTES) {
        archiveEntries.push({ name: entry.entryName, sizeBytes: size, supported: true, extracted: false });
        continue;
      }

      processedCount++;
      const innerBuf = entry.getData();
      totalBytes += innerBuf.length;

      try {
        const res = await extractSingleSupportedBuffer(innerBuf, innerName);
        if (res.text.trim()) {
          textParts.push(`=== Tệp trong gói nén: ${entry.entryName} (${res.format}) ===\n${res.text}`);
        }
        if (res.multimodal && !firstMultimodal) {
          firstMultimodal = res.multimodal;
        }
        archiveEntries.push({
          name: entry.entryName,
          sizeBytes: innerBuf.length,
          supported: true,
          extracted: Boolean(res.text.trim() || res.multimodal),
        });
      } catch {
        archiveEntries.push({ name: entry.entryName, sizeBytes: innerBuf.length, supported: true, extracted: false });
      }
    }

    if (archiveEntries.length === 0) {
      return {
        ok: false,
        error: 'Tệp nén ZIP trống hoặc không chứa tệp tài liệu hợp lệ.',
        extractedText: '',
        multimodalBlock: null,
        archiveEntries: [],
        detectedFormat: 'ZIP',
      };
    }

    const combinedText = textParts.join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
    if (!combinedText && !firstMultimodal) {
      return {
        ok: false,
        error: `Đã giải nén an toàn tệp ZIP (${archiveEntries.length} tệp), nhưng không tìm thấy định dạng tài liệu được hỗ trợ (PDF, Word, Excel, PowerPoint, TXT, ảnh) để phân tích.`,
        extractedText: '',
        multimodalBlock: null,
        archiveEntries,
        detectedFormat: 'ZIP',
      };
    }

    return {
      ok: true,
      extractedText: combinedText,
      multimodalBlock: firstMultimodal,
      archiveEntries,
      detectedFormat: 'ZIP',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Tệp ZIP bị hỏng hoặc được đặt mật khẩu.';
    return {
      ok: false,
      error: `Không thể giải nén tệp ZIP an toàn: ${msg}`,
      extractedText: '',
      multimodalBlock: null,
      detectedFormat: 'ZIP',
    };
  }
}

async function extractRarArchive(buf: Buffer): Promise<DocumentExtractionOutcome> {
  try {
    const arrayBuffer = Uint8Array.from(buf).buffer;
    const extractor = await createExtractorFromData({ data: arrayBuffer });
    const list = extractor.getFileList();
    const headers = Array.from(list.fileHeaders);

    const archiveEntries: ArchiveEntrySummary[] = [];
    const safeSupportedNames: string[] = [];
    let totalBytes = 0;

    for (const h of headers) {
      if (h.flags.directory) continue;
      if (!isSafeArchiveEntryPath(h.name)) continue;
      if (h.flags.encrypted) {
        return {
          ok: false,
          error: 'Tệp RAR đang được bảo vệ bằng mật khẩu. Vui lòng giải nén trước hoặc bỏ mật khẩu rồi tải lại.',
          extractedText: '',
          multimodalBlock: null,
          detectedFormat: 'RAR',
        };
      }
      const ext = path.extname(h.name).toLowerCase();
      const supported = SUPPORTED_INNER_EXTS.has(ext);
      const size = h.unpSize || 0;

      if (!supported) {
        archiveEntries.push({ name: h.name, sizeBytes: size, supported: false, extracted: false });
        continue;
      }
      if (
        safeSupportedNames.length >= MAX_ARCHIVE_FILES ||
        size > MAX_ARCHIVE_ENTRY_BYTES ||
        totalBytes + size > MAX_ARCHIVE_TOTAL_BYTES
      ) {
        archiveEntries.push({ name: h.name, sizeBytes: size, supported: true, extracted: false });
        continue;
      }
      totalBytes += size;
      safeSupportedNames.push(h.name);
      archiveEntries.push({ name: h.name, sizeBytes: size, supported: true, extracted: false });
    }

    if (safeSupportedNames.length === 0) {
      return {
        ok: false,
        error:
          archiveEntries.length === 0
            ? 'Tệp nén RAR trống hoặc không chứa tệp tài liệu hợp lệ.'
            : `Đã kiểm tra tệp RAR (${archiveEntries.length} tệp), nhưng không có tệp tài liệu được hỗ trợ (PDF, Word, Excel, PowerPoint, TXT, ảnh).`,
        extractedText: '',
        multimodalBlock: null,
        archiveEntries,
        detectedFormat: 'RAR',
      };
    }

    const extracted = extractor.extract({ files: safeSupportedNames });
    const textParts: string[] = [];
    let firstMultimodal: MultimodalBlock | null = null;

    for (const file of extracted.files) {
      if (!file.extraction) continue;
      const innerBuf = Buffer.from(file.extraction);
      const innerName = path.basename(file.fileHeader.name);
      try {
        const res = await extractSingleSupportedBuffer(innerBuf, innerName);
        if (res.text.trim()) {
          textParts.push(`=== Tệp trong gói RAR: ${file.fileHeader.name} (${res.format}) ===\n${res.text}`);
        }
        if (res.multimodal && !firstMultimodal) {
          firstMultimodal = res.multimodal;
        }
        const entrySummary = archiveEntries.find((e) => e.name === file.fileHeader.name);
        if (entrySummary) {
          entrySummary.extracted = Boolean(res.text.trim() || res.multimodal);
        }
      } catch {
        // Keep entry as extracted: false
      }
    }

    const combinedText = textParts.join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
    if (!combinedText && !firstMultimodal) {
      return {
        ok: false,
        error: 'Đã giải nén tệp RAR nhưng không thể đọc nội dung các tệp bên trong.',
        extractedText: '',
        multimodalBlock: null,
        archiveEntries,
        detectedFormat: 'RAR',
      };
    }

    return {
      ok: true,
      extractedText: combinedText,
      multimodalBlock: firstMultimodal,
      archiveEntries,
      detectedFormat: 'RAR',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Định dạng RAR không hợp lệ hoặc bị lỗi.';
    return {
      ok: false,
      error: `Không thể giải nén tệp RAR an toàn: ${msg}`,
      extractedText: '',
      multimodalBlock: null,
      detectedFormat: 'RAR',
    };
  }
}

/**
 * Main safe document extraction entry point.
 * Supports PDF, DOC/DOCX, XLS/XLSX/CSV, PPT/PPTX, TXT/RTF/HTML/ODT, JPG/PNG/WEBP, and safe ZIP/RAR unpacking.
 */
export async function extractDocumentContent(
  buf: Buffer,
  fileName: string,
  mimeType = ''
): Promise<DocumentExtractionOutcome> {
  if (buf.length > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      error: 'Dung lượng tệp vượt quá giới hạn tối đa 20MB cho phép.',
      extractedText: '',
      multimodalBlock: null,
      detectedFormat: 'TOO_LARGE',
    };
  }

  const ext = path.extname(fileName || '').toLowerCase();
  const safeMime = (mimeType || '').toLowerCase();

  if (ext === '.zip' || safeMime === 'application/zip' || safeMime === 'application/x-zip-compressed') {
    return extractZipArchive(buf);
  }

  if (
    ext === '.rar' ||
    safeMime === 'application/vnd.rar' ||
    safeMime === 'application/x-rar-compressed'
  ) {
    return extractRarArchive(buf);
  }

  if (ext === '.7z' || ext === '.tar' || ext === '.gz') {
    return {
      ok: false,
      error:
        'Hệ thống hiện hỗ trợ giải nén tự động tệp ZIP và RAR. Đối với tệp .7z/.tar/.gz, vui lòng nén lại sang ZIP hoặc tải trực tiếp các tệp tài liệu bên trong.',
      extractedText: '',
      multimodalBlock: null,
      detectedFormat: ext.replace('.', '').toUpperCase(),
    };
  }

  try {
    const single = await extractSingleSupportedBuffer(buf, fileName, safeMime);
    if (single.format === 'UNSUPPORTED') {
      return {
        ok: false,
        error:
          'Định dạng tệp chưa được hỗ trợ trích xuất tự động. Hỗ trợ: PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, RTF, ODT, JPG, PNG, WEBP, ZIP, RAR.',
        extractedText: '',
        multimodalBlock: null,
        detectedFormat: 'UNSUPPORTED',
      };
    }
    return {
      ok: true,
      extractedText: single.text,
      multimodalBlock: single.multimodal,
      detectedFormat: single.format,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lỗi đọc tệp tài liệu.';
    return {
      ok: false,
      error: `Không thể trích xuất nội dung tệp "${fileName}": ${msg}`,
      extractedText: '',
      multimodalBlock: null,
      detectedFormat: 'ERROR',
    };
  }
}

/**
 * Deterministic administrative document analyzer used when GEMINI_API_KEY is not configured.
 * Strictly follows anti-hallucination rule: NEVER fabricates tasks, deadlines, or assignees
 * if not explicitly written in the document text.
 */
export function analyzeDocumentLocally(params: {
  text: string;
  fileName?: string;
  selectedCategory?: AnnouncementCategory;
  archiveEntries?: ArchiveEntrySummary[];
}): AiDocumentAnalysisResult {
  const { text, fileName = '', selectedCategory, archiveEntries } = params;
  const cleanText = text.trim();
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Extract document number (e.g., "Số: 123/KH-THHN" or "Số 45/TB-SGDĐT")
  const docNumMatch = /(?:Số|SỐ)\s*[:.]?\s*([0-9A-Za-zÀ-ỹ/\-_.]{2,35})/.exec(cleanText);
  const documentNumber = docNumMatch ? docNumMatch[1].trim() : '';

  // Extract issued date (e.g., "ngày 22 tháng 12 năm 2026" or "22/12/2026")
  let issuedDate = '';
  const vnDateMatch = /ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4})/i.exec(cleanText);
  if (vnDateMatch) {
    issuedDate = `${vnDateMatch[3]}-${vnDateMatch[2].padStart(2, '0')}-${vnDateMatch[1].padStart(2, '0')}`;
  } else {
    const slashDate = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(cleanText);
    if (slashDate) {
      issuedDate = `${slashDate[3]}-${slashDate[2].padStart(2, '0')}-${slashDate[1].padStart(2, '0')}`;
    }
  }

  // Extract issuing agency if explicitly present
  let issuingAgency = '';
  const agencyLine = lines.find((l) =>
    /^(ỦY BAN NHÂN DÂN|UBND|SỞ GIÁO DỤC|BỘ GIÁO DỤC|TRƯỜNG TIỂU HỌC|ĐẢNG ỦY|ĐẢNG BỘ|CHI BỘ|PHÒNG GIÁO DỤC)/i.test(
      l
    )
  );
  if (agencyLine) {
    issuingAgency = agencyLine.slice(0, 120);
  }

  // Extract title (prefer "V/v ..." or "Về việc ..." or first meaningful heading, fallback to filename)
  const vvLine = lines.find((l) => /^(V\/v|Về việc|KẾ HOẠCH|THÔNG BÁO|CÔNG VĂN|NGHỊ QUYẾT|HƯỚNG DẪN|QUYẾT ĐỊNH)/i.test(l));
  const fallbackName = fileName ? path.basename(fileName, path.extname(fileName)).replace(/[_-]+/g, ' ') : '';
  const title = (vvLine || lines[0] || fallbackName || 'Công văn / Thông báo mới').slice(0, 180);

  // Extract explicit deadline ONLY if clearly stated with deadline keywords
  let deadline = '';
  const deadlineMatch =
    /(?:trước ngày|chậm nhất(?:\s+ngày)?|thời hạn(?:\s+hoàn thành)?|hạn chót|hạn nộp)\s*[:.]?\s*(?:ngày\s+)?(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/i.exec(
      cleanText
    );
  if (deadlineMatch) {
    deadline = `${deadlineMatch[3]}-${deadlineMatch[2].padStart(2, '0')}-${deadlineMatch[1].padStart(2, '0')}`;
  }

  // Extract explicit action lines ONLY if present in the text
  const actionLines = lines.filter((l) =>
    /^(\d+[.)]\s+|-\s+|•\s+|Đề nghị|Yêu cầu|Tổ chức|Triển khai|Hoàn thành|Nộp)/i.test(l)
  );
  const actionRequirements = actionLines.slice(0, 4).join('; ');

  // Extract explicit target audience ONLY if present
  const targetLine = lines.find((l) =>
    /^(Kính gửi|Nơi nhận|Đối tượng|Thành phần)\s*[:.]/i.test(l)
  );
  const targetAudience = targetLine ? targetLine.replace(/^(Kính gửi|Nơi nhận|Đối tượng|Thành phần)\s*[:.]\s*/i, '').trim() : '';

  // Extract explicit important notes ONLY if present
  const noteLine = lines.find((l) => /^(Lưu ý|Chú ý|Ghi chú)\s*[:.]/i.test(l));
  const importantNotes = noteLine ? noteLine.replace(/^(Lưu ý|Chú ý|Ghi chú)\s*[:.]\s*/i, '').trim() : '';

  // Infer category only from explicit keywords or use selectedCategory
  const lower = cleanText.toLowerCase();
  let suggestedCategory: AnnouncementCategory | 'manual_required' = selectedCategory || 'manual_required';
  if (!selectedCategory) {
    if (/(đảng ủy|đảng bộ|chi bộ|đảng viên|nghị quyết đảng)/i.test(lower)) {
      suggestedCategory = 'party';
    } else if (/(công đoàn|đoàn thanh niên|đoàn thể|nữ công|thiếu nhi|đội tntp|liên đội)/i.test(lower)) {
      suggestedCategory = 'union';
    } else if (/(bộ giáo dục|sở giáo dục|ubnd tỉnh|ubnd phường|công văn số|thông tư số)/i.test(lower)) {
      suggestedCategory = 'directive';
    } else if (/(chuyên môn|thao giảng|dự giờ|giáo án|hội giảng|tổ chuyên môn|kiểm tra định kỳ|thông tư 27)/i.test(lower)) {
      suggestedCategory = 'professional';
    } else if (/(trường tiểu học|hiệu trưởng|ban giám hiệu|lịch công tác|cơ sở vật chất|thi đua)/i.test(lower)) {
      suggestedCategory = 'school';
    }
  }

  const summarySource = lines
    .filter((l) => !/^(CỘNG HÒA XÃ HỘI|Độc lập|===)/i.test(l))
    .slice(0, 4)
    .join(' ');
  const summary = summarySource
    ? summarySource.slice(0, 380)
    : 'Chưa trích xuất được văn bản từ tệp (vui lòng nhập hoặc chỉnh sửa tóm tắt thủ công).';

  const structuredNotification = formatStructuredNotification({
    summary,
    actionRequirements,
    targetAudience,
    deadline: deadline ? deadline.split('-').reverse().join('/') : '',
    importantNotes,
  });

  const priority = /(khẩn|hỏa tốc|ngay lập tức)/i.test(lower)
    ? 'Khẩn'
    : /(quan trọng|đề nghị nghiêm túc|bắt buộc)/i.test(lower)
      ? 'Cao'
      : 'Bình thường';

  return {
    title,
    documentNumber,
    issuedDate,
    issuingAgency,
    mainContent: cleanText,
    actionRequirements,
    targetAudience,
    deadline,
    importantNotes,
    structuredNotification,
    suggestedCategory,
    summary,
    priority,
    classificationReason:
      'Trích xuất trực tiếp từ nội dung tệp trên máy chủ (chế độ đọc nội bộ — không suy diễn dữ liệu ngoài công văn).',
    analysisMode: 'local_extractor',
    archiveEntries,
  };
}
