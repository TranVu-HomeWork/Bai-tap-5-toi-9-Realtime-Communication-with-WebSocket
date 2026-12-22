import { Controller, Get, Header, Res } from '@nestjs/common';
import type { Response } from 'express';
import { readFileSync } from 'node:fs';
import { DashboardService } from './dashboard.service.js';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  page() {
    return readFileSync('client/dashboard.html', 'utf8');
  }
  @Get('stream')
  stream(@Res() response: Response) {
    this.dashboard.subscribe(response);
  }
}
