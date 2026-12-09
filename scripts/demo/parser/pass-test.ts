import { Helper24 } from '../24/utils.js';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { generationJobId: { type: 'string' } },
});

function mockAnswers(): Record<string, { answer: string }> {
  return {
    'd49ab958-abde-42f2-9ac4-516a67176443': {
      answer:
        'Землетруси, повені, пожежі, блискавки, урагани та інші стихійні лиха.',
    },
    '2c3a1ed2-7b63-40d9-a45f-cd1fcfff59a0': {
      answer:
        'Природні явища, діяльність людей, відмови технічних засобів, збої програмного забезпечення та зовнішні впливи.',
    },
    '3f69b2b1-2d3d-4889-ad71-591ccc155bbd': {
      answer:
        'Взаємодія із зовнішнім середовищем є необхідною умовою функціонування об’єкта, але водночас створює потенційні загрози його безпеці.',
    },
    'eddead20-f788-4d75-9c46-fc66cd5d7baa': {
      answer: 'На навмисні та ненавмисні загрози.',
    },
    'b51e3336-02df-48df-bf1f-4abdf374442a': {
      answer:
        'Загроза інформації — це потенційна можливість порушення її захищеності внаслідок дестабілізуючого впливу.',
    },
    'd2b3c63a-8577-4ccf-8b7c-5ce348631995': {
      answer:
        'Проблема полягає у складності прогнозування критичних ситуацій та оцінювання їхніх наслідків.',
    },
    'c2fc6792-0fad-4bf1-a21a-c3ab2cc0c5f0': {
      answer:
        'Апаратні відмови, програмні помилки, перебої електроживлення та порушення роботи каналів зв’язку.',
    },
    'a4de0c9b-53ef-4c42-8f86-4a0d6175c963': {
      answer:
        'Забезпечення стабільного функціонування, досягнення поставлених цілей та збереження власної безпеки.',
    },
    '48d9d2a2-eec7-42e0-861f-b731cfb4fdd0': {
      answer:
        'Втрата, знищення, спотворення, блокування та розголошення інформації.',
    },
    'fd6bbb30-cc41-4836-940f-1646b9a8e485': {
      answer:
        'Визначення загроз, розроблення системи захисту, впровадження захисних заходів та контроль їхньої ефективності.',
    },
  };
}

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

  // const answers = Object.fromEntries(
  //   test.questions.map((question) => {
  //     const options = question.answerOptions;
  //
  //     if (!options?.length) return [question.id, { answer: 'I do not know' }];
  //
  //     const answer = options[Math.floor(Math.random() * options.length)];
  //     return [question.id, { answerId: answer.id }];
  //   }),
  // );

  const answers = mockAnswers();
  // console.log(answers);

  console.dir(await helper.passTest(testId, answers, accessToken), {
    depth: null,
  });
}

await main();
