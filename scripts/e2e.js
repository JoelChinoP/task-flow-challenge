// Browser journey, run by scripts/e2e.sh. `playwright-cli run-code` takes a single function
// expression: no imports, no final semicolon, and a thrown error makes the command fail.
async (page) => {
  const origin = new RegExp('^https?://[^/]+').exec(page.url())[0];
  const stamp = Date.now();
  const email = `e2e-${stamp}@example.com`;
  const password = `demo-${stamp}`;
  const title = `Preparar demo ${stamp}`;
  const edited = `Presentar demo ${stamp}`;

  const passed = [];
  const step = async (name, action) => {
    try {
      await action();
    } catch (error) {
      throw new Error(`${name}: ${error.message}\nPassed before: ${passed.join(', ') || 'none'}`);
    }
    passed.push(name);
  };

  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const button = (name) => page.getByRole('button', { name, exact: true });
  const visible = (locator) => locator.waitFor({ state: 'visible', timeout: 10_000 });
  const gone = (locator) => locator.waitFor({ state: 'hidden', timeout: 10_000 });
  const alert = (text) => page.getByRole('alert').filter({ hasText: text });
  const dialog = page.getByRole('dialog');
  const report = page.getByRole('region', { name: 'Reporte' });

  const submitCredentials = async (secret, action) => {
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByLabel('Contraseña').fill(secret);
    await button(action).click();
  };

  // Metrics arrive through events, so the report is asked again until it catches up.
  const reportShows = async (completed, pending) => {
    const figure = (label) =>
      report
        .locator('dl > div')
        .filter({ has: page.getByText(label, { exact: true }) })
        .locator('dd')
        .innerText();
    let seen = '';
    for (let attempt = 0; attempt < 30; attempt++) {
      await report.getByRole('button', { name: /^(Generar|Actualizar) reporte$/ }).click();
      await visible(report.getByText('Generado el'));
      seen = `${await figure('Completadas')}/${await figure('Pendientes')}`;
      if (seen === `${completed}/${pending}`) return;
      await page.waitForTimeout(1000);
    }
    throw new Error(`expected ${completed}/${pending} completed/pending, last seen ${seen}`);
  };

  await step('register', async () => {
    await page.goto(origin);
    await button('Regístrate').click();
    await submitCredentials(password, 'Crear cuenta');
    await visible(page.getByRole('heading', { name: 'Tus tareas' }));
    await visible(page.getByText('Aún no tienes tareas. Crea la primera.'));
  });

  await step('failed creation keeps the form', async () => {
    const tasksUrl = '**/api/v1/tasks';
    await page.route(tasksUrl, (route) => route.abort());
    await button('Nueva tarea').click();
    await dialog.getByLabel('Título').fill(title);
    await button('Crear tarea').click();
    await visible(alert('No hay conexión con el servidor'));
    await page.unroute(tasksUrl);
    if ((await dialog.getByLabel('Título').inputValue()) !== title) throw new Error('title lost');
  });

  await step('create', async () => {
    await button('Crear tarea').click();
    await gone(dialog);
    await visible(button(`Completar «${title}»`));
  });

  await step('report failure can be retried', async () => {
    const reportUrl = '**/api/v1/reports/summary';
    await page.route(reportUrl, (route) =>
      route.fulfill({ status: 503, json: { statusCode: 503, code: 'REPORT_UNAVAILABLE' } }),
    );
    await report.getByRole('button', { name: 'Generar reporte' }).click();
    await visible(alert('El servicio de reportes no está disponible ahora.'));
    await page.unroute(reportUrl);
    await report.getByRole('button', { name: 'Reintentar' }).click();
    await visible(report.getByText('Generado el'));
  });

  await step('report counts the pending task', () => reportShows(0, 1));

  await step('complete', async () => {
    await button(`Completar «${title}»`).click();
    await visible(button(`Reabrir «${title}»`));
    await reportShows(1, 0);
  });

  await step('edit', async () => {
    await button(`Editar «${title}»`).click();
    await dialog.getByLabel('Título').fill(edited);
    await dialog.getByLabel('Descripción (opcional)').fill('Con métricas');
    await button('Guardar cambios').click();
    await visible(button(`Editar «${edited}»`));
    await page.reload();
    await visible(button(`Reabrir «${edited}»`));
    await visible(page.getByText('Con métricas', { exact: true }));
  });

  await step('pick a due date and read the details', async () => {
    await button(`Editar «${edited}»`).click();
    await button('Abrir calendario').click();
    const calendar = page.getByRole('dialog', { name: 'Calendario de vencimiento' });
    await calendar.getByText('15', { exact: true }).click();
    await gone(calendar);
    const day = await page.getByLabel('Vencimiento (opcional)').inputValue();
    const time = await page.getByLabel('Hora de vencimiento').inputValue();
    if (!day.endsWith('-15') || time !== '18:00') throw new Error(`got ${day} ${time}`);
    await button('Guardar cambios').click();
    await visible(page.getByRole('status').filter({ hasText: 'Tarea actualizada' }));

    await button(`Ver detalles de «${edited}»`).click();
    const details = page.getByRole('dialog', { name: edited });
    await visible(details.getByText(/^15 .*18:00$/));
    await button('Cerrar detalles').click();
    await gone(details);
  });

  await step('sort from the menu with the keyboard', async () => {
    const sort = page.getByLabel('Ordenar', { exact: true });
    await sort.press('Enter');
    await visible(page.getByRole('option', { name: 'Próximas a vencer' }));
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await visible(sort.filter({ hasText: 'Próximas a vencer' }));
  });

  await step('delete', async () => {
    await button(`Eliminar «${edited}»`).click();
    await button('Cancelar').click();
    await visible(button(`Eliminar «${edited}»`));
    await button(`Eliminar «${edited}»`).click();
    await button('Eliminar tarea').click();
    await gone(button(`Eliminar «${edited}»`));
    await visible(page.getByText('Aún no tienes tareas. Crea la primera.'));
    await reportShows(0, 0);
  });

  await step('wrong password is rejected', async () => {
    await button('Cerrar sesión').click();
    await submitCredentials('wrong-password', 'Iniciar sesión');
    await visible(alert('El correo o la contraseña no son correctos.'));
    await submitCredentials(password, 'Iniciar sesión');
    await visible(page.getByRole('heading', { name: 'Tus tareas' }));
  });

  await step('no uncaught page errors', async () => {
    if (pageErrors.length > 0) throw new Error(pageErrors.join('; '));
  });

  return `Passed: ${passed.join(', ')}`;
}
