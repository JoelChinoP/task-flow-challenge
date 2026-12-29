import { createRequest, type AuthContext } from './http';
import type {
  Credentials,
  Report,
  SessionResponse,
  Task,
  TaskChanges,
  TaskDetails,
  TaskPage,
  TaskQuery,
} from './types';

const publicRequest = createRequest();
const taskPath = (id: string) => `/tasks/${encodeURIComponent(id)}`;

export const authApi = {
  login: (credentials: Credentials) =>
    publicRequest<SessionResponse>('POST', '/auth/login', credentials),
  register: (credentials: Credentials) =>
    publicRequest<SessionResponse>('POST', '/auth/register', credentials),
};

export interface TasksApi {
  list(query: TaskQuery, pageSize: number): Promise<TaskPage>;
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
      list: (query, pageSize) => request('GET', `/tasks?${toSearchParams(query, pageSize)}`),
      create: (details) => request('POST', '/tasks', details),
      change: (id, changes) => request('PATCH', taskPath(id), changes),
      remove: (id) => request('DELETE', taskPath(id)),
    },
    report: {
      summary: () => request('GET', '/reports/summary'),
    },
  };
}

function toSearchParams({ filter, search, sort, page }: TaskQuery, pageSize: number) {
  const params = new URLSearchParams({ sort, page: String(page), pageSize: String(pageSize) });
  if (filter === 'OVERDUE') params.set('overdue', 'true');
  else if (filter !== 'ALL') params.set('status', filter);
  if (search) params.set('search', search);
  return params;
}
