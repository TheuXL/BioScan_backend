require('dotenv').config({ path: '.env' });
const express = require('express');
const mongoose = require('mongoose');
const request = require('supertest');

const { ElNinoService } = require('../../infrastructure/apis/ELNINO/ElNinoService');
const { createReportRoutes } = require('../../infrastructure/apis/Report/ReportRoutes');
const { UsgsEarthquakeService } = require('../../infrastructure/apis/UsgsEarthquake/UsgsEarthquakeService');
const { OceanPollutionService } = require('../../infrastructure/apis/OceanPollution/OceanPollutionService');
const { GlimsService } = require('../../infrastructure/apis/GLIMS/GlimsService');

describe('Report Module - ENSO layers', () => {
  let service;
  let app;

  beforeAll(async () => {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI is required in .env file for integration tests');
    }
    await mongoose.connect(process.env.MONGODB_URI);

    service = new ElNinoService();
    app = express();
    app.locals.elNinoService = service;
    app.use(
      '/api/reports',
      createReportRoutes(express.Router(), {
        usgs: new UsgsEarthquakeService(),
        ocean: new OceanPollutionService(),
        glims: new GlimsService()
      })
    );
  }, 30000);

  afterAll(async () => {
    service.stopSync();
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.close();
    }
  }, 30000);

  test('GET /api/reports lists aviso_inmet and anomalia_sst', async () => {
    const response = await request(app).get('/api/reports');

    expect(response.status).toBe(200);
    expect(response.body.camadas.map((layer) => layer.id)).toEqual(
      expect.arrayContaining(['aviso_inmet', 'anomalia_sst'])
    );
  });

  test('GET /api/reports/aviso_inmet/pdf returns a PDF from the INMET cache', async () => {
    const geometry = await service.getAlertGeometry();
    const response = await request(app).get('/api/reports/aviso_inmet/pdf?lang=pt');

    expect(geometry.count).toBeGreaterThan(0);
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/pdf/);
    expect(response.body.slice(0, 4).toString()).toBe('%PDF');
    expect(response.body.toString('latin1')).toContain('/ca 0.35');
    expect(response.headers['content-disposition']).toContain('Avisos-Meteorologicos-INMET-pt');
    expect(decodeURIComponent(response.headers['content-disposition'])).toContain('Avisos Meteorológicos (INMET)');
  }, 60000);

  test('GET /api/reports/aviso_inmet/pdf saves the file name in the chosen language', async () => {
    const response = await request(app).get('/api/reports/aviso_inmet/pdf?lang=en');

    expect(response.status).toBe(200);
    expect(response.headers['content-disposition']).toContain('Weather-Warnings-INMET-en');
    expect(decodeURIComponent(response.headers['content-disposition'])).toContain('Weather Warnings (INMET)');
  }, 60000);

  test('GET /api/reports/anomalia_sst/pdf returns a PDF for the selected date', async () => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() - 1);
    const response = await request(app).get(
      `/api/reports/anomalia_sst/pdf?lang=pt&date=${date.toISOString().slice(0, 10)}`
    );

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/pdf/);
    expect(response.body.slice(0, 4).toString()).toBe('%PDF');
    expect(response.body.length).toBeGreaterThan(200000);
    expect(response.body.toString('latin1')).toContain('/Width 1200');
    expect(response.body.toString('latin1')).toContain('/Height 600');
  }, 60000);

  test('rejects invalid ENSO report filters', async () => {
    expect((await request(app).get('/api/reports/aviso_inmet/pdf?region=unknown')).status).toBe(400);
    expect((await request(app).get('/api/reports/anomalia_sst/pdf?date=2026-13-01')).status).toBe(400);
    expect((await request(app).get('/api/reports/unknown/pdf')).status).toBe(400);
  });
});
