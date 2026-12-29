import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';

import {
  CurrentUser,
  JwtAuthGuard,
  OriginGuard,
  type AuthUser,
} from '../auth/guards.js';
import { VerifiedEmailGuard } from '../auth/verified-email.guard.js';
import {
  UserRateLimit,
  UserRateLimitGuard,
} from '../common/user-rate-limit.guard.js';
import { AgentChatDto } from './agent.dto.js';
import { AgentService } from './agent.service.js';

@Controller('agent')
@UseGuards(JwtAuthGuard, OriginGuard, UserRateLimitGuard)
@UserRateLimit({
  scope: 'agent-user-min',
  limitEnv: 'RL_AGENT_USER_LIMIT',
  limit: 20,
  windowEnv: 'RL_AGENT_USER_WINDOW_SECONDS',
  windowSeconds: 60,
})
export class AgentController {
  constructor(private readonly agent: AgentService) {}

  @Post('chat')
  @HttpCode(200)
  @UseGuards(VerifiedEmailGuard)
  chat(@CurrentUser() user: AuthUser, @Body() dto: AgentChatDto) {
    return this.agent.chat(
      { userId: user.id, email: user.email, name: user.name },
      dto.sessionId,
      dto.message,
    );
  }

  @Delete('sessions/:sessionId')
  @HttpCode(200)
  async deleteSession(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    await this.agent.deleteSession(user.id, sessionId);
    return { deleted: true };
  }
}
