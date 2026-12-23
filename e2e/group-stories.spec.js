const { test, expect, registerUser } = require('./fixtures');
const { API_BASE } = require('./config');

const ADMIN = { email: 'e2e-admin@example.com', password: 'senha-de-teste-1' };

async function mediator(request) {
  const user = await registerUser(request);
  const post = (path, data) => request.post(`${API_BASE}/api/auth/${path}`, { data });
  let res = await post('register', { name: 'Admin', ...ADMIN });
  if (!res.ok()) res = await post('login', ADMIN);
  const { token } = await res.json();
  await request.put(`${API_BASE}/api/admin/role`, { headers: { Authorization: `Bearer ${token}` }, data: { email: user.email, role: 'mediator' } });
  return user;
}

test('any story of a group can be taken out, not only the last one', async ({ page, request }) => {
  const user = await mediator(request);
  const headers = { Authorization: `Bearer ${user.token}` };
  const call = async (method, path, data) => (await request[method](`${API_BASE}/api${path}`, { headers, data })).json();
  const { groupId } = await call('post', '/groups', { name: 'Teste' });
  for (const title of ['Primeira', 'Segunda', 'Terceira']) {
    const { storyId } = await call('post', '/story', { metadata: { title }, scenes: [] });
    await call('post', `/groups/${groupId}/stories`, { storyId });
  }
  await page.addInitScript((token) => localStorage.setItem('auth:token', token), user.token);
  await page.goto(`/groups/${groupId}`);
  await page.getByRole('button', { name: 'Tirar Primeira' }).click();
  await expect(page.getByRole('button', { name: 'Tirar Primeira' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tirar Segunda' }).click();
  await expect(page.getByRole('button', { name: 'Tirar Segunda' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tirar Terceira' })).toBeVisible();
  expect((await call('get', `/groups/${groupId}`)).stories.map((s) => s.title)).toEqual(['Terceira']);

  // On a child's page, the group's own say where they are taken out.
  const { participantId } = await call('post', `/groups/${groupId}/participants`);
  await call('post', `/groups/${groupId}/participants/${participantId}/consent`, {
    conductor: 'Ana', contact: 'ana@example.com', guardianName: 'Maria', relationship: 'mother', language: 'pt',
    acceptsRecording: true, acceptsHealthData: true, guardianChecked: true, termVersion: '2.1',
  });
  await page.goto(`/groups/${groupId}/${participantId}`);
  await page.getByRole('link', { name: 'Tirar na página do grupo' }).click();
  await expect(page.getByRole('button', { name: 'Tirar Terceira' })).toBeVisible();
});
