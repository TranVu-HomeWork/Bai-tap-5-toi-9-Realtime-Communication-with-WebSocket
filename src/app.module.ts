import { DispatchGateway } from './dispatch/dispatch.gateway.js';
import { DispatchController } from './dispatch/dispatch.controller.js';
import { DispatchService } from './dispatch/dispatch.service.js';
import { DashboardController } from './dashboard/dashboard.controller.js';
import { DashboardService } from './dashboard/dashboard.service.js';
import { ChatController } from './chat/chat.controller.js';
import { ChatGateway } from './chat/chat.gateway.js';
import { DriverGateway } from './driver/driver.gateway.js';
import { Module } from '@nestjs/common';
import { OrderGateway } from './order/order.gateway.js';

@Module({
  imports: [],
  controllers: [DispatchController, ChatController, DashboardController],
  providers: [
    DispatchService,
    DispatchGateway,
    OrderGateway,
    DriverGateway,
    ChatGateway,
    DashboardService,
  ],
})
export class AppModule {}
