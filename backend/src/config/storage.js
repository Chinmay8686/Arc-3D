const { S3Client } = require('@aws-sdk/client-s3');
const env = require('./env');

let r2Client = null;

if (env.r2.accountId && env.r2.accessKeyId && env.r2.secretAccessKey) {
  r2Client = new S3Client({
    region: 'auto',
    endpoint: `https://${env.r2.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.r2.accessKeyId,
      secretAccessKey: env.r2.secretAccessKey,
    },
  });
}

module.exports = {
  r2Client,
  bucketName: env.r2.bucket,
  publicBaseUrl: env.r2.publicBaseUrl,
};