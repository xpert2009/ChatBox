import assert from 'node:assert/strict';
import test from 'node:test';
import { parseUploadMaxFileSizeMB } from '../utils/uploadLimits.js';

test('upload size defaults to 25 MB and accepts a configured integer', () => {
  assert.equal(parseUploadMaxFileSizeMB(undefined), 25);
  assert.equal(parseUploadMaxFileSizeMB('8'), 8);
});

test('upload size configuration rejects invalid or unsafe limits', () => {
  for (const value of ['0', '-1', '1.5', 'not-a-number', '101']) {
    assert.throws(() => parseUploadMaxFileSizeMB(value), /UPLOAD_MAX_FILE_SIZE_MB/);
  }
});
