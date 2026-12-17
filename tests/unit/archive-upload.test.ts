import {
  archiveExtensionForMime,
  validateArchiveFileSignature,
  validateArchiveUploadMeta,
} from '@hanyym/domain';
import { describe, expect, it } from 'vitest';

describe('Archive upload validation', () => {
  it('allows only the supported canonical MIME types and matching file signatures', () => {
    expect(archiveExtensionForMime('IMAGE/JPEG; charset=binary')).toBe('.jpg');
    expect(() =>
      validateArchiveUploadMeta({ mimeType: 'image/svg+xml', sizeBytes: 10 }),
    ).toThrowError(expect.objectContaining({ code: 'UNSUPPORTED_MEDIA' }));
    expect(() =>
      validateArchiveFileSignature('application/pdf', new TextEncoder().encode('<html>')),
    ).toThrowError(expect.objectContaining({ code: 'FILE_SIGNATURE_MISMATCH' }));
    expect(() =>
      validateArchiveFileSignature(
        'application/pdf',
        new TextEncoder().encode('%PDF-1.7\n'),
      ),
    ).not.toThrow();
  });

  it('rejects zero, fractional, and oversized uploads', () => {
    expect(() =>
      validateArchiveUploadMeta({ mimeType: 'application/pdf', sizeBytes: 0 }),
    ).toThrowError(expect.objectContaining({ code: 'FILE_TOO_LARGE' }));
    expect(() =>
      validateArchiveUploadMeta({ mimeType: 'application/pdf', sizeBytes: 1.5 }),
    ).toThrowError(expect.objectContaining({ code: 'FILE_TOO_LARGE' }));
    expect(() =>
      validateArchiveUploadMeta({
        mimeType: 'application/pdf',
        sizeBytes: 20 * 1024 * 1024 + 1,
      }),
    ).toThrowError(expect.objectContaining({ code: 'FILE_TOO_LARGE' }));
  });
});
