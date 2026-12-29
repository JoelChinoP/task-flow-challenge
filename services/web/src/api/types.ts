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
  /** Calendar day, YYYY-MM-DD. */
  dueDate: string | null;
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

export interface Report {
  pendingTasks: number;
  completedTasks: number;
  averageResolutionSeconds: number | null;
  generatedAt: string;
}
