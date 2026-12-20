import { IsTagName } from './tag.decorators';

export class UpdateTagDto {
  @IsTagName()
  name: string;
}
