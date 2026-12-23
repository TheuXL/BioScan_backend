require('dotenv').config({ path: '.env' });
const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');

const { ElNinoService } = require('../../infrastructure/apis/ELNINO/ElNinoService');
const { createElNinoRoutes } = require('../../infrastructure/apis/ELNINO/ElNinoRoutes');
const {
  ATMOSPHERIC_FILES,
  ApiProvider,
  BrazilRegion,
  EnsoAlertStatus,
  EnsoIndex,
  EnsoPhase,
  ForecastAgreement,
  REGIONAL_CONFIG
} = require('../../infrastructure/apis/ELNINO/ElNinoTypes');

describe('ElNino Module - Integration Tests (Real NOAA CPC / PSL / Open-Meteo / INMET / Agência Brasil)', () => {
  let service;
  let app;

  beforeAll(async () => {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI is required in .env file for integration tests');
    }
    await mongoose.connect(process.env.MONGODB_URI);

    service = new ElNinoService();
    app = express();
    app.use(express.json());
    app.use('/api/enso', createElNinoRoutes(express.Router(), service));
  }, 30000);

  afterAll(async () => {
    service.stopSync();
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.close();
    }
  }, 30000);

  test('syncs oceanic, MEI and atmospheric indices without failures', async () => {
    const result = await service.syncIndices();

    expect(result.sources).toHaveLength(4 + ATMOSPHERIC_FILES.length);
    result.sources.forEach((source) => expect(source.state).not.toBe('failed'));
  }, 120000);

  test('syncs the official CPC outlook', async () => {
    const result = await service.syncOutlook();

    expect(result.issuedAt).toBeInstanceOf(Date);
    expect(result.probabilities).toBeGreaterThanOrEqual(8);
  }, 60000);

  test('stores the seasonal series since 1950 and weekly series since 1981', async () => {
    const roni = await service.getSeries(EnsoIndex.RONI);
    const weekly = await service.getSeries(EnsoIndex.NINO34_WEEKLY);

    expect(roni.points[0].label).toBe('DJF 1950');
    expect(roni.count).toBeGreaterThan(900);
    expect(weekly.points[0].label).toMatch(/1981$/);
    weekly.points.forEach((point) => expect(Math.abs(point.value)).toBeLessThan(15));
  });

  test('stores MEI since 1979 and standardized atmospheric series', async () => {
    const mei = await service.getSeries(EnsoIndex.MEI);
    const soi = await service.getSeries(EnsoIndex.SOI);
    const soiEq = await service.getSeries(EnsoIndex.SOI_EQ);

    expect(mei.points[0].label).toBe('DJ 1979');
    expect(mei.frequency).toBe('bimonthly');
    expect(soi.frequency).toBe('monthly');
    expect(soi.points[0].label).toBe('JAN 1951');
    [mei, soi, soiEq].forEach((series) => {
      series.points.forEach((point) => expect(Math.abs(point.value)).toBeLessThan(10));
    });
  });

  test('GET /api/enso returns the classified status with agreement and official status', async () => {
    const response = await request(app).get('/api/enso');

    expect(response.status).toBe(200);
    expect(Object.values(EnsoPhase)).toContain(response.body.phase);
    expect(response.body.primaryIndex).toBe(EnsoIndex.RONI);
    expect(response.body.latest.roni).toHaveProperty('label');
    expect(response.body.agreement.total).toBe(4);
    expect(response.body.agreement.agreeing).toBeLessThanOrEqual(4);
    expect(Object.values(EnsoAlertStatus)).toContain(response.body.officialStatus);
  });

  test('GET /api/enso/plume returns the NMME Niño 3.4 forecast', async () => {
    await service.syncCharts(true);
    const response = await request(app).get('/api/enso/plume');

    expect(response.status).toBe(200);
    expect(response.body.models.length).toBeGreaterThan(0);
    expect(response.body.models[0].points.length).toBeGreaterThan(0);
    expect(response.body.models[0].points[0]).toEqual(expect.objectContaining({
      date: expect.any(String),
      value: expect.any(Number)
    }));
  }, 120000);

  test('GET /api/enso/brazil-maps returns a CPTEC anomaly grid', async () => {
    const response = await request(app).get('/api/enso/brazil-maps?variable=precipitation');

    expect(response.status).toBe(200);
    expect(response.body.seasons.length).toBeGreaterThan(0);
    expect(response.body.map.values.length).toBe(response.body.map.columns * response.body.map.rows);
    expect(response.body.map.values.some((value) => typeof value === 'number')).toBe(true);
    expect((await request(app).get('/api/enso/brazil-maps?season=DJF')).status).toBe(400);
    expect((await request(app).get('/api/enso/brazil-maps?variable=wind')).status).toBe(400);
  }, 60000);

  test('GET /api/enso/forecast returns the latest outlook', async () => {
    const response = await request(app).get('/api/enso/forecast');

    expect(response.status).toBe(200);
    expect(response.body.synopsis.length).toBeGreaterThan(20);
    expect(response.body.iriUrl).toMatch(/^https:\/\/iri\.columbia\.edu/);
    response.body.probabilities.forEach((row) => {
      expect(Math.abs(row.laNina + row.neutral + row.elNino - 100)).toBeLessThanOrEqual(2);
    });
  });

  test('GET /api/enso/episodes returns known historical episodes', async () => {
    const response = await request(app).get('/api/enso/episodes?limit=100');
    const findEpisode = (label) => response.body.episodes.find((episode) => episode.start.label === label);

    expect(response.status).toBe(200);
    expect(findEpisode('AMJ 1997')).toMatchObject({ phase: EnsoPhase.EL_NINO, intensity: 'very_strong' });
    expect(findEpisode('FMA 2015')).toMatchObject({ phase: EnsoPhase.EL_NINO, intensity: 'very_strong' });
    expect(findEpisode('AMJ 2020')).toMatchObject({ phase: EnsoPhase.LA_NINA, intensity: 'moderate' });
  });

  test('GET /api/enso/indices filters by names and date range', async () => {
    const response = await request(app).get('/api/enso/indices?names=roni,oni&from=2020-01-01&to=2020-12-31');

    expect(response.status).toBe(200);
    expect(response.body.series.map((series) => series.index)).toEqual(['roni', 'oni']);
    response.body.series.forEach((series) => expect(series.count).toBe(12));
  });

  test('syncs the regional outlook once per day without spending quota again', async () => {
    const first = await service.syncRegional(false);
    const second = await service.syncRegional(false);

    expect(first.runDate).toBeInstanceOf(Date);
    expect(second).toMatchObject({ skipped: true, apiCalls: 0 });
  }, 60000);

  test('syncs INMET alerts with retry', async () => {
    const result = await service.syncAlerts();

    expect(result.alerts).toBeGreaterThanOrEqual(0);
    expect(service.getSyncStatus().tasks.alerts.lastError ?? '').not.toMatch(/INMET/);
  }, 60000);

  test('GET /api/enso/brazil-outlook returns the five regions with pattern, forecast and alerts', async () => {
    const response = await request(app).get('/api/enso/brazil-outlook');

    expect(response.status).toBe(200);
    expect(response.body.regions.map((region) => region.region)).toEqual(Object.values(BrazilRegion));
    expect(response.body.attribution.license).toBe(REGIONAL_CONFIG.LICENSE);
    response.body.regions.forEach((region) => {
      expect(region.bbox).toHaveLength(4);
      expect(Object.values(ForecastAgreement)).toContain(region.agreement);
      expect(region.forecast.months.length).toBeLessThanOrEqual(REGIONAL_CONFIG.OUTLOOK_MONTHS);
      expect(region.alerts.active).toBeGreaterThanOrEqual(0);
    });
  });

  test('GET /api/enso/alerts lists alerts without geometry and filters by region', async () => {
    const response = await request(app).get('/api/enso/alerts?region=south');

    expect(response.status).toBe(200);
    expect(response.body.stale).toBe(false);
    expect(response.body.cemadenUrl).toMatch(/cemaden/);
    response.body.alerts.forEach((alert) => {
      expect(alert.regions).toContain(BrazilRegion.SOUTH);
      expect(alert).not.toHaveProperty('geometry');
    });
  });

  test('GET /api/enso/signals returns fires, events and alerts by region', async () => {
    const response = await request(app).get('/api/enso/signals?days=7');

    expect(response.status).toBe(200);
    expect(response.body.days).toBe(7);
    [response.body.fires, response.body.events, response.body.alerts].forEach((signal) => {
      expect(signal.byRegion.map((item) => item.region)).toEqual(Object.values(BrazilRegion));
    });
  });

  test('syncs ENSO news from official RSS and skips a fresh collection', async () => {
    const first = await service.syncNews(true);
    const second = await service.syncNews(false);

    expect(first.skipped).toBe(false);
    expect(first.sources.length).toBeGreaterThan(0);
    expect(second).toMatchObject({ skipped: true, upserted: 0 });
  }, 60000);

  test('GET /api/enso/news returns headlines with excerpt and cover, without article bodies', async () => {
    const response = await request(app).get('/api/enso/news?limit=20');

    expect(response.status).toBe(200);
    expect(response.body.limit).toBe(20);
    expect(response.body.count).toBe(response.body.items.length);
    response.body.items.forEach((item) => {
      expect(item.title).toEqual(expect.any(String));
      expect(item.sourceName).toEqual(expect.any(String));
      expect(item.link).toMatch(/^https?:\/\//);
      expect(item.publishedAt).toBeTruthy();
      expect(item).toHaveProperty('description');
      expect(item).toHaveProperty('imageUrl');
      expect(item).not.toHaveProperty('content');
      if (item.description) {
        expect(item.description.length).toBeLessThanOrEqual(220);
      }
      if (item.imageUrl) {
        expect(item.imageUrl).toMatch(/^https:\/\//);
      }
    });
  });

  test('GET /api/enso/alerts/geometry returns INMET polygons from cache', async () => {
    const response = await request(app).get('/api/enso/alerts/geometry');
    const list = await request(app).get('/api/enso/alerts');

    expect(response.status).toBe(200);
    expect(response.body.type).toBe('FeatureCollection');
    expect(response.body.count).toBe(response.body.features.length);
    expect(response.body.features.length).toBeGreaterThan(0);
    response.body.features.forEach((feature) => {
      expect(feature.type).toBe('Feature');
      expect(feature.geometry).toEqual(expect.objectContaining({ type: expect.any(String) }));
      expect(feature.properties.alertId).toEqual(expect.any(Number));
      expect(feature.properties.color).toMatch(/^#/);
    });
    list.body.alerts.forEach((alert) => {
      expect(alert).not.toHaveProperty('geometry');
    });
  });

  test('GET /api/enso/sync-status reports each task and the quota usage', async () => {
    const response = await request(app).get('/api/enso/sync-status');

    expect(response.status).toBe(200);
    expect(Object.keys(response.body.tasks)).toEqual(['indices', 'outlook', 'regional', 'alerts', 'news', 'charts']);
    expect(response.body.tasks.outlook.lastError).toBeNull();
    expect(response.body.budgets[ApiProvider.OPEN_METEO].usedToday)
      .toBeLessThanOrEqual(response.body.budgets[ApiProvider.OPEN_METEO].dailyBudget);
    expect(response.body.budgets[ApiProvider.GNEWS].dailyBudget).toBe(80);
  });

  test('rejects invalid index names, dates, limits, tasks and Brazil filters', async () => {
    expect((await request(app).get('/api/enso/indices/unknown')).status).toBe(404);
    expect((await request(app).get('/api/enso/indices?names=roni,unknown')).status).toBe(400);
    expect((await request(app).get('/api/enso/indices?from=2020-13-01')).status).toBe(400);
    expect((await request(app).get('/api/enso/indices?from=2021-01-01&to=2020-01-01')).status).toBe(400);
    expect((await request(app).get('/api/enso/episodes?limit=0')).status).toBe(400);
    expect((await request(app).post('/api/enso/sync?task=unknown')).status).toBe(400);
    expect((await request(app).get('/api/enso/brazil-outlook?region=unknown')).status).toBe(400);
    expect((await request(app).get('/api/enso/alerts?uf=sp')).status).toBe(400);
    expect((await request(app).get('/api/enso/alerts?severity=unknown')).status).toBe(400);
    expect((await request(app).get('/api/enso/alerts/geometry?region=unknown')).status).toBe(400);
    expect((await request(app).get('/api/enso/signals?days=11')).status).toBe(400);
    expect((await request(app).get('/api/enso/news?limit=0')).status).toBe(400);
    expect((await request(app).get('/api/enso/news?limit=31')).status).toBe(400);
  });
});
