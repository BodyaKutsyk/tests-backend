import { Injectable } from '@nestjs/common';
import {
  AbortMultipartUploadCommand,
  CompletedPart,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  HeadObjectCommand,
  HeadObjectCommandOutput,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { Env } from '../config/env.schema.js';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import getRandomBase64 from '../utils/get-random-base64.js';
import { Document } from '../entities/document.js';

interface CreatePresignedUrlProps {
  key: string;
  md5: string;
  contentType: string;
}

interface GetMultipartUploadPartsProps {
  uploadId: string;
  storageKey: string;
  parts: number;
}

interface CreateMultipartUploadProps {
  key: string;
  contentType: string;
}

// in seconds
const UPLOAD_URL_EXPIRATION = 300;

export const DEMO_MD5 = 'AAAAAAAAAAAAAAAAAAAAAA==';

@Injectable()
export class StorageService {
  private readonly s3Client: S3Client;
  private readonly presigningClient: S3Client;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService<Env, true>) {
    const bucket = config.get('STORAGE_BUCKET');
    const accessKey = config.get('STORAGE_ACCESS_KEY');
    const secretKey = config.get('STORAGE_SECRET_KEY');
    const region = config.get('AWS_REGION');
    const endpoint = config.get('STORAGE_ENDPOINT');
    const publicEndpoint = config.get('STORAGE_PUBLIC_ENDPOINT');

    this.bucket = bucket;
    const clientOptions = {
      region,
      requestChecksumCalculation: 'WHEN_REQUIRED' as const,
      credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
    };

    this.s3Client = new S3Client({
      ...clientOptions,
      endpoint: endpoint || undefined,
      forcePathStyle: Boolean(endpoint),
    });
    this.presigningClient = publicEndpoint
      ? new S3Client({
          ...clientOptions,
          endpoint: publicEndpoint,
          forcePathStyle: true,
        })
      : this.s3Client;
  }

  generateUploadUrlKey(userId: string, extension: string) {
    const uuid = getRandomBase64();

    return `uploads/${userId}/${uuid}${extension}`;
  }

  async createUploadUrl({ key, md5, contentType }: CreatePresignedUrlProps) {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ContentMD5: md5,
    });

    return getSignedUrl(this.presigningClient, command, {
      expiresIn: md5 === DEMO_MD5 ? 1 : UPLOAD_URL_EXPIRATION,
    });
  }

  async getObject(key: string): Promise<Uint8Array> {
    const object = await this.s3Client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );

    if (!object.Body) {
      throw new Error(`Object ${key} has no body`);
    }

    return object.Body.transformToByteArray();
  }

  async headObject(key: string) {
    return this.s3Client.send(
      new HeadObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }),
    );
  }

  validateUploadedObject(
    object: HeadObjectCommandOutput,
    document: Document,
  ): string[] {
    const errors: string[] = [];

    if (object.ContentLength !== document.size) {
      errors.push('File size mismatch');
    }

    if (object.ContentType !== document.mimeType) {
      errors.push('Content type mismatch');
    }

    return errors;
  }

  async getMultipartUploadParts({
    storageKey,
    uploadId,
    parts,
  }: GetMultipartUploadPartsProps) {
    return Promise.all(
      Array.from({ length: parts }, async (_, index) => {
        const partNumber = index + 1;

        const command = new UploadPartCommand({
          Bucket: this.bucket,
          Key: storageKey,
          UploadId: uploadId,
          PartNumber: partNumber,
        });

        return {
          partNumber,
          uploadUrl: await getSignedUrl(this.presigningClient, command, {
            expiresIn: 300,
          }),
        };
      }),
    );
  }

  createMultipartUpload({ contentType, key }: CreateMultipartUploadProps) {
    return this.s3Client.send(
      new CreateMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
      }),
    );
  }

  abortMultipartUpload(key: string, uploadId: string) {
    return this.s3Client.send(
      new AbortMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
      }),
    );
  }

  async listUploadedParts(key: string, uploadId: string) {
    const parts: Array<{
      PartNumber: number;
      ETag: string;
      Size: number;
    }> = [];

    let marker: string | undefined;

    do {
      const result = await this.s3Client.send(
        new ListPartsCommand({
          Bucket: this.bucket,
          Key: key,
          UploadId: uploadId,
          PartNumberMarker: marker,
        }),
      );

      for (const part of result.Parts ?? []) {
        if (
          part.PartNumber === undefined ||
          !part.ETag ||
          part.Size === undefined
        ) {
          throw new Error('Invalid multipart part metadata');
        }

        parts.push({
          PartNumber: part.PartNumber,
          ETag: part.ETag,
          Size: part.Size,
        });
      }

      if (!result.IsTruncated) {
        break;
      }

      if (result.NextPartNumberMarker === undefined) {
        throw new Error('Missing multipart pagination marker');
      }

      marker = result.NextPartNumberMarker;
    } while (true);

    return parts.sort((a, b) => a.PartNumber - b.PartNumber);
  }

  async completeMultipart(
    key: string,
    uploadId: string,
    parts: CompletedPart[],
  ) {
    return this.s3Client.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: parts,
        },
      }),
    );
  }

  validateMultipartParts(
    parts: Array<{ PartNumber: number; Size: number }>,
    fileSize: number,
    partSize: number,
  ): void {
    if (!Number.isSafeInteger(partSize) || partSize <= 0) {
      throw new Error('Invalid part size');
    }

    const partCount = Math.ceil(fileSize / partSize);

    if (parts.length !== partCount) {
      throw new Error(
        `Some parts are missing. Expected: ${partCount}, received: ${parts.length}`,
      );
    }

    for (const [index, part] of parts.entries()) {
      const partNumber = index + 1;
      const start = index * partSize;
      const expectedSize = Math.min(partSize, fileSize - start);

      if (part.PartNumber !== partNumber || part.Size !== expectedSize) {
        throw new Error(`Invalid part ${partNumber}`);
      }
    }
  }
}
