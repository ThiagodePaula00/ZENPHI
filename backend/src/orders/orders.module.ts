import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { EmailModule } from '../email/email.module.js';
import { PromotionsModule } from '../promotions/promotions.module.js';
import { QueueModule } from '../queue/queue.module.js';
import { MercadoPagoGateway } from './mercadopago.gateway.js';
import { OrderLockService } from './order-lock.service.js';
import { AdminOrdersController } from './admin-orders.controller.js';
import { OrdersController } from './orders.controller.js';
import { OrdersGateway } from './orders.gateway.js';
import { OrdersService } from './orders.service.js';
import { PAYMENT_GATEWAY, type PaymentGateway } from './payment.gateway.js';
import { PaymentRefundsQueue } from './payment-refunds.queue.js';
import { PaymentRefundsService } from './payment-refunds.service.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { SimulatedPaymentGateway } from './simulated-payment.gateway.js';

@Module({
  imports: [AuthModule, EmailModule, PromotionsModule, QueueModule],
  controllers: [OrdersController, AdminOrdersController, PaymentsController],
  providers: [
    OrdersService,
    OrdersGateway,
    PaymentsService,
    PaymentRefundsQueue,
    PaymentRefundsService,
    OrderLockService,
    {
      provide: PAYMENT_GATEWAY,
      useFactory: (): PaymentGateway => {
        const provider = (process.env.PAYMENT_PROVIDER ?? 'simulated').trim();

        return provider === 'mercadopago'
          ? new MercadoPagoGateway()
          : new SimulatedPaymentGateway();
      },
    },
  ],
  exports: [
    OrdersService,
    PaymentsService,
    PaymentRefundsQueue,
    PaymentRefundsService,
    PAYMENT_GATEWAY,
  ],
})
export class OrdersModule {}
