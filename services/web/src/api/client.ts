import { createRequest, type AuthContext } from './http';
import type { Credentials, Report, SessionResponse, Task, TaskChanges, TaskDetails } from './types';

const publicRequest = createRequest();
const taskPath = (id: string) => `/tasks/${encodeURIComponent(id)}`;

export const authApi = {
  login: (credentials: Credentials) =>
    publicRequest<SessionResponse>('POST', '/auth/login', credentials),
  register: (credentials: Credentials) =>
    publicRequest<SessionResponse>('POST', '/auth/register', credentials),
};

export interface TasksApi {
  list(): Promise<Task[]>;
  create(details: TaskDetails): Promise<Task>;
  change(id: string, changes: TaskChanges): Promise<Task>;
  remove(id: string): Promise<void>;
}

export interface ReportApi {
  summary(): Promise<Report>;
}

export function createApi(auth: AuthContext): { tasks: TasksApi; report: ReportApi } {
  const request = createRequest(auth);

  return {
    tasks: {
      list: async () => (await request<{ items: Task[] }>('GET', '/tasks')).items,
      create: (details) => request('POST', '/tasks', details),
      change: (id, changes) => request('PATCH', taskPath(id), changes),
      remove: (id) => request('DELETE', taskPath(id)),
    },
    report: {
      summary: () => request('GET', '/reports/summary'),
    },
  };
}
