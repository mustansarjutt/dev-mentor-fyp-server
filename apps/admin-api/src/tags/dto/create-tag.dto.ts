import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CreateTagDto {
  @Transform(({ value }) => value?.trim()?.replace(/\s+/g, ' ')?.toLowerCase())
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name: string;
}
