import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ErrorResponse {
  @ApiProperty({ example: 400 })
  statusCode!: number;

  @ApiProperty({ example: 'VALIDATION_ERROR' })
  code!: string;

  @ApiProperty({ example: 'Request validation failed' })
  message!: string;

  @ApiProperty({ description: 'Also in the X-Request-Id header and in the logs' })
  traceId!: string;

  @ApiPropertyOptional({ type: [String], description: 'Only present with VALIDATION_ERROR' })
  details?: string[];
}
