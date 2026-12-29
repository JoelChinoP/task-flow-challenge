import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { TaskRepository } from './application/task.repository.js';
import { TasksService } from './application/tasks.service.js';
import { TasksController } from './http/tasks.controller.js';
import { PrismaTaskRepository } from './infrastructure/prisma-task.repository.js';

@Module({
  imports: [AuthModule],
  controllers: [TasksController],
  providers: [TasksService, { provide: TaskRepository, useClass: PrismaTaskRepository }],
})
export class TasksModule {}
