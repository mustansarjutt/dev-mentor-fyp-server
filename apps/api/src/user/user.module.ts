import { CloudinaryModule } from '@app/cloudinary';
import { Module } from '@nestjs/common';
import { UserController } from './user.controller';
import { UserService } from './user.service';

@Module({
  imports: [CloudinaryModule],
  controllers: [UserController],
  providers: [UserService],
})
export class UserModule {}
