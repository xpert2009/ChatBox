import { Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { open, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { v2 as cloudinary } from 'cloudinary';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { Media } from '../models/index.js';
import { UPLOAD_MAX_FILE_SIZE_BYTES } from '../utils/uploadLimits.js';
import { detectUploadMime } from '../utils/uploadFileType.js';

export function createUploadRouter({
  authenticate = requireAuth,
  tempDirectory = tmpdir(),
  fileSizeLimitBytes = UPLOAD_MAX_FILE_SIZE_BYTES,
  uploader = cloudinary.uploader,
  createMedia = (data) => Media.create(data),
  hasCloudinaryCredentials = () => Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  ),
} = {}) {
  const router = Router();
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, callback) => callback(null, tempDirectory),
      filename: (_req, _file, callback) => callback(null, `chatbox-upload-${randomUUID()}`),
    }),
    limits: { fileSize: fileSizeLimitBytes },
  });
  const uploadLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many uploads. Please try again in a minute.' },
    keyGenerator: (req) => req.user?.id
      ? `user:${req.user.id}`
      : `ip:${ipKeyGenerator(req.ip)}`,
  });
  router.use(authenticate, uploadLimiter);

  router.post('/', upload.single('file'), async (req, res, next) => {
    if (!req.file) return res.status(400).json({ error: 'Choose a file to upload.' });

    let cleanupPromise;
    const cleanup = () => {
      if (!cleanupPromise) {
        cleanupPromise = unlink(req.file.path).catch((error) => {
          if (error.code === 'ENOENT') return;
          cleanupPromise = null;
          console.error('Upload temporary-file cleanup failed:', error);
        });
      }
      return cleanupPromise;
    };
    const handleClose = () => {
      if (!res.writableEnded) void cleanup();
    };
    req.once('aborted', handleClose);
    req.socket.once('close', handleClose);
    res.once('close', handleClose);
    try {
      const result = await uploadToCloudinary(req.file, req.user.id, uploader, createMedia, hasCloudinaryCredentials);
      if (!res.destroyed) res.status(201).json(result);
    } catch (error) {
      if (!res.destroyed) next(error);
    } finally {
      res.off('close', handleClose);
      req.off('aborted', handleClose);
      req.socket.off('close', handleClose);
      await cleanup();
    }
  });

  return router;
}

async function uploadToCloudinary(file, userId, uploader, createMedia, hasCloudinaryCredentials) {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!hasCloudinaryCredentials()) {
    const error = new Error('File uploads are not configured on this server.');
    error.status = 503;
    throw error;
  }

  const fileHandle = await open(file.path, 'r');
  let header;
  try {
    header = Buffer.alloc(32);
    const { bytesRead } = await fileHandle.read(header, 0, header.length, 0);
    header = header.subarray(0, bytesRead);
  } finally {
    await fileHandle.close();
  }
  const mime = detectUploadMime(header, file.mimetype);
  if (!mime) {
    const error = new Error('The file contents do not match a supported image, video, audio file, or PDF.');
    error.status = 415;
    throw error;
  }
  if (mime.startsWith('image/') && file.size > 10 * 1024 * 1024) {
    const error = new Error('Images must be 10 MB or smaller.');
    error.status = 413;
    throw error;
  }

  const resourceType = mime.startsWith('video/') || mime.startsWith('audio/') ? 'video' : 'auto';
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
  });
  const result = await uploader.upload(file.path, {
    resource_type: resourceType,
    folder: 'chatbox',
  });
  const media = await createMedia({
    owner: userId,
    secureURL: result.secure_url,
    publicId: result.public_id,
    resourceType: result.resource_type,
    format: result.format || '',
    bytes: result.bytes,
    originalName: file.originalname.slice(0, 200),
  });
  return {
    fileURL: result.secure_url,
    fileName: file.originalname.slice(0, 200),
    fileSize: file.size,
    resourceType: result.resource_type,
    mediaId: media.id,
  };
}

const router = createUploadRouter();

export default router;
