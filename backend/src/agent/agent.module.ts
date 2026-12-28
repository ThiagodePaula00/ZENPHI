import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { CartModule } from '../cart/cart.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { AgentController } from './agent.controller.js';
import { AgentService } from './agent.service.js';
import { AgentSessionService } from './agent-session.service.js';
import { AgentToolsService } from './agent-tools.service.js';
import { GeminiClient } from './gemini.client.js';

@Module({
  imports: [AuthModule, CatalogModule, CartModule, OrdersModule],
  controllers: [AgentController],
  providers: [
    AgentService,
    AgentSessionService,
    AgentToolsService,
    GeminiClient,
  ],
})
export class AgentModule {}
