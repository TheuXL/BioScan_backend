require('dotenv').config({ path: '.env' });
const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');

const { ElNinoService } = require('../../infrastructure/apis/ELNINO/ElNinoService');
const { createElNinoRoutes } = require('../../infrastructure/apis/ELNINO/ElNinoRoutes');
const { EnsoIndex, EnsoPhase } = require('../../infrastructure/apis/ELNINO/ElNinoTypes');

describe('ElNino Module - Integration Tests (Real NOAA CPC)', () => {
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

  test('syncs RONI, ONI and weekly Niño SST without failures', async () => {
    const result = await service.syncIndices();

    expect(result.sources).toHaveLength(3);
    result.sources.forEach((source) => expect(source.state).not.toBe('failed'));
  }, 90000);

  test('stores the seasonal series since 1950 and weekly series since 1981', async () => {
    const roni = await service.getSeries(EnsoIndex.RONI);
    const weekly = await service.getSeries(EnsoIndex.NINO34_WEEKLY);

    expect(roni.points[0].label).toBe('DJF 1950');
    expect(roni.count).toBeGreaterThan(900);
    expect(weekly.points[0].label).toMatch(/1981$/);
    weekly.points.forEach((point) => expect(Math.abs(point.value)).toBeLessThan(15));
  });

  test('GET /api/enso returns the classified status', async () => {
    const response = await request(app).get('/api/enso');

    expect(response.status).toBe(200);
    expect(Object.values(EnsoPhase)).toContain(response.body.phase);
    expect(response.body.primaryIndex).toBe(EnsoIndex.RONI);
    expect(response.body.latest.roni).toHaveProperty('label');
  });

  test('GET /api/enso/indices filters by names and date range', async () => {
    const response = await request(app).get('/api/enso/indices?names=roni,oni&from=2020-01-01&to=2020-12-31');

    expect(response.status).toBe(200);
    expect(response.body.series.map((series) => series.index)).toEqual(['roni', 'oni']);
    response.body.series.forEach((series) => expect(series.count).toBe(12));
  });

  test('rejects invalid index names and dates', async () => {
    expect((await request(app).get('/api/enso/indices/unknown')).status).toBe(404);
    expect((await request(app).get('/api/enso/indices?names=roni,unknown')).status).toBe(400);
    expect((await request(app).get('/api/enso/indices?from=2020-13-01')).status).toBe(400);
    expect((await request(app).get('/api/enso/indices?from=2021-01-01&to=2020-01-01')).status).toBe(400);
  });
});
