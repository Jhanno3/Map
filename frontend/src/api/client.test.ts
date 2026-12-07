import { ApiError, request } from '@/api/client';

function mockFetch(impl: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(impl));
}

afterEach(() => vi.unstubAllGlobals());

describe('request', () => {
  it('returns the JSON body on success', async () => {
    mockFetch(async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 }));
    await expect(request('/health')).resolves.toEqual({ status: 'ok' });
  });

  it('turns the contract error shape into an ApiError', async () => {
    const body = {
      error: { code: 'provider_unavailable', message: 'Weather down', details: { p: 1 } },
    };
    mockFetch(async () => new Response(JSON.stringify(body), { status: 502 }));
    const error = await request('/trips').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 502,
      code: 'provider_unavailable',
      message: 'Weather down',
    });
  });

  it('handles errors without the contract shape', async () => {
    mockFetch(async () => new Response('oops', { status: 500 }));
    await expect(request('/x')).rejects.toMatchObject({ code: 'unknown_error', status: 500 });
  });

  it('reports network failures', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(request('/x')).rejects.toMatchObject({ code: 'network_error', status: 0 });
  });
});
