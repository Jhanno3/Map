import type { HeatmapDTO, PlanTripRequest } from '@/api/types';

/** Load the API modules with the real backend switched on (USE_MOCK_API is read at import). */
async function realApi() {
  vi.resetModules();
  vi.stubEnv('VITE_USE_MOCK_API', 'false');
  vi.stubEnv('VITE_API_BASE_URL', 'http://api.test/api/v1');
  return {
    trips: await import('@/api/trips'),
    geocode: await import('@/api/geocode'),
    riskRules: await import('@/api/riskRules'),
  };
}

function respond(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('trips API against the backend', () => {
  it('posts the plan request to /trips', async () => {
    const { trips } = await realApi();
    const fetchMock = respond(201, { id: 't1' });
    const body = { load_lb: 42000 } as PlanTripRequest;

    await expect(trips.planTrip(body)).resolves.toEqual({ id: 't1' });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/api/v1/trips',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
  });

  it('reads a trip by id', async () => {
    const { trips } = await realApi();
    const fetchMock = respond(200, { id: 't1' });
    await trips.getTrip('t1');
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/api/v1/trips/t1', expect.anything());
  });

  it('treats a missing heatmap as "none yet"', async () => {
    const { trips } = await realApi();
    respond(404, { error: { code: 'not_found', message: 'Not found.' } });
    await expect(trips.getHeatmap('t1', 'u1')).resolves.toBeNull();
  });

  it('returns a heatmap that exists', async () => {
    const { trips } = await realApi();
    const heatmap = { weather_update_id: 'u1' } as HeatmapDTO;
    const fetchMock = respond(200, heatmap);
    await expect(trips.getHeatmap('t1', 'u 1')).resolves.toEqual(heatmap);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/api/v1/trips/t1/heatmap?update=u%201',
      expect.anything(),
    );
  });

  it('still fails on other heatmap errors', async () => {
    const { trips } = await realApi();
    respond(502, { error: { code: 'provider_unavailable', message: 'Weather down' } });
    await expect(trips.getHeatmap('t1', 'u1')).rejects.toMatchObject({ status: 502 });
  });

  it('geocodes through /geocode and returns the results', async () => {
    const { geocode } = await realApi();
    const place = { label: 'Denver, Colorado, United States', lat: 39.7, lon: -105 };
    const fetchMock = respond(200, { results: [place] });
    await expect(geocode.geocode('Denver CO')).resolves.toEqual([place]);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/api/v1/geocode?q=Denver%20CO',
      expect.anything(),
    );
  });

  it('reads the risk rules from /risk-rules', async () => {
    const { riskRules } = await realApi();
    const fetchMock = respond(200, { levels: [] });
    await expect(riskRules.getRiskRules()).resolves.toEqual({ levels: [] });
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/api/v1/risk-rules', expect.anything());
  });

  it('posts a lifecycle command to /trips/{id}/{command}', async () => {
    const { trips } = await realApi();
    const fetchMock = respond(200, { id: 't1', status: 'paused' });
    const body = { observed_at: '2026-12-08T13:00:00.000Z', position: { lat: 1, lon: 2 } };

    await expect(trips.sendTripCommand('t1', 'pause', body)).resolves.toMatchObject({
      status: 'paused',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/api/v1/trips/t1/pause',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
  });
});
