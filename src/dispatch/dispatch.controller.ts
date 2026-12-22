import { Controller, Get, Header } from '@nestjs/common';
import { readFileSync } from 'node:fs';
@Controller('dispatch')
export class DispatchController {
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  page() {
    return readFileSync('client/dispatch.html', 'utf8');
  }
}
