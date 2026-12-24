const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { PutObjectCommand } = require('@aws-sdk/client-s3');
const { r2Client, bucketName, publicBaseUrl } = require('../config/storage');

const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');

const ALLOWED_EXTENSIONS = new Set([
  '.glb',
  '.gltf',
  '.obj',
  '.fbx',
  '.blend',
  '.stl',
  '.zip',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

class StorageService {
  getUploadsRoot() {
    return UPLOADS_ROOT;
  }

  validateFile(file) {
    if (!file) {
      throw new Error('No file provided');
    }
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw new Error(`Unsupported file type: ${ext}`);
    }
    return ext;
  }

  async saveLocalFile(key, buffer) {
    const safeKey = key.replace(/\\/g, '/').replace(/^\/+/, '');
    const targetPath = path.resolve(UPLOADS_ROOT, safeKey);
    const rootWithSep = UPLOADS_ROOT.endsWith(path.sep) ? UPLOADS_ROOT : UPLOADS_ROOT + path.sep;
    if (!targetPath.startsWith(rootWithSep)) {
      throw new Error('Invalid upload path');
    }
    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.promises.writeFile(targetPath, buffer);
    return safeKey;
  }

  async uploadProjectFile(file, folder = 'general') {
    const ext = this.validateFile(file);
    const safeFolder = String(folder || 'general')
      .replace(/\\/g, '/')
      .replace(/\.\./g, '')
      .replace(/^\/+|\/+$/g, '') || 'general';
    const key = `${safeFolder}/${Date.now()}-${crypto.randomUUID()}${ext}`;

    if (!r2Client) {
      const savedKey = await this.saveLocalFile(key, file.buffer);
      return {
        provider: 'local-disk',
        bucket: bucketName,
        key: savedKey,
        url: `/uploads/${savedKey}`,
        size: file.size,
        originalName: file.originalname,
        contentType: file.mimetype || 'application/octet-stream',
      };
    }

    await r2Client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype || 'application/octet-stream',
      })
    );

    const url = publicBaseUrl
      ? `${publicBaseUrl}/${key}`
      : `https://${bucketName}.r2.cloudflarestorage.com/${key}`;

    return {
      provider: 'cloudflare-r2',
      bucket: bucketName,
      key,
      url,
      size: file.size,
      originalName: file.originalname,
      contentType: file.mimetype || 'application/octet-stream',
    };
  }
}

module.exports = new StorageService();