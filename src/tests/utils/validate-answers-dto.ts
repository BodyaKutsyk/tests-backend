import { SubmitTestAttemptDto } from '../types/tests-request.dto.js';

export default function validateAnswersDto({
  answers,
}: SubmitTestAttemptDto): boolean {
  let isValid = true;

  if (!answers.size) {
    return false;
  }

  answers.forEach((answer) => {
    if (!('answerId' in answer) && !('answer' in answer)) {
      isValid = false;
    }
  });

  return isValid;
}
