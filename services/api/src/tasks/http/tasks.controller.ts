import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Authenticated, CurrentUserId } from '../../auth/http/authenticated.js';
import { ErrorResponse } from '../../http/error.response.js';
import { TasksService } from '../application/tasks.service.js';
import {
  ChangeTaskRequest,
  CreateTaskRequest,
  ListTasksQuery,
  TaskListResponse,
  TaskResponse,
} from './tasks.dto.js';

@ApiTags('tasks')
@Authenticated()
@ApiBadRequestResponse({ type: ErrorResponse })
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @ApiOkResponse({ type: TaskListResponse })
  async list(
    @CurrentUserId() userId: string,
    @Query() { status }: ListTasksQuery,
  ): Promise<TaskListResponse> {
    const tasks = await this.tasks.list(userId, status);
    return { items: tasks.map((task) => TaskResponse.from(task)) };
  }

  @Post()
  @ApiCreatedResponse({ type: TaskResponse })
  async create(
    @CurrentUserId() userId: string,
    @Body() { title, description = null, dueDate = null }: CreateTaskRequest,
  ): Promise<TaskResponse> {
    return TaskResponse.from(await this.tasks.create(userId, { title, description, dueDate }));
  }

  @Patch(':id')
  @ApiOkResponse({ type: TaskResponse })
  @ApiNotFoundResponse({ type: ErrorResponse, description: 'TASK_NOT_FOUND' })
  async change(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() changes: ChangeTaskRequest,
  ): Promise<TaskResponse> {
    return TaskResponse.from(await this.tasks.change(userId, id, changes));
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ type: ErrorResponse, description: 'TASK_NOT_FOUND' })
  async delete(
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.tasks.delete(userId, id);
  }
}
