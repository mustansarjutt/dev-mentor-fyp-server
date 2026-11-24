import { Controller, Get, Query } from '@nestjs/common';
import { Public } from '../../auth';
import { GetTagsQueryDto } from './dto';
import { TagsService } from './tags.service';

@Controller('readonly/tags')
export class TagsController {
  constructor(private readonly tagsService: TagsService) {}

  @Public()
  @Get()
  getTags(@Query() query: GetTagsQueryDto) {
    return this.tagsService.getTags(query);
  }
}
