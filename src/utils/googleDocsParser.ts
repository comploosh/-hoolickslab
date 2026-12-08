import type { AcademicArticle } from '../types/holik';

export const AUTHORIZED_OWNER_EMAIL = 'comploo.sh@gmail.com';

export function isAuthorizedOwnerEmail(email?: string | null): boolean {
  if (typeof email !== 'string') return false;
  return email.trim().toLowerCase() === AUTHORIZED_OWNER_EMAIL.toLowerCase();
}

export interface NewArticleInput {
  title: string;
  author: string;
  institution: string;
  year: string;
  abstract: string;
  methodology: string;
  findings: string;
  conclusions: string;
}

export interface GoogleDocStructuralElement {
  startIndex?: number;
  endIndex?: number;
  paragraph?: {
    elements?: Array<{
      textRun?: {
        content?: string;
      };
    }>;
  };
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        content?: GoogleDocStructuralElement[];
      }>;
    }>;
  };
}

export interface GoogleDocResponse {
  documentId: string;
  title?: string;
  revisionId?: string;
  body?: {
    content?: GoogleDocStructuralElement[];
  };
}

export function extractPlainTextFromDoc(doc: GoogleDocResponse | null | undefined): string {
  const elements = doc?.body?.content;
  if (!Array.isArray(elements)) return '';

  const chunks: string[] = [];
  for (const el of elements) {
    if (el.paragraph?.elements) {
      for (const pEl of el.paragraph.elements) {
        if (typeof pEl.textRun?.content === 'string') {
          chunks.push(pEl.textRun.content);
        }
      }
    } else if (el.table?.tableRows) {
      for (const row of el.table.tableRows) {
        for (const cell of row.tableCells || []) {
          if (Array.isArray(cell.content)) {
            chunks.push(extractPlainTextFromDoc({ documentId: doc?.documentId || '', body: { content: cell.content } }));
          }
        }
      }
    }
  }
  return chunks.join('');
}

export function getDocAppendIndex(doc: GoogleDocResponse | null | undefined): number {
  const content = doc?.body?.content;
  if (!Array.isArray(content) || content.length === 0) {
    return 1;
  }
  const last = content[content.length - 1];
  const endIdx = typeof last.endIndex === 'number' ? last.endIndex : 2;
  return Math.max(1, endIdx - 1);
}

export function formatDocHeaderText(docTitle: string): string {
  return `${docTitle}\nארכיון המאמרים המחקריים של מעבדת קליקוד חוליקים\n----------------------------------------\n\n`;
}

export function formatArticleForDocAppend(
  input: NewArticleInput,
  ensureLeadingBreak = true
): string {
  const title = input.title.trim() || 'מחקר חוליקים ללא כותרת';
  const author = input.author.trim() || 'חוקר מעבדה אנונימי';
  const institution = input.institution.trim() || 'מעבדת קליקוד חוליקים';
  const year = input.year.trim() || String(new Date().getFullYear());
  const abstract = input.abstract.trim() || 'תקציר המחקר טרם הוזן.';
  const methodology = input.methodology.trim() || 'תצפית ישירה בקנבס ובמעבדת המיקרוסקופ.';
  const findings = input.findings.trim() || 'נצפתה התכנסות משמעותית סביב סמן העכבר.';
  const conclusions = input.conclusions.trim() || 'נדרשים ניסויי קליקוד נוספים לאימות התופעה.';

  const prefix = ensureLeadingBreak ? '\n' : '';
  return (
    `${prefix}=== מאמר ===\n` +
    `כותרת: ${title}\n` +
    `מחבר: ${author}\n` +
    `מוסד: ${institution}\n` +
    `שנה: ${year}\n` +
    `תקציר: ${abstract}\n` +
    `מתודולוגיה: ${methodology}\n` +
    `ממצאים: ${findings}\n` +
    `מסקנות: ${conclusions}\n`
  );
}

export function parseArticlesFromDocText(plainText: string, docId: string): AcademicArticle[] {
  const trimmed = plainText.trim();
  if (!trimmed) return [];

  // Structured blocks created by this app or edited with === מאמר === markers
  if (trimmed.includes('=== מאמר ===')) {
    const rawBlocks = trimmed
      .split('=== מאמר ===')
      .map((part) => part.trim())
      .filter(Boolean);

    const parsed: AcademicArticle[] = [];
    rawBlocks.forEach((block, idx) => {
      // Skip header preamble block if it contains no article fields
      const hasTitle = /^\s*כותרת:/m.test(block);
      const hasAbstract = /^\s*תקציר:/m.test(block);
      if (!hasTitle && !hasAbstract && idx === 0 && block.includes('----------------------------------------')) {
        return;
      }

      const readField = (label: string): string => {
        const lines = block.split(/\r?\n/);
        const prefix = `${label}:`;
        const startIdx = lines.findIndex((l) => l.trim().startsWith(prefix));
        if (startIdx === -1) return '';

        const knownPrefixes = [
          'כותרת:',
          'מחבר:',
          'מוסד:',
          'שנה:',
          'תקציר:',
          'מתודולוגיה:',
          'ממצאים:',
          'מסקנות:',
        ];
        const firstValue = lines[startIdx].trim().slice(prefix.length).trim();
        const collected = firstValue ? [firstValue] : [];

        for (let i = startIdx + 1; i < lines.length; i++) {
          const lineTrim = lines[i].trim();
          if (knownPrefixes.some((kp) => lineTrim.startsWith(kp))) {
            break;
          }
          if (lineTrim) {
            collected.push(lineTrim);
          }
        }
        return collected.join(' ').trim();
      };

      const title = readField('כותרת') || block.split(/\r?\n/)[0]?.trim() || `מאמר מתוך Docs #${parsed.length + 1}`;
      const author = readField('מחבר') || 'מחבר מ-Google Docs';
      const institution = readField('מוסד') || 'מסמך Google Docs מסונכרן';
      const year = readField('שנה') || String(new Date().getFullYear());
      const abstract = readField('תקציר') || block;
      const methodology = readField('מתודולוגיה') || 'תיעוד מתוך מסמך Google Docs.';
      const findings = readField('ממצאים') || 'ממצאי מחקר שהוזנו במסמך החיצוני.';
      const conclusions = readField('מסקנות') || 'עודכן ישירות דרך קובץ ה-Google Docs.';

      parsed.push({
        id: `gdoc-${docId}-${parsed.length + 1}`,
        title,
        journal: 'Google Docs — מאמר חי מהמסמך שלך',
        author,
        institution,
        year,
        doi: `gdoc/${docId.slice(0, 8)}.${parsed.length + 1}`,
        abstract,
        methodology,
        findings,
        conclusions,
      });
    });

    if (parsed.length > 0) return parsed;
  }

  // Fallback for free-form paragraphs edited manually inside Google Docs
  const paragraphs = trimmed
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !p.includes('----------------------------------------'));

  return paragraphs.map((p, idx) => {
    const lines = p.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const title = lines[0] || `רשומת Google Docs #${idx + 1}`;
    const body = lines.slice(1).join(' ').trim() || title;
    return {
      id: `gdoc-free-${docId}-${idx + 1}`,
      title,
      journal: 'Google Docs — טקסט חופשי מהמסמך',
      author: 'מחבר המסמך',
      institution: 'Google Docs',
      year: String(new Date().getFullYear()),
      doi: `gdoc/${docId.slice(0, 8)}.free.${idx + 1}`,
      abstract: body,
      methodology: 'נכתב כפסקה חופשית בקובץ ה-Google Docs.',
      findings: body,
      conclusions: 'זמין לקריאה ולעריכה הדדית מול Google Docs.',
    };
  });
}
