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

export interface Task {
  id: string;
  title: string;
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
