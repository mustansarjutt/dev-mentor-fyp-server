import {
  BadRequestException,
  ValidationPipe,
  type ArgumentMetadata,
} from '@nestjs/common';
import { UpsertArticleFeedbackDto } from './upsert-article-feedback.dto';

describe('UpsertArticleFeedbackDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });
  const metadata: ArgumentMetadata = {
    type: 'body',
    metatype: UpsertArticleFeedbackDto,
  };
  const validate = (body: object) =>
    pipe.transform(body, metadata) as Promise<UpsertArticleFeedbackDto>;

  it.each([
    [{ helpful: true }, { helpful: true }],
    [{ helpful: 'false' }, { helpful: false }],
    [
      { helpful: false, comment: '  Needs sources  ' },
      { helpful: false, comment: 'Needs sources' },
    ],
    [
      { helpful: true, comment: '   ' },
      { helpful: true, comment: undefined },
    ],
    [
      { helpful: true, comment: null },
      { helpful: true, comment: null },
    ],
    [
      { helpful: true, comment: 'a'.repeat(1000) },
      { helpful: true, comment: 'a'.repeat(1000) },
    ],
  ])('accepts %p', async (body, expected) => {
    await expect(validate(body)).resolves.toEqual(expected);
  });

  it.each([
    {},
    { helpful: 'yes' },
    { helpful: 1 },
    { helpful: null },
    { helpful: true, comment: 'a'.repeat(1001) },
    { helpful: true, rating: 5 },
    { helpful: true, userId: 'someone-else' },
  ])('rejects %p', async (body) => {
    await expect(validate(body)).rejects.toBeInstanceOf(BadRequestException);
  });
});
