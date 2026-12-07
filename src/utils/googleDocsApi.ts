import type { AcademicArticle } from '../types/holik';
import {
  AUTHORIZED_OWNER_EMAIL,
  extractPlainTextFromDoc,
  formatArticleForDocAppend,
  formatDocHeaderText,
  getDocAppendIndex,
  isAuthorizedOwnerEmail,
  parseArticlesFromDocText,
  type GoogleDocResponse,
  type NewArticleInput,
} from './googleDocsParser';

export interface DriveDocSummary {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface LoadedGoogleDoc {
  documentId: string;
  title: string;
  plainText: string;
  articles: AcademicArticle[];
}

export class WorkspaceAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

function assertAuthorizedOwner(userEmail?: string | null) {
  if (!isAuthorizedOwnerEmail(userEmail)) {
    throw new Error(
      `אין הרשאה: רק חשבון הבעלים (${AUTHORIZED_OWNER_EMAIL}) מורשה ליצור מסמכים או להוסיף מאמרים.`
    );
  }
}

async function handleApiResponse<T>(res: Response): Promise<T> {
  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError('פג תוקף ההתחברות ל-Google או שחסרה הרשאה. יש להתחבר מחדש.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiMessage =
      (data as { error?: { message?: string } })?.error?.message || `שגיאת API (${res.status})`;
    throw new Error(apiMessage);
  }
  return data as T;
}

export async function listUserGoogleDocs(accessToken: string): Promise<DriveDocSummary[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.document' and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=20`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await handleApiResponse<{ files?: DriveDocSummary[] }>(res);
  return Array.isArray(data.files) ? data.files : [];
}

export async function fetchHolikArticlesDoc(
  accessToken: string,
  documentId: string
): Promise<LoadedGoogleDoc> {
  const res = await fetch(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const doc = await handleApiResponse<GoogleDocResponse>(res);
  const plainText = extractPlainTextFromDoc(doc);
  const articles = parseArticlesFromDocText(plainText, doc.documentId);

  return {
    documentId: doc.documentId,
    title: doc.title || 'מסמך מאמרי חוליקים',
    plainText,
    articles,
  };
}

export async function createHolikArticlesDoc(
  accessToken: string,
  title: string,
  starterArticles: NewArticleInput[] = [],
  userEmail?: string | null
): Promise<LoadedGoogleDoc> {
  assertAuthorizedOwner(userEmail);

  const cleanTitle = title.trim() || 'ארכיון מאמרי חוליקים — מעבדת קליקוד';
  const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: cleanTitle }),
  });

  const created = await handleApiResponse<GoogleDocResponse>(createRes);
  const docId = created.documentId;

  const starterBody = starterArticles
    .map((art, i) => formatArticleForDocAppend(art, i > 0))
    .join('\n');
  const fullInitialText = formatDocHeaderText(cleanTitle) + starterBody;

  const batchRes = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: fullInitialText,
            },
          },
        ],
      }),
    }
  );
  await handleApiResponse<unknown>(batchRes);

  return fetchHolikArticlesDoc(accessToken, docId);
}

export async function appendArticleToGoogleDoc(
  accessToken: string,
  documentId: string,
  articleInput: NewArticleInput,
  userEmail?: string | null
): Promise<LoadedGoogleDoc> {
  assertAuthorizedOwner(userEmail);

  const getRes = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const currentDoc = await handleApiResponse<GoogleDocResponse>(getRes);
  const insertIndex = getDocAppendIndex(currentDoc);
  const existingText = extractPlainTextFromDoc(currentDoc);
  const textToInsert = formatArticleForDocAppend(articleInput, existingText.trim().length > 0);

  const batchRes = await fetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: insertIndex },
              text: textToInsert,
            },
          },
        ],
      }),
    }
  );
  await handleApiResponse<unknown>(batchRes);

  return fetchHolikArticlesDoc(accessToken, docIdForRefresh(documentId));
}

function docIdForRefresh(documentId: string): string {
  return documentId;
}
