import { Module } from '@nestjs/common';
import { ArticlesController } from './articles/articles.controller';
import { ArticlesService } from './articles/articles.service';
import { TagsController } from './tags/tags.controller';
import { TagsService } from './tags/tags.service';

@Module({
  controllers: [TagsController, ArticlesController],
  providers: [TagsService, ArticlesService],
  exports: [TagsService],
})
export class ReadonlyModules {}
