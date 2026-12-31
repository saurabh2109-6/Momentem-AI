import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // 3 MB

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

/**
 * Zero-dependency S3 / Cloudflare R2 compatible object storage service signed with
 * AWS Signature Version 4. Falls back gracefully (isConfigured() === false) when
 * storage env vars are not set so existing PostgreSQL data-URL media keeps working.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly endpoint: string;
  private readonly accessKey: string;
  private readonly secretKey: string;
  private readonly bucket: string;
  private readonly region: string;
  private readonly publicBaseUrl: string;

  constructor(private readonly config: ConfigService) {
    this.endpoint = (this.config.get<string>('STORAGE_ENDPOINT') || '').trim().replace(/\/+$/, '');
    this.accessKey = (this.config.get<string>('STORAGE_ACCESS_KEY') || '').trim();
    this.secretKey = (this.config.get<string>('STORAGE_SECRET_KEY') || '').trim();
    this.bucket = (this.config.get<string>('STORAGE_BUCKET') || '').trim();
    this.region = (this.config.get<string>('STORAGE_REGION') || 'auto').trim();
    this.publicBaseUrl = (this.config.get<string>('STORAGE_PUBLIC_URL') || '').trim().replace(/\/+$/, '');
  }

  isConfigured(): boolean {
    return Boolean(
      this.endpoint &&
        /^https:\/\//i.test(this.endpoint) &&
        this.accessKey &&
        this.secretKey &&
        this.bucket,
    );
  }

  getStatus() {
    return {
      configured: this.isConfigured(),
      provider: this.isConfigured() ? 's3-compatible-r2' : 'inline-postgres-fallback',
      maxUploadBytes: MAX_UPLOAD_BYTES,
      allowedTypes: Object.keys(ALLOWED_MIME_EXT),
    };
  }

  private signHeaders(
    method: 'PUT' | 'DELETE',
    objectKey: string,
    payloadHash: string,
    extraHeaders: Record<string, string> = {},
  ): { url: string; headers: Record<string, string> } {
    const endpointUrl = new URL(this.endpoint);
    const encodedKey = objectKey.split('/').map(encodeURIComponent).join('/');
    const canonicalUri = `/${encodeURIComponent(this.bucket)}/${encodedKey}`;
    const targetUrl = `${this.endpoint}${canonicalUri}`;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);

    const headers: Record<string, string> = {
      host: endpointUrl.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      ...extraHeaders,
    };

    const sortedKeys = Object.keys(headers).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k].trim()}\n`).join('');
    const signedHeaders = sortedKeys.join(';');

    const canonicalRequest = [
      method,
      canonicalUri,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const kDate = hmacSha256(`AWS4${this.secretKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, this.region);
    const kService = hmacSha256(kRegion, 's3');
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

    headers.Authorization = `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    return { url: targetUrl, headers };
  }

  async uploadImageDataUrl(
    userId: string,
    dataUrl: string,
    folder: 'avatars' | 'chat' = 'chat',
  ): Promise<{ key: string; url: string; contentType: string; sizeBytes: number }> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Object storage is not configured yet (set STORAGE_ENDPOINT, STORAGE_ACCESS_KEY, STORAGE_SECRET_KEY, STORAGE_BUCKET).',
      );
    }

    const match = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(
      (dataUrl || '').trim(),
    );
    if (!match) {
      throw new BadRequestException('Invalid image data URL or unsupported format.');
    }

    const contentType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const ext = ALLOWED_MIME_EXT[contentType];
    const buffer = Buffer.from(match[2], 'base64');

    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      throw new BadRequestException('Image must be between 1 byte and 3 MB.');
    }

    const safeFolder = folder === 'avatars' ? 'avatars' : 'chat';
    const key = `${safeFolder}/${userId}/${crypto.randomUUID()}.${ext}`;
    const payloadHash = sha256Hex(buffer);

    const { url, headers } = this.signHeaders('PUT', key, payloadHash, {
      'content-type': contentType,
      'cache-control': 'public, max-age=31536000, immutable',
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(url, {
        method: 'PUT',
        headers,
        body: new Uint8Array(buffer),
        signal: controller.signal,
      });
      if (!res.ok) {
        this.logger.warn(`Object storage PUT failed with HTTP ${res.status} for ${key}`);
        throw new ServiceUnavailableException('Failed to upload image to object storage.');
      }
    } finally {
      clearTimeout(timer);
    }

    const publicUrl = this.publicBaseUrl ? `${this.publicBaseUrl}/${key}` : url;
    return { key, url: publicUrl, contentType, sizeBytes: buffer.length };
  }

  async deleteObject(userId: string, key: string): Promise<{ deleted: boolean; key: string }> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException('Object storage is not configured.');
    }
    const cleanKey = (key || '').trim();
    if (
      !cleanKey ||
      cleanKey.includes('..') ||
      (!cleanKey.startsWith(`avatars/${userId}/`) && !cleanKey.startsWith(`chat/${userId}/`))
    ) {
      throw new ForbiddenException('You can only delete your own stored files.');
    }

    const payloadHash = sha256Hex('');
    const { url, headers } = this.signHeaders('DELETE', cleanKey, payloadHash);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const res = await fetch(url, {
        method: 'DELETE',
        headers,
        signal: controller.signal,
      });
      if (!res.ok && res.status !== 404) {
        this.logger.warn(`Object storage DELETE failed with HTTP ${res.status} for ${cleanKey}`);
        throw new ServiceUnavailableException('Failed to delete stored object.');
      }
      return { deleted: true, key: cleanKey };
    } finally {
      clearTimeout(timer);
    }
  }
}
