import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Authenticated, CurrentUserId } from '../../auth/http/authenticated.js';
import { ErrorResponse } from '../../http/error.response.js';
import { ReportGateway } from '../application/report.gateway.js';

class ReportResponse {
  @ApiProperty({ example: 1 })
  pendingTasks!: number;

  @ApiProperty({ example: 2 })
  completedTasks!: number;

  @ApiProperty({ type: Number, example: 900, nullable: true })
  averageResolutionSeconds!: number | null;

  @ApiProperty({ format: 'date-time' })
  generatedAt!: string;
}

@ApiTags('reports')
@Authenticated()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportGateway) {}

  @Get('summary')
  @ApiOkResponse({ type: ReportResponse })
  @ApiServiceUnavailableResponse({ type: ErrorResponse, description: 'REPORT_UNAVAILABLE' })
  async getSummary(@CurrentUserId() userId: string): Promise<ReportResponse> {
    const report = await this.reports.getReport(userId);
    return { ...report, generatedAt: report.generatedAt.toISOString() };
  }
}
