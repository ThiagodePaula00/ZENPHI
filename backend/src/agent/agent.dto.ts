import { Transform } from 'class-transformer';
import { IsString, IsUUID, Length } from 'class-validator';

import { AGENT_MAX_MESSAGE_LENGTH } from './agent.constants.js';
import { normalizeAgentMessage } from './agent-input.js';

export class AgentChatDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeAgentMessage(value) : value,
  )
  @IsString({ message: 'Mensagem inválida.' })
  @Length(1, AGENT_MAX_MESSAGE_LENGTH, {
    message: `A mensagem deve ter entre 1 e ${AGENT_MAX_MESSAGE_LENGTH} caracteres.`,
  })
  message!: string;

  /** UI conversation id. Scoped by the authenticated user on the server. */
  @IsUUID('4', { message: 'Sessão inválida.' })
  sessionId!: string;
}
