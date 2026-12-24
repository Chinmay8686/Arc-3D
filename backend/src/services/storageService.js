const path = require('path');
const crypto = require('crypto');
const { PutObjectCommand } = require('@aws-sdk/client-s3');
const { r2Client, bucketName, publicBaseUrl } = require('../config/storage');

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

  async uploadProjectFile(file, folder = 'general') {
    const ext = this.validateFile(file);
    const key = `${folder}/${Date.now()}-${crypto.randomUUID()}${ext}`;

    if (!r2Client) {
      return {
        provider: 'local-mock',
        bucket: bucketName,
        key,
        url: `/uploads/${key}`,
        size: file.size,
        originalName: file.originalname,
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
    };
  }
}

module.exports = new StorageService();