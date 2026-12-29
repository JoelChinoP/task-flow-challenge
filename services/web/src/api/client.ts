import { createRequest, type AuthContext } from './http';
import type { Credentials, Report, SessionResponse, Task, TaskStatus } from './types';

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
  create(title: string): Promise<Task>;
  setStatus(id: string, status: TaskStatus): Promise<Task>;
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
      create: (title) => request('POST', '/tasks', { title }),
      setStatus: (id, status) => request('PATCH', taskPath(id), { status }),
      remove: (id) => request('DELETE', taskPath(id)),
    },
    report: {
      summary: () => request('GET', '/reports/summary'),
    },
  };
}
