import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '../../auth/decorators/public.decorator';
import { ArticlesService } from './articles.service';
import { GetArticlesQueryDto } from './dto/get-articles-query.dto';

@Controller('readonly/articles')
export class ArticlesController {
  constructor(private readonly articlesService: ArticlesService) {}

  @Public()
  @Get()
  getArticles(@Query() query: GetArticlesQueryDto) {
    return this.articlesService.getArticles(query);
  }

  @Public()
  @Get(':slug')
  getArticleBySlug(@Param('slug') slug: string) {
    return this.articlesService.getArticleBySlug(slug);
  }
}
