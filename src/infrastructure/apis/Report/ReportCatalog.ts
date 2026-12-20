import type { GlobeLayerId } from '../Globe/GlobeTypes';
import type { ReportLocale } from './ReportLocale';
import type { ReportLayerCatalogEntry, ReportLayerSource, ReportLayerText } from './ReportTypes';

export const REPORT_LAYER_SOURCES: Record<GlobeLayerId, ReportLayerSource> = {
  incendio: {
    cor: '#E8541E',
    fonte: 'NASA FIRMS',
    instituicao: 'NASA Earth Science Data Systems (LANCE)',
    portal: 'https://firms.modaps.eosdis.nasa.gov/',
    endpoint: '/api/fire/nasa',
    severidadeLimites: [30, 80, Number.POSITIVE_INFINITY],
    referencias: [
      'Schroeder, W., Oliva, P., Giglio, L., and Csiszar, I. A., 2014, The New VIIRS 375 m active fire detection data product: Algorithm description and initial assessment. Remote Sensing of Environment, 143, 85-96.',
      'Giglio, L., Schroeder, W., and Justice, C. O., 2016, The collection 6 MODIS active fire detection algorithm and fire products. Remote Sensing of Environment, 178, 31-41.',
      'NASA FIRMS, Fire Information for Resource Management System. https://firms.modaps.eosdis.nasa.gov/.'
    ],
    sites: [
      { titulo: 'NASA FIRMS', url: 'https://firms.modaps.eosdis.nasa.gov/' },
      { titulo: 'NASA Earthdata - Active Fire Data', url: 'https://www.earthdata.nasa.gov/data/tools/firms' }
    ]
  },
  sismo: {
    cor: '#C98A00',
    fonte: 'USGS Earthquake Hazards Program',
    instituicao: 'U.S. Geological Survey (ANSS ComCat)',
    portal: 'https://earthquake.usgs.gov/',
    endpoint: '/api/globe/sismos',
    severidadeLimites: [2, 4, 6, 7, Number.POSITIVE_INFINITY],
    referencias: [
      'U.S. Geological Survey, Earthquake Hazards Program, 2017, Advanced National Seismic System (ANSS) Comprehensive Catalog of Earthquake Events and Products. https://doi.org/10.5066/F7MS3QZH.',
      'U.S. Geological Survey, FDSN Event Web Service. https://earthquake.usgs.gov/fdsnws/event/1/.'
    ],
    sites: [
      { titulo: 'USGS Earthquake Hazards Program', url: 'https://earthquake.usgs.gov/' },
      { titulo: 'ComCat Documentation', url: 'https://earthquake.usgs.gov/data/comcat/' }
    ]
  },
  ameacada_gbif: {
    cor: '#2F8F4E',
    fonte: 'GBIF',
    instituicao: 'Global Biodiversity Information Facility',
    portal: 'https://www.gbif.org/',
    endpoint: '/api/globe/especies-ameacadas',
    referencias: [
      'GBIF.org, GBIF Occurrence API. https://www.gbif.org/developer/occurrence.',
      'IUCN, The IUCN Red List of Threatened Species. https://www.iucnredlist.org/.'
    ],
    sites: [
      { titulo: 'GBIF', url: 'https://www.gbif.org/' },
      { titulo: 'IUCN Red List', url: 'https://www.iucnredlist.org/' }
    ]
  },
  lixo_marinho: {
    cor: '#1E8FA8',
    fonte: 'EPA Region 9 - Marine Debris',
    instituicao: 'U.S. Environmental Protection Agency',
    portal: 'https://gispub.epa.gov/arcgis/rest/services/R9MarineDebris',
    endpoint: '/api/ocean/epa',
    referencias: [
      'U.S. EPA Region 9, R9MarineDebris ArcGIS REST Services. https://gispub.epa.gov/arcgis/rest/services/R9MarineDebris.',
      'U.S. EPA, Trash Free Waters Program. https://www.epa.gov/trash-free-waters.'
    ],
    sites: [
      { titulo: 'EPA R9 Marine Debris (ArcGIS REST)', url: 'https://gispub.epa.gov/arcgis/rest/services/R9MarineDebris' },
      { titulo: 'EPA Trash Free Waters', url: 'https://www.epa.gov/trash-free-waters' }
    ]
  },
  geleira: {
    cor: '#2F7FB5',
    fonte: 'GLIMS',
    instituicao: 'National Snow and Ice Data Center (NSIDC)',
    portal: 'https://www.glims.org/',
    endpoint: '/api/globe/geleiras',
    referencias: [
      'Raup, B., Racoviteanu, A., Khalsa, S. J. S., Helm, C., Armstrong, R., and Arnaud, Y., 2007, The GLIMS geospatial glacier database: A new tool for studying glacier change. Global and Planetary Change, 56, 101-110.',
      'GLIMS Consortium, 2005, GLIMS Glacier Database, Version 1. NSIDC. https://doi.org/10.7265/N5V98602.'
    ],
    sites: [
      { titulo: 'GLIMS', url: 'https://www.glims.org/' },
      { titulo: 'NSIDC - GLIMS Glacier Database', url: 'https://nsidc.org/data/nsidc-0272' }
    ]
  }
};

export function resolveLayerCatalog(locale: ReportLocale, layerId: GlobeLayerId): ReportLayerCatalogEntry {
  const source = REPORT_LAYER_SOURCES[layerId];
  const text = locale.object<ReportLayerText>(`layers.${layerId}`);
  return {
    ...source,
    titulo: text.title,
    descricao: text.description,
    severidade: text.severity,
    severidadeRotulos: text.severityLabels,
    severidadeFaixas: source.severidadeLimites?.map((upperBound, i) => ({
      upperBound,
      label: text.severityBands?.[i] ?? String(upperBound)
    })),
    siglas: Object.entries(text.acronyms),
    limitacoes: text.limitations.map((item) => ({ titulo: item.title, texto: item.text })),
    sites: source.sites.map((site, i) => ({ ...site, descricao: text.sites[i] ?? '' })),
    detalhes: Object.entries(text.details)
  };
}

export function resolveContractFields(locale: ReportLocale): [string, string][] {
  return Object.entries(locale.object<Record<string, string>>('appendix.contract'));
}
