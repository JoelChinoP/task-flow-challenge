import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  type Task,
  TASK_STATUSES,
  type TaskStatus,
} from '../domain/task.js';

const Trimmed = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** `IsOptional` would also accept null, which only makes sense for fields that can be cleared. */
const IsOmittable = () => ValidateIf((_request, value) => value !== undefined);

/** The pattern rejects times; the ISO check, days that do not exist. */
const IsCalendarDay = () =>
  applyDecorators(
    Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/, { message: '$property must be a day like 2027-01-31' }),
    IsISO8601({ strict: true }),
  );

class OptionalTaskDetails {
  @Trimmed()
  @IsOptional()
  @IsString()
  @MaxLength(MAX_DESCRIPTION_LENGTH)
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: MAX_DESCRIPTION_LENGTH })
  description?: string | null;

  @IsOptional()
  @IsCalendarDay()
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true, example: '2027-01-31' })
  dueDate?: string | null;
}

export class CreateTaskRequest extends OptionalTaskDetails {
  @Trimmed()
  @IsString()
  @Length(1, MAX_TITLE_LENGTH)
  @ApiProperty({ example: 'Preparar demo', minLength: 1, maxLength: MAX_TITLE_LENGTH })
  title!: string;
}

export class ChangeTaskRequest extends OptionalTaskDetails {
  @Trimmed()
  @IsOmittable()
  @IsString()
  @Length(1, MAX_TITLE_LENGTH)
  @ApiPropertyOptional({ minLength: 1, maxLength: MAX_TITLE_LENGTH })
  title?: string;

  @IsOmittable()
  @IsIn(TASK_STATUSES)
  @ApiPropertyOptional({ enum: TASK_STATUSES })
  status?: TaskStatus;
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

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  dueDate!: string | null;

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
      description: props.description,
      dueDate: props.dueDate,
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
