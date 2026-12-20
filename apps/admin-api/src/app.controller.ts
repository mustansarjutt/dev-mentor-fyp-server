import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { Public } from './admin/decorators/public.decorator';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get()
  sayHello() {
    return this.appService.sayHello();
  }
}
