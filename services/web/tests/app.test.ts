import { render, screen, waitFor, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Task } from '../src/api/types';
import App from '../src/App.svelte';
import {
  completed,
  deferred,
  failure,
  html,
  json,
  report,
  sessionFor,
  stubApi,
  task,
  taskPage,
} from './support';

const demo = task('1', 'Preparar demo');
const review = task('2', 'Revisar contrato');
const items = (...tasks: Task[]) => taskPage(tasks);

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const taskItem = (title: string) => screen.findByText(title);

async function signIn(email = 'ana@example.com') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Correo electrónico'), email);
  await user.type(screen.getByLabelText('Contraseña'), 'correcta-1');
  await user.click(button('Iniciar sesión'));
  return user;
}

/** Signs in through the form against the given routes. */
async function openWorkspace(routes: Parameters<typeof stubApi>[0]) {
  const api = stubApi({
    'POST /auth/login': ({ body }) => json(sessionFor((body as { email: string }).email)),
    'GET /tasks': () => items(demo, review),
    ...routes,
  });
  render(App);
  const user = await signIn();
  await screen.findByRole('heading', { name: 'Tus tareas' });
  return { api, user };
}

/** Opens the dialog to create a task and writes its title. */
async function typeNewTask(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.click(button('Nueva tarea'));
  await user.type(screen.getByLabelText('Título'), text);
}

beforeAll(() => {
  Element.prototype.scrollIntoView = () => {};
  // There is no layout to observe.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // jsdom has the dialog element but not its methods.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  // Nor the Web Animations API: every animation ends at once.
  Element.prototype.getAnimations = () => [];
  Element.prototype.animate = () => {
    const animation = { onfinish: () => {}, cancel: () => {} };
    setTimeout(() => animation.onfinish());
    return animation as unknown as Animation;
  };
});

beforeEach(() => sessionStorage.clear());

describe('session', () => {
  it('shows rejected credentials as a form error, not as an expired session', async () => {
    stubApi({ 'POST /auth/login': () => failure(401, 'INVALID_CREDENTIALS') });
    render(App);
    await signIn();

    await screen.findByText('El correo o la contraseña no son correctos.');
    expect(screen.queryByText(/sesión ha caducado/)).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>('Correo electrónico').value).toBe(
      'ana@example.com',
    );
  });

  it('registers a new account and opens its empty list', async () => {
    stubApi({
      'POST /auth/register': () => json(sessionFor('ana@example.com'), 201),
      'GET /tasks': () => items(),
    });
    render(App);
    const user = userEvent.setup();
    await user.click(button('Regístrate'));
    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'correcta-1');
    await user.click(button('Crear cuenta'));

    expect(await screen.findByText(/Aún no tienes tareas/)).toBeTruthy();
  });

  it('survives a reload', async () => {
    const { api } = await openWorkspace({});
    await taskItem('Preparar demo');
    document.body.innerHTML = '';
    render(App);

    await taskItem('Preparar demo');
    expect(api.count('POST /auth/login')).toBe(1);
  });

  it('returns to login when an authenticated call answers 401', async () => {
    const { user } = await openWorkspace({
      'GET /reports/summary': () => failure(401, 'UNAUTHENTICATED'),
    });
    await taskItem('Preparar demo');
    await user.click(button('Generar reporte'));

    await screen.findByText(/Tu sesión ha caducado/);
    expect(screen.queryByText('Preparar demo')).toBeNull();
    expect(sessionStorage).toHaveLength(0);
  });

  it('returns to login when the token reaches its expiry', async () => {
    await openWorkspace({
      'POST /auth/login': () => json(sessionFor('ana@example.com', 0.3)),
    });
    expect(await screen.findByText(/Tu sesión ha caducado/)).toBeTruthy();
  });

  it('does not show data or late responses from the previous user', async () => {
    const lateTasks = deferred<Response>();
    const lateReport = deferred<Response>();
    const { api, user } = await openWorkspace({
      'GET /tasks': ({ headers }) =>
        headers.get('Authorization') === 'Bearer token-ana@example.com'
          ? lateTasks.promise
          : items(task('9', 'Tarea de Luis')),
      'GET /reports/summary': () => lateReport.promise,
    });
    await user.click(button('Generar reporte'));
    await user.click(button('Cerrar sesión'));
    await signIn('luis@example.com');
    await taskItem('Tarea de Luis');

    lateTasks.resolve(items(demo));
    // A 401 from the closed session must not end the new one either.
    lateReport.resolve(failure(401, 'UNAUTHENTICATED'));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(api.count('GET /tasks')).toBe(2);
    expect(screen.queryByText('Preparar demo')).toBeNull();
    expect(screen.queryByText('ana@example.com')).toBeNull();
    expect(screen.getByText('Tarea de Luis')).toBeTruthy();
    expect(button('Generar reporte')).toBeTruthy();
  });
});

describe('tasks', () => {
  it('goes from loading to the empty list', async () => {
    const list = deferred<Response>();
    await openWorkspace({ 'GET /tasks': () => list.promise });
    expect(screen.getByText('Cargando tareas…')).toBeTruthy();

    list.resolve(items());
    await screen.findByText(/Aún no tienes tareas/);
    expect(screen.queryByText('Cargando tareas…')).toBeNull();
  });

  it('recovers from a failed load with a retry', async () => {
    const { api, user } = await openWorkspace({ 'GET /tasks': () => html(502) });
    await screen.findByText(/No se pudieron cargar las tareas/);

    api.routes['GET /tasks'] = () => items(demo);
    await user.click(button('Reintentar'));
    await taskItem('Preparar demo');
    expect(screen.queryByText(/No se pudieron cargar/)).toBeNull();
  });

  it('keeps the typed title when creating fails and clears it on success', async () => {
    const { api, user } = await openWorkspace({
      'POST /tasks': () => failure(500, 'INTERNAL_ERROR'),
    });
    await taskItem('Preparar demo');
    await typeNewTask(user, 'Escribir README{Enter}');
    const input = screen.getByLabelText<HTMLInputElement>('Título');
    await screen.findByText(/No se creó la tarea/);
    expect(input.value).toBe('Escribir README');

    api.routes['POST /tasks'] = () => json(task('3', 'Escribir README'), 201);
    api.routes['GET /tasks'] = () => items(task('3', 'Escribir README'), demo, review);
    await user.click(button('Crear tarea'));
    await taskItem('Escribir README');
    expect(input.closest('dialog')?.open).toBe(false);
    expect(screen.queryByText(/No se creó la tarea/)).toBeNull();
  });

  it('sends a single request when the form is submitted twice', async () => {
    const reply = deferred<Response>();
    const { api, user } = await openWorkspace({ 'POST /tasks': () => reply.promise });
    await taskItem('Preparar demo');
    await typeNewTask(user, 'Una vez{Enter}{Enter}');
    await user.click(button('Creando…'));
    await user.click(button('Cancelar'));
    expect(screen.getByRole<HTMLDialogElement>('dialog').open).toBe(true);

    reply.resolve(json(task('3', 'Una vez'), 201));
    await taskItem('Una vez');
    expect(api.count('POST /tasks')).toBe(1);
  });

  it('completes a task, blocks only that task meanwhile, and applies the filter', async () => {
    const reply = deferred<Response>();
    const { api, user } = await openWorkspace({ 'PATCH /tasks/1': () => reply.promise });
    await taskItem('Preparar demo');
    await user.click(button('Completar «Preparar demo»'));
    await user.click(button('Completar «Preparar demo»'));

    expect(button('Completar «Preparar demo»').getAttribute('aria-disabled')).toBe('true');
    expect(button('Completar «Revisar contrato»').getAttribute('aria-disabled')).toBe('false');

    api.routes['GET /tasks'] = ({ query }) => taskPage([completed(demo), review], query);
    reply.resolve(json(completed(demo)));
    await screen.findByRole('button', { name: 'Reabrir «Preparar demo»' });
    expect(api.count('PATCH /tasks/1')).toBe(1);
    expect(screen.getByText('Resuelta en 10 min')).toBeTruthy();

    await user.click(await screen.findByLabelText('Pendientes 1'));
    await waitFor(() => expect(screen.queryByText('Preparar demo')).toBeNull());
    expect(screen.getByText('Revisar contrato')).toBeTruthy();
  });

  it('keeps the task and offers a retry when a change fails', async () => {
    const { api, user } = await openWorkspace({
      'PATCH /tasks/1': () => Promise.reject(new TypeError('Failed to fetch')),
    });
    await taskItem('Preparar demo');
    await user.click(button('Completar «Preparar demo»'));
    await screen.findByText(/No se pudo cambiar «Preparar demo»/);

    api.routes['PATCH /tasks/1'] = () => json(completed(demo));
    api.routes['GET /tasks'] = () => items(completed(demo), review);
    await user.click(button('Reintentar'));
    await screen.findByRole('button', { name: 'Reabrir «Preparar demo»' });
    expect(screen.queryByText(/No se pudo cambiar/)).toBeNull();
  });

  it('drops a task that no longer exists and says so', async () => {
    const { api, user } = await openWorkspace({
      'PATCH /tasks/1': () => failure(404, 'TASK_NOT_FOUND'),
    });
    await taskItem('Preparar demo');
    api.routes['GET /tasks'] = () => items(review);
    await user.click(button('Completar «Preparar demo»'));

    await screen.findByText(/«Preparar demo» ya no existe/);
    await waitFor(() => expect(screen.queryByText('Preparar demo')).toBeNull());
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Tus tareas' })),
    );
  });

  it('selects a calendar day and offers an editable local time', async () => {
    const { user } = await openWorkspace({});
    await taskItem('Preparar demo');
    await typeNewTask(user, 'Reunión');
    const date = screen.getByLabelText<HTMLInputElement>('Vencimiento (opcional)');
    await user.type(date, '2027-02-10');
    await user.click(button('Abrir calendario'));
    const calendar = within(screen.getByRole('dialog', { name: 'Calendario de vencimiento' }));
    await user.click(calendar.getByText('15'));
    expect(date.value).toBe('2027-02-15');
    expect(screen.getByLabelText<HTMLInputElement>('Hora de vencimiento').value).toBe('18:00');
  });

  it('creates a task with description and due date', async () => {
    let sent: unknown;
    const created = task('3', 'Demo', {
      description: 'Llevar cable',
      dueAt: '2020-01-31T22:30:00.000Z',
    });
    const { api, user } = await openWorkspace({
      'POST /tasks': ({ body }) => {
        sent = body;
        return json(created, 201);
      },
    });
    await taskItem('Preparar demo');
    api.routes['GET /tasks'] = () => items(created, demo, review);
    await typeNewTask(user, 'Demo');
    await user.type(screen.getByLabelText(/Descripción/), ' Llevar cable ');
    await user.type(screen.getByLabelText(/Vencimiento/), '2020-01-31');
    await user.type(screen.getByLabelText('Hora de vencimiento'), '17:30');
    await user.click(button('Crear tarea'));

    await screen.findByText('Llevar cable');
    expect(screen.getByText('Tarea creada: Demo')).toBeTruthy();
    await user.click(button('Ver detalles de «Demo»'));
    const details = within(screen.getByRole('dialog', { name: 'Demo' }));
    expect(details.getByText('Llevar cable')).toBeTruthy();
    expect(details.queryByRole('textbox')).toBeNull();
    await user.click(details.getByRole('button', { name: 'Cerrar detalles' }));
    expect(screen.getByText('Venció el 31 ene 2020, 17:30')).toBeTruthy();
    expect(sent).toEqual({
      title: 'Demo',
      description: 'Llevar cable',
      dueAt: '2020-01-31T22:30:00.000Z',
    });
    await user.click(button('Nueva tarea'));
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Descripción/).value).toBe('');
  });

  it('edits a task, clearing what is left empty', async () => {
    let sent: unknown;
    const original = task('1', 'Preparar demo', {
      description: 'Notas',
      dueAt: '2027-01-31T22:30:00.000Z',
    });
    const edited = { ...original, title: 'Ensayar demo', dueAt: null };
    const { api, user } = await openWorkspace({
      'GET /tasks': () => items(original),
      'PATCH /tasks/1': ({ body }) => {
        sent = body;
        return json(edited);
      },
    });
    await taskItem('Preparar demo');
    await user.click(button('Editar «Preparar demo»'));
    const dialog = within(screen.getByRole('dialog', { name: 'Editar tarea' }));
    const title = dialog.getByLabelText<HTMLInputElement>('Título');
    expect(title.value).toBe('Preparar demo');
    api.routes['GET /tasks'] = () => items(edited);
    await user.clear(title);
    await user.type(title, 'Ensayar demo');
    await user.click(dialog.getByRole('button', { name: 'Quitar vencimiento' }));
    await user.click(dialog.getByRole('button', { name: 'Guardar cambios' }));

    await taskItem('Ensayar demo');
    expect(sent).toEqual({ title: 'Ensayar demo', description: 'Notas', dueAt: null });
  });

  it('deletes only after confirmation', async () => {
    const { api, user } = await openWorkspace({
      'DELETE /tasks/1': () => new Response(null, { status: 204 }),
    });
    await taskItem('Preparar demo');

    await user.click(button('Eliminar «Preparar demo»'));
    const dialog = screen.getByRole('dialog', { name: '¿Eliminar esta tarea?' });
    expect(dialog.textContent).toContain('«Preparar demo»');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(api.count('DELETE /tasks/1')).toBe(0);

    api.routes['GET /tasks'] = () => items(review);
    await user.click(button('Eliminar «Preparar demo»'));
    await user.click(button('Eliminar tarea'));
    await waitFor(() => expect(screen.queryByText('Preparar demo')).toBeNull());
    expect(api.count('DELETE /tasks/1')).toBe(1);
    expect(screen.getByText('Revisar contrato')).toBeTruthy();
  });

  it('syncs in place after creating, without a loading state', async () => {
    const list = deferred<Response>();
    const { api, user } = await openWorkspace({
      'POST /tasks': () => json(task('3', 'Escribir README'), 201),
    });
    const row = await taskItem('Preparar demo');
    api.routes['GET /tasks'] = () => list.promise;
    await typeNewTask(user, 'Escribir README{Enter}');
    await taskItem('Escribir README');
    expect(screen.queryByText('Cargando tareas…')).toBeNull();

    // Meanwhile, another device completed one task and created a new one.
    list.resolve(
      items(task('4', 'Desde el móvil'), task('3', 'Escribir README'), completed(demo), review),
    );
    await taskItem('Desde el móvil');
    expect(screen.getAllByText('Escribir README')).toHaveLength(1);
    expect(button('Reabrir «Preparar demo»')).toBeTruthy();
    expect(screen.getByText('Preparar demo')).toBe(row);
  });

  it('ignores a synced list that was requested before another change', async () => {
    const list = deferred<Response>();
    const { api, user } = await openWorkspace({
      'POST /tasks': () => json(task('3', 'Escribir README'), 201),
      'PATCH /tasks/1': () => json(completed(demo)),
    });
    await taskItem('Preparar demo');
    api.routes['GET /tasks'] = () => list.promise;
    await typeNewTask(user, 'Escribir README{Enter}');
    await taskItem('Escribir README');
    api.routes['GET /tasks'] = () => items(task('3', 'Escribir README'), completed(demo), review);
    await user.click(button('Completar «Preparar demo»'));
    await screen.findByRole('button', { name: 'Reabrir «Preparar demo»' });

    list.resolve(items(task('3', 'Escribir README'), demo, review));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(button('Reabrir «Preparar demo»')).toBeTruthy();
  });

  it('pages on the server and keeps the page on screen until the next one arrives', async () => {
    const many = Array.from({ length: 12 }, (_, index) => task(String(index), `Tarea ${index}`));
    const { api, user } = await openWorkspace({
      'GET /tasks': ({ query }) => taskPage(many, query),
    });
    await taskItem('Tarea 0');
    expect(screen.queryByText('Tarea 10')).toBeNull();

    const reply = deferred<Response>();
    api.routes['GET /tasks'] = () => reply.promise;
    await user.click(button('Siguiente'));
    expect(screen.getByText('Tarea 0')).toBeTruthy();
    expect(screen.queryByText('Cargando tareas…')).toBeNull();

    reply.resolve(taskPage(many, new URLSearchParams({ page: '2' })));
    await taskItem('Tarea 10');
    await waitFor(() => expect(screen.queryByText('Tarea 0')).toBeNull());
    expect(screen.getByText('Página 2 de 2')).toBeTruthy();
    expect(button('Siguiente').getAttribute('aria-disabled')).toBe('true');
  });

  it('does not claim the list is empty while the previous page arrives', async () => {
    const many = Array.from({ length: 11 }, (_, index) => task(String(index), `Tarea ${index}`));
    const { api, user } = await openWorkspace({
      'GET /tasks': ({ query }) => taskPage(many, query),
      'DELETE /tasks/10': () => new Response(null, { status: 204 }),
    });
    await user.click(await screen.findByRole('button', { name: 'Siguiente' }));
    await taskItem('Tarea 10');
    const reply = deferred<Response>();
    api.routes['GET /tasks'] = () => reply.promise;
    await user.click(button('Eliminar «Tarea 10»'));
    await user.click(button('Eliminar tarea'));
    await waitFor(() => expect(screen.queryByText('Tarea 10')).toBeNull());
    expect(screen.queryByText(/Aún no tienes tareas/)).toBeNull();

    reply.resolve(taskPage(many.slice(0, 10)));
    await taskItem('Tarea 0');
  });

  it('searches once per pause and ignores the answer to an earlier search', async () => {
    const searches: (string | null)[] = [];
    const slow = deferred<Response>();
    const { api, user } = await openWorkspace({});
    await taskItem('Preparar demo');
    api.routes['GET /tasks'] = ({ query }) => {
      searches.push(query.get('search'));
      return query.get('search') === 'pre' ? slow.promise : items(review);
    };
    const field = screen.getByLabelText('Buscar en tus tareas');
    await user.type(field, 'pre');
    await waitFor(() => expect(searches).toEqual(['pre']));
    await user.clear(field);
    await user.type(field, 'rev');
    await waitFor(() => expect(screen.queryByText('Preparar demo')).toBeNull());

    slow.resolve(items(demo));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(searches).toEqual(['pre', 'rev']);
    expect(screen.queryByText('Preparar demo')).toBeNull();
    expect(screen.getByText('Revisar contrato')).toBeTruthy();
  });

  it('requests due order from the sort menu', async () => {
    const { api, user } = await openWorkspace({});
    await taskItem('Preparar demo');
    let sort: string | null = null;
    api.routes['GET /tasks'] = ({ query }) => {
      sort = query.get('sort');
      return items(review, demo);
    };
    screen.getByLabelText('Ordenar').focus();
    await user.keyboard('{Enter}');
    await screen.findByText('Próximas a vencer');
    await user.keyboard('{End}{Enter}');
    await waitFor(() => expect(sort).toBe('due'));
  });

  it('goes back to the first page without filters to show a new task', async () => {
    const queries: string[] = [];
    const created = task('3', 'Escribir README');
    const { api, user } = await openWorkspace({ 'POST /tasks': () => json(created, 201) });
    await taskItem('Preparar demo');
    await user.click(screen.getByLabelText('Completadas 0'));
    api.routes['GET /tasks'] = ({ query }) => {
      queries.push(query.toString());
      return items(created, demo, review);
    };
    await typeNewTask(user, 'Escribir README{Enter}');
    await taskItem('Escribir README');
    expect(queries).toEqual(['sort=recent&page=1&pageSize=10']);
    expect(screen.getByLabelText<HTMLInputElement>('Todas 3').checked).toBe(true);
  });

  it('renders titles as text', async () => {
    const title = '<img src=x onerror=alert(1)>';
    await openWorkspace({ 'GET /tasks': () => items(task('1', title)) });
    await taskItem(title);
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
});

describe('report', () => {
  it('shows the average in readable form without reloading the tasks', async () => {
    const { api, user } = await openWorkspace({ 'GET /reports/summary': () => json(report()) });
    await user.click(button('Generar reporte'));
    await screen.findByText('15 min');
    await user.click(button('Actualizar reporte'));

    await waitFor(() => expect(api.count('GET /reports/summary')).toBe(2));
    expect(api.count('GET /tasks')).toBe(1);
  });

  it('updates an open report by itself after a change', async () => {
    const { api, user } = await openWorkspace({
      'GET /reports/summary': () => json(report({ pendingTasks: 2, completedTasks: 0 })),
      'PATCH /tasks/1': () => json(completed(demo)),
    });
    await taskItem('Preparar demo');
    await user.click(button('Generar reporte'));
    await screen.findByText('15 min');

    api.routes['GET /tasks'] = () => items(completed(demo), review);
    api.routes['GET /reports/summary'] = () =>
      json(report({ pendingTasks: 1, completedTasks: 1, averageResolutionSeconds: 600 }));
    await user.click(button('Completar «Preparar demo»'));
    await screen.findByText('10 min', undefined, { timeout: 3000 });
    expect(api.count('GET /reports/summary')).toBe(2);
  });

  it('explains a null average', async () => {
    const { user } = await openWorkspace({
      'GET /reports/summary': () =>
        json(report({ completedTasks: 0, averageResolutionSeconds: null })),
    });
    await user.click(button('Generar reporte'));
    expect(await screen.findByText('Sin tareas completadas')).toBeTruthy();
  });

  it('keeps the last report and the tasks when a refresh fails, then retries', async () => {
    const { api, user } = await openWorkspace({ 'GET /reports/summary': () => json(report()) });
    await taskItem('Preparar demo');
    await user.click(button('Generar reporte'));
    await screen.findByText('15 min');

    api.routes['GET /reports/summary'] = () => failure(503, 'REPORT_UNAVAILABLE');
    await user.click(button('Actualizar reporte'));
    await screen.findByText(/El servicio de reportes no está disponible/);
    expect(screen.getByText('15 min')).toBeTruthy();
    expect(screen.getByText('Preparar demo')).toBeTruthy();

    api.routes['GET /reports/summary'] = () => json(report({ averageResolutionSeconds: 60 }));
    await user.click(button('Reintentar'));
    await screen.findByText('1 min');
    expect(screen.queryByText(/no está disponible/)).toBeNull();
  });
});
