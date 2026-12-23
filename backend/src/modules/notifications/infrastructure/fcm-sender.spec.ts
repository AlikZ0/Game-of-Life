import { FcmSender } from './fcm-sender';

describe('FcmSender', () => {
  function build(projectId?: string) {
    const config = {
      get: jest.fn((k: string) =>
        projectId ? (k === 'firebase.projectId' ? projectId : 'x') : undefined,
      ),
    };
    return new FcmSender(config as never);
  }

  it('reports disabled without a project id', () => {
    expect(build(undefined).enabled).toBe(false);
  });

  it('reports enabled when the credentials are configured', () => {
    expect(build('lifequest-prod').enabled).toBe(true);
  });

  it('returns no dead tokens for an empty token list', async () => {
    await expect(
      build('p').sendMulticast([], { title: 't', body: 'b' }),
    ).resolves.toEqual([]);
  });

  it('is a no-op (empty result) when Firebase is unavailable', async () => {
    // Not configured → nothing sent, nothing to prune.
    const dead = await build(undefined).sendMulticast(['t1'], {
      title: 't',
      body: 'b',
    });
    expect(dead).toEqual([]);
  });

  it('sends to each device and reports the dead tokens', async () => {
    const sender = build('lifequest-prod');
    jest
      .spyOn(
        sender as unknown as { auth: () => { getAccessToken: unknown } },
        'auth',
      )
      .mockReturnValue({ getAccessToken: async () => ({ token: 'tok' }) });
    const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(((
      _url: string,
      init: { body: string },
    ) => {
      const { token } = JSON.parse(init.body).message;
      const status = { live: 200, gone: 404, flaky: 500 }[token as string];
      return Promise.resolve(new Response('{}', { status }));
    }) as never);

    const dead = await sender.sendMulticast(['live', 'gone', 'flaky'], {
      title: 't',
      body: 'b',
    });

    expect(dead).toEqual(['gone']); // a temporary failure keeps its token
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://fcm.googleapis.com/v1/projects/lifequest-prod/messages:send',
    );
    fetchMock.mockRestore();
  });
});
