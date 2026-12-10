import { Helper24 } from '../24/utils.js';
import { randomUUID } from 'crypto';
import { QuestionType } from '../../../src/types/temporary.js';
import { readFile } from 'node:fs/promises';
import { DocumentStatus } from '../../../src/entities/document.js';
import createMd5FromFile from '../../../src/utils/create-md5-from-file.js';

async function main() {
  const helper = new Helper24();

  try {
    await helper.dataSource.initialize();
    const signUpResult = await helper.signIn();

    if (!signUpResult.ok || !('data' in signUpResult)) {
      throw new Error(`Sign-in failed`);
    }

    const { accessToken } = signUpResult.data;

    const path = new URL('./mock.pdf', import.meta.url);

    const fileName = 'mock.pdf';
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

    console.log(results);

    if (!results.ok || !('data' in results)) {
      throw new Error('failed to upload');
    }

    const intent = results.data[0];

    if (intent.status !== 'completed') {
      if (!intent || !('uploadUrl' in intent)) {
        throw new Error('Failed to create upload URL');
      }

      const upload = await helper.putToS3(intent.uploadUrl, buffer, {
        'Content-Type': documents[0].contentType,
        'Content-MD5': contentMd5,
      });
      if (upload.status < 200 || upload.status >= 300) {
        throw new Error(`Upload failed (${upload.status})`);
      }

      const commit = await helper.bulkCommit([intent.id], accessToken);
      if (
        !commit.ok ||
        !('data' in commit) ||
        commit.data[0]?.status !== DocumentStatus.Completed
      ) {
        throw new Error('Failed to commit document');
      }
    }

    const ids = [intent.id];

    const result = await helper.createTest(
      {
        files: ids,
        questionType: QuestionType.OpenEnded,
        questionCount: 10,
      },
      randomUUID(),
      accessToken,
    );
    console.log(result);
  } catch (e) {
    console.log(e);
  } finally {
    await helper.dataSource.destroy();
  }
}

await main();
