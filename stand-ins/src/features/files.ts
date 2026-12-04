// Stand-in for the shop's files when the design leaves out the files slot: staff upload none, and /files/<name> is not found.
type Kind = { contentType: string; extension: 'png' | 'jpg' | 'webp' | 'pdf' };
export type ShopFile = { name: string; path: string; contentType: string; size: number; digest: string; originalName: string; uploadedAt: string };
export type FileListing = { files: ShopFile[]; page: number; pages: number; total: number };
export type UploadResult = { ok: true; file: ShopFile } | { ok: false; code: 'TOO_LARGE' | 'UNSUPPORTED_TYPE' | 'NOT_CONFIGURED' };
export type FileBody = { contentType: string; size: number; digest: string; body: Uint8Array };
export type ImportResult = { ok: true; objects: number; bytes: number } | { ok: false; code: 'NOT_CONFIGURED' } | { ok: false; code: 'REFUSED'; refused: Array<{ line: number; reason: string }> };
export type ObjectExport = { format: 1; key: string; size: number; digest: string; contentType: string; metadata: Record<string, string>; body: string };

export const filesOffered = false;

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_KEPT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_REQUEST_BYTES = 32 * 1024 * 1024;
export const filesSimulated = false;
export const UPLOADS_AN_HOUR = 30;
export const PAGE_SIZE = 20;
export const STORAGE_VARIABLES = ['S3_BUCKET', 'S3_ENDPOINT', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const;

export function kindOf(_bytes: Uint8Array): Kind | null {
  return null;
}

export function storageProblem(): string | null {
  return 'This shop keeps no files';
}


export async function listFiles(_page: number): Promise<FileListing | null> {
  return null;
}

export async function storeFile(_bytes: Uint8Array, _fileName: string, _at: Date = new Date()): Promise<UploadResult> {
  return { ok: false, code: 'NOT_CONFIGURED' };
}

export async function readFile(_name: string): Promise<FileBody | null> {
  return null;
}

export async function removeFile(_name: string): Promise<'removed' | 'missing' | 'NOT_CONFIGURED'> {
  return 'NOT_CONFIGURED';
}

export function exportFiles(): AsyncGenerator<ObjectExport> | null {
  return null;
}

export async function importFiles(_records: unknown[]): Promise<ImportResult> {
  return { ok: false, code: 'NOT_CONFIGURED' };
}
