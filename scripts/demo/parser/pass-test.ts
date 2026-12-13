import { Helper24 } from '../24/utils.js';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { generationJobId: { type: 'string' } },
});

function mockAnswers(): Record<string, { answer: string }> {
  return {
    '4f70f81e-eaed-4446-87a5-4d4bdd78c556': {
      answer:
        'Збирання, обробка, зберігання та передавання інформації, автоматизація виробничих і бізнес-процесів підприємства.',
    },
    '81c455ec-9d0f-4c18-9f74-0ce227bc321f': {
      answer:
        'Інформаційні ресурси, сервери, робочі станції, мережеве обладнання, програмне забезпечення та канали зв’язку.',
    },
    'ec789cce-087f-459a-beaf-2aebfcb55c61': {
      answer:
        'Дослідження загроз інформаційної безпеки, визначення об’єктів захисту та розроблення моделі загроз інформаційно-телекомунікаційної системи підприємства.',
    },
    '7f34ef20-a904-42be-a199-df1f0bbb1e5f': {
      answer:
        'Дані середнього та високого рівня критичності, компрометація яких може призвести до порушення діяльності підприємства.',
    },
    '2ea1cbe6-1a67-40ac-a55f-8850a9dea5df': {
      answer:
        'На звичайних користувачів, користувачів із розширеними повноваженнями та адміністраторів системи.',
    },
    'dc54b918-aa5c-4d98-a42f-dde79f14ece1': {
      answer:
        'Розмежування прав доступу, автентифікація користувачів, антивірусний захист, міжмережеві екрани, резервне копіювання, шифрування та моніторинг подій безпеки.',
    },
    'bd7b7299-ed11-410c-ac52-5cb8ffec18f0': {
      answer:
        'Персональні дані працівників, фінансова, бухгалтерська, виробнича, технологічна та службова інформація.',
    },
    '63d14a1d-e558-4403-a36c-cbf56e97220c': {
      answer:
        'Керування обліковими записами, правами доступу, мережевою інфраструктурою, налаштуваннями безпеки та забезпечення стабільної роботи системи.',
    },
    'fc555278-2bdf-4bc2-a8b9-b03952933bcc': {
      answer:
        'Сервери, робочі станції, маршрутизатори, комутатори, бази даних, програмне забезпечення та канали передавання інформації.',
    },
    'b8de519c-35ba-49b5-b6f5-097cb192d4ef': {
      answer:
        'Фінансові збитки, витік конфіденційної інформації, порушення виробничих процесів, репутаційні втрати та несанкціонована модифікація даних.',
    },
  };
}

async function main() {
  if (!values.generationJobId) {
    throw new Error('generationJobId is required');
  }

  const helper = new Helper24();
  const signIn = await helper.signIn();

  if (!signIn.ok || !('data' in signIn)) {
    throw new Error('Sign-in failed');
  }

  const { accessToken } = signIn.data;
  const { testId } = await helper.getTestStatus(
    values.generationJobId,
    accessToken,
  );

  if (!testId) {
    throw new Error('Test is not ready');
  }

  const test = await helper.getTest(testId, accessToken);

  console.dir(test, { depth: null });

  const answers = mockAnswers();
  // console.log(answers);

  // console.dir(await helper.passTest(testId, answers, accessToken), {
  //   depth: null,
  // });
}

await main();
