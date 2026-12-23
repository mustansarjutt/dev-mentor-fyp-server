import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseFilePipeBuilder,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentAdmin } from '../admin/decorators/current-admin.decorator';
import {
  ARTICLE_IMAGE_FILE_TYPES,
  ARTICLE_IMAGE_MAX_BYTES,
} from './articles.constants';
import { ArticlesService } from './articles.service';
import { CreateArticleDto } from './dto/create-article.dto';
import { ListArticlesQueryDto } from './dto/list-articles-query.dto';
import { UpdateArticleDto } from './dto/update-article.dto';

const imageUpload = (field: string) =>
  FileInterceptor(field, {
    limits: { fileSize: ARTICLE_IMAGE_MAX_BYTES, files: 1 },
  });

const imageFilePipe = () =>
  new ParseFilePipeBuilder()
    .addFileTypeValidator({
      fileType: ARTICLE_IMAGE_FILE_TYPES,
      errorMessage: 'Image must be a JPEG, PNG, WebP or GIF file',
    })
    .build();

@Controller('article')
export class ArticlesController {
  constructor(private readonly articlesService: ArticlesService) {}

  @Post()
  createArticle(
    @CurrentAdmin('id') adminId: string,
    @Body() dto: CreateArticleDto,
  ) {
    return this.articlesService.createArticle(adminId, dto);
  }

  @Post('images')
  @UseInterceptors(imageUpload('image'))
  uploadContentImage(@UploadedFile(imageFilePipe()) file: Express.Multer.File) {
    return this.articlesService.uploadContentImage(file);
  }

  @Get()
  getArticles(@Query() query: ListArticlesQueryDto) {
    return this.articlesService.getArticles(query);
  }

  @Get(':id')
  getArticle(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.articlesService.getArticle(id);
  }

  @Patch(':id')
  updateArticle(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateArticleDto,
  ) {
    return this.articlesService.updateArticle(id, dto);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  publishArticle(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.articlesService.publishArticle(id);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  archiveArticle(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.articlesService.archiveArticle(id);
  }

  @Delete(':id')
  deleteArticle(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.articlesService.deleteArticle(id);
  }

  @Put(':id/cover')
  @UseInterceptors(imageUpload('cover'))
  updateCover(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @UploadedFile(imageFilePipe()) file: Express.Multer.File,
  ) {
    return this.articlesService.updateCover(id, file);
  }

  @Delete(':id/cover')
  removeCover(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.articlesService.removeCover(id);
  }
}
