import { Helper24 } from '../24/utils.js';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { generationJobId: { type: 'string' } },
});

async function main() {
  if (!values.generationJobId) throw new Error('generationJobId is required');

  const helper = new Helper24();
  const signIn = await helper.signIn();
  if (!signIn.ok || !('data' in signIn)) throw new Error('Sign-in failed');

  const { accessToken } = signIn.data;
  const { testId } = await helper.getTestStatus(
    values.generationJobId,
    accessToken,
  );
  if (!testId) throw new Error('Test is not ready');

  const test = await helper.getTest(testId, accessToken);

  console.log(test);

  const answers = Object.fromEntries(
    test.questions.map((question) => {
      const options = question.answerOptions;

      if (!options?.length) return [question.id, { answer: 'I do not know' }];

      const answer = options[Math.floor(Math.random() * options.length)];
      return [question.id, { answerId: answer.id }];
    }),
  );

  console.log(answers);

  console.dir(await helper.passTest(testId, answers, accessToken), {
    depth: null,
  });
}

await main();
