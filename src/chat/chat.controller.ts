import { Controller, Get, Header } from '@nestjs/common';
import { readFileSync } from 'node:fs';

@Controller('support')
export class ChatController {
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  page() {
    return readFileSync('client/chat.html', 'utf8');
  }
}
