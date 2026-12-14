const DEFAULT_UPLOAD_MAX_FILE_SIZE_MB = 25;
const MAX_UPLOAD_FILE_SIZE_MB = 100;

export function parseUploadMaxFileSizeMB(value = process.env.UPLOAD_MAX_FILE_SIZE_MB) {
  const megabytes = value === undefined ? DEFAULT_UPLOAD_MAX_FILE_SIZE_MB : Number(value);
  if (!Number.isSafeInteger(megabytes) || megabytes < 1 || megabytes > MAX_UPLOAD_FILE_SIZE_MB) {
    throw new Error(`UPLOAD_MAX_FILE_SIZE_MB must be an integer from 1 to ${MAX_UPLOAD_FILE_SIZE_MB}.`);
  }
  return megabytes;
}

export const UPLOAD_MAX_FILE_SIZE_MB = parseUploadMaxFileSizeMB();
export const UPLOAD_MAX_FILE_SIZE_BYTES = UPLOAD_MAX_FILE_SIZE_MB * 1024 * 1024;
