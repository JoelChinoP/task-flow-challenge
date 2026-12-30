import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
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

/**
 * These validators count UTF-16 units, and the domain counts characters, like PostgreSQL: an
 * emoji is one character and two units. Here the size is only bounded; the domain is exact.
 */
const utf16Units = (characters: number) => characters * 2;

/** `IsOptional` would also accept null, which only makes sense for fields that can be cleared. */
const IsOmittable = () => ValidateIf((_request, value) => value !== undefined);

/** The time zone is required: without it, the instant would depend on the server. */
const IsInstant = () =>
  applyDecorators(
    Matches(/^[12]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/, {
      message: '$property must be a date and time with its zone, like 2027-01-31T17:30:00Z',
    }),
    IsISO8601({ strict: true }),
  );

class OptionalTaskDetails {
  @Trimmed()
  @IsOptional()
  @IsString()
  @MaxLength(utf16Units(MAX_DESCRIPTION_LENGTH))
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: MAX_DESCRIPTION_LENGTH })
  description?: string | null;

  @IsOptional()
  @IsInstant()
  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2027-01-31T17:30:00Z',
  })
  dueAt?: string | null;
}

export class CreateTaskRequest extends OptionalTaskDetails {
  @Trimmed()
  @IsString()
  @Length(1, utf16Units(MAX_TITLE_LENGTH))
  @ApiProperty({ example: 'Preparar demo', minLength: 1, maxLength: MAX_TITLE_LENGTH })
  title!: string;
}

export class ChangeTaskRequest extends OptionalTaskDetails {
  @Trimmed()
  @IsOmittable()
  @IsString()
  @Length(1, utf16Units(MAX_TITLE_LENGTH))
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

  @IsOptional()
  @IsIn(['true', 'false'])
  @ApiPropertyOptional({ type: Boolean, description: 'Only pending tasks past their due date' })
  overdue?: 'true' | 'false';

  @Trimmed()
  @IsOptional()
  @MaxLength(100)
  @Matches(/^[^\0]*$/, { message: 'search has invalid characters' })
  @ApiPropertyOptional({ maxLength: 100, description: 'Text in the title or the description' })
  search?: string;

  @IsIn(['recent', 'due'])
  @ApiPropertyOptional({ enum: ['recent', 'due'] })
  sort: 'recent' | 'due' = 'recent';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @ApiPropertyOptional({ minimum: 1 })
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @ApiPropertyOptional({ minimum: 1, maximum: 100 })
  pageSize: number = 10;
}

export class TaskResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Preparar demo' })
  title!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  dueAt!: string | null;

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
      dueAt: props.dueAt?.toISOString() ?? null,
      status: props.status,
      version: props.version,
      createdAt: props.createdAt.toISOString(),
      updatedAt: props.updatedAt.toISOString(),
      completedAt: props.completedAt?.toISOString() ?? null,
    };
  }
}

class TaskCounts {
  @ApiProperty()
  all!: number;

  @ApiProperty()
  pending!: number;

  @ApiProperty()
  overdue!: number;

  @ApiProperty()
  completed!: number;
}

export class TaskListResponse {
  @ApiProperty({ type: [TaskResponse] })
  items!: TaskResponse[];

  @ApiProperty({ description: 'The last page when the requested one does not exist' })
  page!: number;

  @ApiProperty({ description: 'Tasks that match the filters, in all pages' })
  total!: number;

  @ApiProperty({ type: TaskCounts, description: 'Every task of the user, whatever the filters' })
  counts!: TaskCounts;
}
