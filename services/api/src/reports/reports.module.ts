import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ReportGateway } from './application/report.gateway.js';
import { ReportsController } from './http/reports.controller.js';
import { GrpcReportGateway } from './infrastructure/grpc-report.gateway.js';

@Module({
  imports: [AuthModule],
  controllers: [ReportsController],
  providers: [{ provide: ReportGateway, useClass: GrpcReportGateway }],
})
export class ReportsModule {}
