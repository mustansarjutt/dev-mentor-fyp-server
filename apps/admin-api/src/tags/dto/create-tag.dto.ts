import { IsTagName } from './tag.decorators';

export class CreateTagDto {
  @IsTagName()
  name: string;
}
