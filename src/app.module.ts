import { DriverGateway } from './driver/driver.gateway.js';
import { Module } from '@nestjs/common';
import { OrderGateway } from './order/order.gateway.js';

@Module({
  imports: [],
  controllers: [],
  providers: [OrderGateway, DriverGateway],
})
export class AppModule {}
