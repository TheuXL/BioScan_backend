import axios from 'axios';
import {
  buildScopeKey,
  isMongoConnected,
  reconcileProxyScope
} from '../../cache/proxyReconciliation';
import { getProxyCacheEntryModel } from '../../cache/ProxyCacheModels';
import { SINGLE_PAYLOAD_RESOURCE_KEY, singlePayloadCacheItems } from '../../cache/proxyCacheHelpers';

const SST_IMAGERY_SOURCE = 'gibs_sst_anomaly_map';
const SST_IMAGERY_TTL_MS = 12 * 60 * 60 * 1000;
const SST_WMS_URL = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi';
const SST_WMS_LAYER = 'GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies';
const SST_MAP_WIDTH = 1200;
const SST_MAP_HEIGHT = 600;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface SstImageryCachePayload {
  pngBase64: string;
  contentType: string;
}

function isPng(buffer: Buffer): boolean {
  return buffer.length > PNG_SIGNATURE.length && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
}

function decodeCachedPng(payload: unknown): Buffer | null {
  if (!payload || typeof payload !== 'object') return null;
  const pngBase64 = (payload as SstImageryCachePayload).pngBase64;
  if (typeof pngBase64 !== 'string' || pngBase64 === '') return null;
  const buffer = Buffer.from(pngBase64, 'base64');
  return isPng(buffer) ? buffer : null;
}

async function readCachedImagery(scopeKey: string): Promise<{ png: Buffer; fresh: boolean } | null> {
  if (!isMongoConnected()) return null;
  const doc = await getProxyCacheEntryModel()
    .findOne({
      source: SST_IMAGERY_SOURCE,
      scopeKey,
      resourceKey: SINGLE_PAYLOAD_RESOURCE_KEY
    })
    .lean();
  if (!doc) return null;
  const png = decodeCachedPng(doc.payload);
  if (!png) return null;
  return {
    png,
    fresh: Date.now() - doc.lastRefreshedAt.getTime() < SST_IMAGERY_TTL_MS
  };
}

async function fetchSstAnomalyMap(date: string): Promise<Buffer> {
  const response = await axios.get<ArrayBuffer>(SST_WMS_URL, {
    params: {
      SERVICE: 'WMS',
      REQUEST: 'GetMap',
      VERSION: '1.1.1',
      LAYERS: SST_WMS_LAYER,
      STYLES: '',
      SRS: 'EPSG:4326',
      BBOX: '-180,-90,180,90',
      WIDTH: String(SST_MAP_WIDTH),
      HEIGHT: String(SST_MAP_HEIGHT),
      FORMAT: 'image/png',
      TRANSPARENT: 'TRUE',
      TIME: date
    },
    responseType: 'arraybuffer',
    timeout: 30000,
    headers: { Accept: 'image/png' }
  });
  const contentType = String(response.headers['content-type'] || '');
  const buffer = Buffer.from(response.data);
  if (response.status !== 200 || contentType.includes('xml') || !isPng(buffer)) {
    throw new Error('NASA GIBS GetMap did not return a PNG for the SST anomaly.');
  }
  return buffer;
}

export async function getSstAnomalyMap(date: string): Promise<Buffer> {
  const scopeKey = buildScopeKey(SST_IMAGERY_SOURCE, { date });
  const cached = await readCachedImagery(scopeKey);
  if (cached?.fresh) return cached.png;

  try {
    const png = await fetchSstAnomalyMap(date);
    if (isMongoConnected()) {
      await reconcileProxyScope({
        mode: 'delta',
        source: SST_IMAGERY_SOURCE,
        scopeKey,
        items: singlePayloadCacheItems({
          pngBase64: png.toString('base64'),
          contentType: 'image/png'
        })
      });
    }
    return png;
  } catch (error: unknown) {
    if (cached) return cached.png;
    throw error;
  }
}
