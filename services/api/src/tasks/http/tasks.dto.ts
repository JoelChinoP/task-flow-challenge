import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { MAX_TITLE_LENGTH, type Task, TASK_STATUSES, type TaskStatus } from '../domain/task.js';

export class CreateTaskRequest {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, MAX_TITLE_LENGTH)
  @ApiProperty({ example: 'Preparar demo', minLength: 1, maxLength: MAX_TITLE_LENGTH })
  title!: string;
}

export class ChangeStatusRequest {
  @IsIn(TASK_STATUSES)
  @ApiProperty({ enum: TASK_STATUSES })
  status!: TaskStatus;
}

export class ListTasksQuery {
  @IsOptional()
  @IsIn(TASK_STATUSES)
  @ApiPropertyOptional({ enum: TASK_STATUSES })
  status?: TaskStatus;
}

export class TaskResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Preparar demo' })
  title!: string;

  @ApiProperty({ enum: TASK_STATUSES })
  status!: TaskStatus;

  @ApiProperty({ example: 1 })
  version!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt!: string | null;

  static from({ props }: Task): TaskResponse {
    return {
      id: props.id,
      title: props.title,
      status: props.status,
      version: props.version,
      createdAt: props.createdAt.toISOString(),
      updatedAt: props.updatedAt.toISOString(),
      completedAt: props.completedAt?.toISOString() ?? null,
    };
  }
}

export class TaskListResponse {
  @ApiProperty({ type: [TaskResponse] })
  items!: TaskResponse[];
}
