import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CreateTagDto, ListTagsDto, UpdateTagDto } from './dto';
import { TagsService } from './tags.service';

@Controller('tag')
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Post()
  createTag(@Body() dto: CreateTagDto) {
    return this.tagsService.createTag(dto);
  }

  @Get()
  getTags(@Query() query: ListTagsDto) {
    return this.tagsService.getTags(query);
  }

  @Get(':id')
  getTag(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.tagsService.getTag(id);
  }

  @Patch(':id')
  updateTag(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateTagDto,
  ) {
    return this.tagsService.updateTag(id, dto);
  }

  @Delete(':id')
  deleteTag(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.tagsService.deleteTag(id);
  }
}
