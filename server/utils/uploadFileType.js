const imageSignatures = [
  { mime: 'image/png', matches: (bytes) => bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) },
  { mime: 'image/jpeg', matches: (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  { mime: 'image/gif', matches: (bytes) => ['GIF87a', 'GIF89a'].some((signature) => bytes.subarray(0, 6).toString('ascii') === signature) },
  { mime: 'image/webp', matches: (bytes) => bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' },
  { mime: 'image/bmp', matches: (bytes) => bytes.length >= 2 && bytes.toString('ascii', 0, 2) === 'BM' },
  { mime: 'image/tiff', matches: (bytes) => bytes.length >= 4 && (bytes.toString('hex', 0, 4) === '49492a00' || bytes.toString('hex', 0, 4) === '4d4d002a') },
];

const mp4MimeTypes = new Set([
  'audio/mp4',
  'audio/x-m4a',
  'video/mp4',
  'video/quicktime',
  'video/x-m4v',
]);

export function detectUploadMime(bytes, declaredMime) {
  const mime = String(declaredMime || '').toLowerCase().split(';')[0].trim();
  const detectedImage = imageSignatures.find((signature) => signature.matches(bytes));
  if (detectedImage) return mime === detectedImage.mime ? detectedImage.mime : null;

  if (bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp') {
    const brand = bytes.toString('ascii', 8, 12);
    if (mime === 'image/avif' && ['avif', 'avis'].includes(brand)) return mime;
    if (mime === 'image/heic' && ['heic', 'heix', 'hevc', 'hevx'].includes(brand)) return mime;
    if (mime === 'image/heif' && ['mif1', 'msf1'].includes(brand)) return mime;
  }
  if (bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp' &&
      mp4MimeTypes.has(mime)) {
    return mime;
  }
  if (bytes.length >= 4 && bytes.toString('hex', 0, 4) === '1a45dfa3' &&
      ['audio/webm', 'video/webm', 'video/x-matroska'].includes(mime)) {
    return mime;
  }
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WAVE' && mime === 'audio/wav') {
    return 'audio/wav';
  }
  if (bytes.length >= 4 && bytes.toString('ascii', 0, 4) === '%PDF' && mime === 'application/pdf') {
    return 'application/pdf';
  }
  if (bytes.length >= 4 && bytes.toString('ascii', 0, 4) === 'OggS' &&
      (mime === 'audio/ogg' || mime === 'video/ogg')) {
    return mime;
  }
  if (bytes.length >= 4 && bytes.toString('ascii', 0, 4) === 'fLaC' && mime === 'audio/flac') {
    return 'audio/flac';
  }
  if (mime === 'audio/mpeg' && (
    (bytes.length >= 3 && bytes.toString('ascii', 0, 3) === 'ID3') ||
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
  )) {
    return 'audio/mpeg';
  }

  return null;
}
