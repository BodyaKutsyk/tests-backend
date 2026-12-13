import { Helper24, UploadFileMultipartResponse } from '../24/utils.js';
import { randomUUID } from 'crypto';
import { QuestionType } from '../../../src/types/temporary.js';
import { readFile } from 'node:fs/promises';
import { DocumentUploadType } from '../../../src/entities/document.js';
import createMd5FromFile from '../../../src/utils/create-md5-from-file.js';

async function main() {
  const helper = new Helper24();

  try {
    await helper.dataSource.initialize();
    const signUpResult = await helper.signIn();

    if (!signUpResult.ok || !('data' in signUpResult)) {
      console.log(signUpResult);

      throw new Error(`Sign-in failed`);
    }

    const { accessToken } = signUpResult.data;

    const path = new URL('./large.pdf', import.meta.url);

    const fileName = 'large.pdf';
    const contentMd5 = await createMd5FromFile(path);
    const buffer = await readFile(path);

    const documents = [
      {
        name: fileName,
        contentType: 'application/pdf',
        // contentType:
        //   'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: buffer.length,
        clientId: randomUUID(),
        contentMd5,
      },
      // {
      //   name: fileName,
      //   contentType: 'application/pdf',
      //   size: buffer.length,
      //   clientId: randomUUID(),
      //   contentMd5,
      // },
    ];

    const results = await helper.intentUploads({ documents }, accessToken);

    console.dir(results, { depth: null });

    if (!results.ok || !('data' in results)) {
      throw new Error('Failed to intend upload');
    }

    const intendUpload = results.data[0] as UploadFileMultipartResponse;

    // if (
    //   intendUpload.status !== 'pending' ||
    //   intendUpload.type !== DocumentUploadType.Multipart
    // ) {
    //   throw new Error('Invalid upload type');
    // }

    const blob = new Blob([buffer], { type: 'application/octet-stream' });
    const documentIdsToCommit: string[] = [];

    for (const result of results.data) {
      const document = documents.find(
        (document) => document.clientId === result.clientId,
      );

      if (!document) {
        throw new Error(
          `Document with clientId: ${result.clientId} doesn't exist`,
        );
      }

      if ('type' in result && result.type === DocumentUploadType.Multipart) {
        await helper.uploadMultipart(
          blob,
          result as UploadFileMultipartResponse,
        );
        documentIdsToCommit.push(result.id);
      }
    }

    // const intent = results.data[0];
    //
    // if (intent.status !== 'completed') {
    //   if (!intent || !('uploadUrl' in intent)) {
    //     throw new Error('Failed to create upload URL');
    //   }
    //
    //   const upload = await helper.putToS3(intent.uploadUrl, buffer, {
    //     'Content-Type': documents[0].contentType,
    //     'Content-MD5': contentMd5,
    //   });
    //   if (upload.status < 200 || upload.status >= 300) {
    //     throw new Error(`Upload failed (${upload.status})`);
    //   }

    const commit = await helper.bulkCommit(documentIdsToCommit, accessToken);

    // const commit = await helper.bulkCommit([intent.id], accessToken);
    //   if (
    //     !commit.ok ||
    //     !('data' in commit) ||
    //     commit.data[0]?.status !== DocumentStatus.Completed
    //   ) {
    //     throw new Error('Failed to commit document');
    //   }
    // }
    //
    // if (!commit.ok || !('data' in commit)) {
    //   throw new Error('Failed to cmmmit');
    // }

    const firstDocument = results.data[0];

    if (!firstDocument || !('id' in firstDocument)) {
      throw new Error('Upload intent did not return a document ID');
    }

    const documentId = firstDocument.id;
    const headers = { Authorization: `Bearer ${accessToken}` };
    const deadline = Date.now() + 10 * 60_000;
    let sectionId: string | undefined;

    while (Date.now() < deadline) {
      const result = await helper.get<{
        status: string;
        error?: string;
        sections: Array<{
          id: string;
          title: string;
          level: number;
          pageStart?: number;
        }>;
      }>(`/test-materials/${documentId}/sections`, headers);

      if (result.status !== 200 || typeof result.data === 'string') {
        throw new Error(`Section request failed: ${JSON.stringify(result)}`);
      }

      const data = result.data;

      if (data.status === 'failed') {
        throw new Error(`Parsing failed: ${data.error}`);
      }

      if (data.status === 'needs_index') {
        const indexed = await helper.post(
          `/test-materials/${documentId}/reindex`,
          {},
          headers,
        );

        if (!indexed.ok) {
          throw new Error(`Indexing failed: ${JSON.stringify(indexed)}`);
        }

        continue;
      }

      if (data.status === 'ready') {
        console.table(
          data.sections.map(({ title, level, pageStart }) => ({
            title,
            level,
            page: pageStart,
          })),
        );
        sectionId = data.sections.find((section) =>
          /мережева\s+модель\s+osi/iu.test(section.title),
        )?.id;
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    if (!sectionId) {
      throw new Error('OSI section was not found before the deadline');
    }

    const result = await helper.createTest(
      {
        files: [documentId],
        questionType: QuestionType.MultipleChoice,
        questionCount: 10,
        sections: [{ documentId, sectionIds: [sectionId] }],
      },
      randomUUID(),
      accessToken,
      process.env.RUN_AI !== 'true',
    );

    console.log(
      'Created job:',
      result,
      '(set RUN_AI=true to publish for generation)',
    );
  } catch (e) {
    console.log(e);
  } finally {
    await helper.dataSource.destroy();
  }
}

await main();
