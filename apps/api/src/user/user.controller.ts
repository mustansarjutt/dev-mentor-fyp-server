import {
  Controller,
  Delete,
  Get,
  ParseFilePipeBuilder,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser, type AuthUser } from '../auth';
import { AVATAR_FILE_TYPES, AVATAR_MAX_BYTES } from './user.constants';
import { UserService } from './user.service';

@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('me')
  getMe(@CurrentUser('id') userId: string) {
    return this.userService.getMe(userId);
  }

  @Put('me/avatar')
  @UseInterceptors(
    FileInterceptor('avatar', {
      limits: { fileSize: AVATAR_MAX_BYTES, files: 1 },
    }),
  )
  updateAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addFileTypeValidator({
          fileType: AVATAR_FILE_TYPES,
          errorMessage: 'Avatar must be a JPEG, PNG or WebP image',
        })
        .build(),
    )
    file: Express.Multer.File,
  ) {
    return this.userService.updateAvatar(user, file);
  }

  @Delete('me/avatar')
  removeAvatar(@CurrentUser() user: AuthUser) {
    return this.userService.removeAvatar(user);
  }
}
