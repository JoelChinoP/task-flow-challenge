import { Controller, Get, Logger } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../database/prisma.service.js';
import { ErrorResponse } from '../http/error.response.js';
import { AppError } from '../shared/app-error.js';

class DatabaseUnavailableError extends AppError {
  readonly code = 'SERVICE_UNAVAILABLE';

  constructor() {
    super('Database is unavailable');
  }
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOkResponse({ schema: { example: { status: 'ok' } } })
  @ApiServiceUnavailableResponse({ type: ErrorResponse })
  async check(): Promise<{ status: 'ok' }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      this.logger.warn(`Database check failed: ${error instanceof Error ? error.message : error}`);
      throw new DatabaseUnavailableError();
    }
    return { status: 'ok' };
  }
}
