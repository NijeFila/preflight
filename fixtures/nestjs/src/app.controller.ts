import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get('health')
  health() {
    return { status: 'ok' };
  }

  @Get('slots')
  slots() {
    return [
      { id: 1, time: '09:00', available: true },
      { id: 2, time: '10:00', available: false },
    ];
  }
}
