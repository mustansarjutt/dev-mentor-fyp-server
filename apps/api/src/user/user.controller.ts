import { UserRole } from '@app/prisma';
import {
  Body,
  Controller,
  Delete,
  Get,
  ParseFilePipeBuilder,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthUser } from '../auth/auth.types';
import { MentorApplicationDto } from './dto/mentor-application.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { AVATAR_FILE_TYPES, AVATAR_MAX_BYTES } from './user.constants';
import { UserService } from './user.service';

@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('me')
  getMe(@CurrentUser() user: AuthUser) {
    return this.userService.getMe(user.id);
  }

  @Patch('me')
  updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.userService.updateProfile(user, dto);
  }

  @Roles(UserRole.SENIOR_MENTOR)
  @Post('me/mentor-application')
  submitMentorApplication(
    @CurrentUser() user: AuthUser,
    @Body() dto: MentorApplicationDto,
  ) {
    return this.userService.submitMentorApplication(user, dto);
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
