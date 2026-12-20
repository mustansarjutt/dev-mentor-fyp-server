import { collapseWhitespaceToLowerCase } from '@app/common';
import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export const MAX_TAG_NAME_LENGTH = 40;

export function IsTagName() {
  return applyDecorators(
    Transform(collapseWhitespaceToLowerCase),
    IsString(),
    IsNotEmpty(),
    MaxLength(MAX_TAG_NAME_LENGTH),
  );
}
