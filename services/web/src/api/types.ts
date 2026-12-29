export type TaskStatus = 'PENDING' | 'COMPLETED';

export interface Credentials {
  email: string;
  password: string;
}

export interface SessionResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: { id: string; email: string };
}

export interface TaskDetails {
  title: string;
  description: string | null;
  /** Instant in ISO 8601. */
  dueAt: string | null;
}

export type TaskChanges = Partial<TaskDetails & { status: TaskStatus }>;

export interface Task extends TaskDetails {
  id: string;
  status: TaskStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export type TaskFilter = 'ALL' | 'OVERDUE' | TaskStatus;

export interface TaskQuery {
  filter: TaskFilter;
  search: string;
  sort: 'recent' | 'due';
  page: number;
}

export interface TaskCounts {
  all: number;
  pending: number;
  overdue: number;
  completed: number;
}

export interface TaskPage {
  items: Task[];
  page: number;
  total: number;
  counts: TaskCounts;
}

export interface Report {
  pendingTasks: number;
  completedTasks: number;
  averageResolutionSeconds: number | null;
  generatedAt: string;
}
