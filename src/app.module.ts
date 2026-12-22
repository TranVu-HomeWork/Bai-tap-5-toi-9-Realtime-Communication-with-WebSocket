import { ChatController } from './chat/chat.controller.js';
import { ChatGateway } from './chat/chat.gateway.js';
import { DriverGateway } from './driver/driver.gateway.js';
import { Module } from '@nestjs/common';
import { OrderGateway } from './order/order.gateway.js';

@Module({
  imports: [],
  controllers: [ChatController],
  providers: [OrderGateway, DriverGateway, ChatGateway],
})
export class AppModule {}
