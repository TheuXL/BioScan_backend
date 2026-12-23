# ENSO (El Niño / La Niña) API Module

Módulo de monitoramento do **ENSO** (El Niño–Oscilação Sul). Sincroniza os índices oficiais do **NOAA Climate Prediction Center (CPC)** e do **NOAA Physical Sciences Laboratory (PSL)** no MongoDB, classifica a fase atual (El Niño / Neutro / La Niña), a intensidade e a tendência, guarda a **previsão oficial do CPC** (status de alerta, synopsis e probabilidades) e traduz a fase para o **Brasil**: padrão esperado por região, previsão sazonal do Open-Meteo, avisos do INMET e sinais observados (focos, eventos e temperatura global).

A especificação completa (todas as fases, fontes e configuração) está em [ElNino.md](./ElNino.md). Este README cobre o que já está implementado (fases 1 a 5).

## 📋 Índice

- [Fonte de Dados](#-fonte-de-dados)
- [Estrutura do Módulo](#-estrutura-do-módulo)
- [Classificação](#-classificação)
- [Endpoints da API](#-endpoints-da-api)
- [Sincronização Automática](#-sincronização-automática)
- [Estrutura de Dados](#-estrutura-de-dados)
- [Testes](#-testes)

## 📊 Fonte de Dados

Todos os arquivos são públicos (dado do governo dos EUA, uso comercial permitido), sem autenticação.

### Índices

| Índice | URL | Formato | Atualização |
|--------|-----|---------|-------------|
| RONI (principal) | `https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt` | `SEAS YR ANOM` | Mensal |
| ONI | `https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt` | `SEAS YR TOTAL ANOM` | Mensal |
| Niño 1+2, 3, 3.4, 4 semanal | `https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for` | `DDMMMYYYY` + 4 pares `SST SSTA` | Semanal (segunda-feira) |
| MEI.v2 | `https://psl.noaa.gov/enso/mei/data/meiv2.data` | `YYYY` + 12 bimestres (`DJ` … `ND`) | Mensal (~dia 10) |
| SOI | `https://www.cpc.ncep.noaa.gov/data/indices/soi` | Bloco `STANDARDIZED DATA` | Mensal |
| SOI equatorial | `https://www.cpc.ncep.noaa.gov/data/indices/reqsoi.for` | Tabela única | Mensal |
| Alísios 850 hPa (central, leste, oeste) | `.../cpac850`, `.../epac850`, `.../wpac850` | Bloco `STANDARDIZED DATA` | Mensal |
| OLR 160°E–160°W | `.../olr` | Bloco `STANDARDIZED DATA` | Mensal |
| Vento zonal 200 hPa | `.../zwnd200` | Bloco `STANDARDIZED DATA` | Mensal |

### Previsão oficial

| Conteúdo | URL | Atualização |
|----------|-----|-------------|
| ENSO Diagnostic Discussion (status de alerta, synopsis, texto, próxima emissão) | `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml` | Mensal (2ª quinta-feira) |
| Probabilidades oficiais (9 trimestres) | `https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/probabilities/` | Mensal |
| Plume de modelos do IRI | `https://iri.columbia.edu/our-expertise/climate/forecasts/enso/current/` | Apenas link |
| Plume Niño 3.4 do NMME (anomalia de temperatura da superfície na caixa 5°N–5°S, 170°W–120°W) | `https://ftp.cpc.ncep.noaa.gov/NMME/realtime_anom/ENSMEAN/` | Mensal | Grades NetCDF clássicas da média de cada modelo e do conjunto NMME |
| Mapas sazonais de anomalia de chuva e temperatura no Brasil | `https://sftp.cptec.inpe.br/clima/MultiModelo/binctl/` | Mensal | Grades GrADS do multimodelo CPTEC/INMET/FUNCEME; CC BY-ND 3.0 |

### Brasil

| Conteúdo | Origem | Atualização | Observação |
|----------|--------|-------------|------------|
| Anomalias sazonais de chuva (mm) e temperatura (K) | Open-Meteo Seasonal (`OpenMeteoService.getSeasonal`, ECMWF SEAS5) | Diária (1 execução por dia) | CC BY 4.0, uso não comercial; 14 pontos em uma única requisição |
| Avisos meteorológicos ativos | INMET `https://apiprevmet3.inmet.gov.br/avisos/ativos` | A cada 30 min | Sem chave; timeout 10 s e retry 1 s / 3 s / 9 s |
| Eventos naturais abertos | NASA EONET (`NasaEonetService.getEvents`) | A cada 30 min | Filtrados pela área do Brasil e pelas categorias de seca, fumaça, incêndio, inundação, tempestade, deslizamento e temperatura extrema |
| Focos de incêndio | Coleção `nasa_fire` (módulo NasaFire) | Leitura | Sem chamada externa |
| Anomalia global de temperatura | Coleção `nasa_gistemp` (módulo NasaGistemp) | Leitura | Sem chamada externa |
| Notícias | GNews (se houver `GNEWS_API_KEY`) e RSS da Agência Brasil | A cada 30 min | Só título, veículo, data e link; filtro por El Niño / La Niña / ENSO |

A região de cada ponto (focos e eventos) vem de retângulos aproximados por região (`BRAZIL_REGION_BBOXES`), testados na ordem Sul, Sudeste, Nordeste, Centro-Oeste e Norte. Avisos do INMET usam os nomes de região e estado enviados pela própria fonte.

### Cota

O Open-Meteo gratuito permite 10.000 chamadas por dia; o módulo usa no máximo 8.000 (80%). Cada execução regional custa `14 pontos × ⌈183 / 14⌉ = 196` chamadas, reservadas no MongoDB (`enso_api_usage`) **antes** da requisição. Se a reserva passar do orçamento, ela é desfeita e a tarefa falha sem chamar a fonte; a página continua servindo a última execução gravada. A execução agendada e a inicial são puladas quando já existe uma execução do dia, então reinícios não gastam cota.

O GNews gratuito permite 100 requisições por dia; o módulo agenda 48 (a cada 30 min) e usa no máximo 80. Cada execução reserva 1 chamada **antes** da requisição. Sem `GNEWS_API_KEY`, a tarefa usa só os RSS oficiais e não gasta cota. HTTP 403 do GNews marca o orçamento como esgotado até 00:00 UTC. A carga inicial de notícias só roda se a última coleta tiver mais de 30 min.

### Parsing

- Os arquivos têm colunas de largura fixa e valores podem colar no anterior (`25.8-0.4`, `2027-999.9`). Os números são extraídos com `/-?\d+\.\d+/g`, nunca com `split` por espaço.
- Valores com módulo ≥ 99 (`-99.9`, `-999.9`, `-999.00`) são tratados como ausentes e não são gravados.
- Trimestres usam o **mês central** como data (`DJF 1950` → `1950-01-01`, `SON 2026` → `2026-10-01`).
- Bimestres do MEI usam o **2º mês** (`DJ 1979` → `1979-01-01`, `ON 2026` → `2026-11-01`).
- Índices atmosféricos gravam o **valor padronizado** (bloco `STANDARDIZED DATA`), comparável entre índices.
- Séries semanais usam a data da semana (`09DEC2026` → `2026-12-09`); `value` é a anomalia e `total` a temperatura absoluta.
- O HTML do CPC é lido por regex (sem dependência nova). Se o layout mudar, o último snapshot válido é mantido e o erro fica em `tasks.outlook.lastError`.

## 📁 Estrutura do Módulo

```
ELNINO/
├── ElNino.md               # Especificação completa (todas as fases)
├── ElNinoTypes.ts          # Enums, URLs, limiares, regiões, regras de impacto, cota, SYNC_CONFIG, COLLECTION
├── ElNinoModels.ts         # Modelos MongoDB enso_index_series, enso_outlook, enso_regional_outlook, enso_alert_cache, enso_news_cache, enso_api_usage e enso_chart_cache
├── ElNinoService.ts        # Download, parsing, sincronização, classificação, episódios e leitura Brasil
├── ElNinoController.ts     # Controllers HTTP
├── ElNinoRoutes.ts         # Definição de rotas
├── ElNinoMiddleware.ts     # Validação de índices, datas, limite, tarefa, região, filtros de avisos, dias e notícias
└── README.md               # Esta documentação
```

Montado em `src/index.js` **depois** do `mongoose.connect` (módulo sync + Mongo), em `/api/enso`, e exposto no `/health` como `enso`. Recebe `openMeteoService` e `nasaEonetService` já criados no `index.js`.

## 🧭 Classificação

| Item | Regra |
|------|-------|
| Fase | Último RONI: `≥ +0,5` El Niño, `≤ −0,5` La Niña, senão Neutro |
| Episódio | Trimestres consecutivos do RONI do mesmo lado do limiar |
| Estabelecido | Episódio com ≥ 5 trimestres consecutivos |
| Intensidade (pico do episódio) | Fraco 0,5–0,9 · Moderado 1,0–1,4 · Forte 1,5–1,9 · Muito forte ≥ 2,0 |
| Tendência | Niño 3.4 semanal mais recente × média das 4 semanas anteriores (±0,2) |
| Concordância | ONI, MEI, Niño 3.4 semanal e SOI (sinal invertido) classificados com o mesmo limiar de ±0,5 |
| Status oficial | `ENSO Alert System Status` da última discussion, normalizado (`el_nino_advisory`, `la_nina_watch`, `not_active`, ...) |
| Padrão regional | `BRAZIL_IMPACT_RULES` por fase e região: chuva e temperatura (`above`, `below`, `irregular`, `normal`), riscos, estações (`DJF`, `MAM`, `JJA`, `SON`) e camadas sugeridas |
| Veredito da previsão | Média da anomalia de chuva dos próximos 3 meses × padrão esperado: `confirms` (mesmo sinal), `diverges` (sinal oposto) ou `neutral` (padrão `irregular`/`normal`, sem previsão ou anomalia abaixo de 10 mm) |
| Severidade dos avisos | `Perigo Potencial` → `potential_danger` (1), `Perigo` → `danger` (2), `Grande Perigo` → `great_danger` (3) |
| Grupo dos avisos | `rain` (chuva, tempestade, acumulado, granizo), `dry` (umidade, calor, seca, estiagem) ou `other` |

## 🛣️ Endpoints da API

### GET /api/enso

Estado atual. Retorna `503` enquanto a primeira sincronização não terminar.

```json
{
  "phase": "el_nino",
  "intensity": "very_strong",
  "established": true,
  "trend": "rising",
  "agreement": {
    "agreeing": 4,
    "total": 4,
    "votes": [
      { "index": "oni", "value": 2.73, "phase": "el_nino", "agrees": true },
      { "index": "mei", "value": 2.63, "phase": "el_nino", "agrees": true },
      { "index": "nino34_weekly", "value": 3.6, "phase": "el_nino", "agrees": true },
      { "index": "soi", "value": -1.1, "phase": "el_nino", "agrees": true }
    ]
  },
  "officialStatus": "el_nino_advisory",
  "nextOutlookAt": "2027-01-14T00:00:00.000Z",
  "primaryIndex": "roni",
  "episode": {
    "phase": "el_nino",
    "start": { "date": "2026-06-01T00:00:00.000Z", "label": "MJJ 2026", "value": 0.97 },
    "end": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.15 },
    "seasons": 5,
    "peak": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.15 },
    "intensity": "very_strong",
    "established": true,
    "ongoing": true
  },
  "latest": {
    "roni": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.15 },
    "oni": { "date": "2026-10-01T00:00:00.000Z", "label": "SON 2026", "value": 2.73, "total": 29.44 },
    "nino34Weekly": { "date": "2026-12-09T00:00:00.000Z", "label": "09DEC2026", "value": 3.6, "total": 30.2 },
    "mei": { "date": "2026-11-01T00:00:00.000Z", "label": "ON 2026", "value": 2.63 },
    "soi": { "date": "2026-11-01T00:00:00.000Z", "label": "NOV 2026", "value": -1.1 }
  },
  "source": "NOAA CPC",
  "sourceUrl": "https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt",
  "updatedAt": "2026-12-20T20:15:31.831Z"
}
```

### GET /api/enso/indices

| Query | Descrição |
|-------|-----------|
| `names` | Lista separada por vírgula (padrão `roni,oni,nino34_weekly`). Válidos: `roni`, `oni`, `nino12_weekly`, `nino3_weekly`, `nino34_weekly`, `nino4_weekly`, `mei`, `soi`, `soi_eq`, `trade_cpac`, `trade_epac`, `trade_wpac`, `olr`, `u200` |
| `from`, `to` | Intervalo `YYYY-MM-DD` (opcionais) |

Resposta: `{ count, series: [{ index, frequency, source, sourceUrl, count, points: [{ date, label, value, total? }] }] }`. `frequency` = `seasonal` | `bimonthly` | `monthly` | `weekly`. Erros: `400` para nome ou data inválidos.

### GET /api/enso/indices/:name

Uma série completa (aceita `from` / `to`). `404` se o índice não existir.

### GET /api/enso/episodes

Episódios históricos do RONI (estabelecidos ou em curso), do mais recente para o mais antigo. Query `limit` (1–100, padrão 30).

```json
{
  "count": 1,
  "episodes": [
    {
      "phase": "el_nino",
      "start": { "date": "1997-05-01T00:00:00.000Z", "label": "AMJ 1997", "value": 0.83 },
      "end": { "date": "1998-04-01T00:00:00.000Z", "label": "MAM 1998", "value": 0.81 },
      "seasons": 12,
      "peak": { "date": "1997-12-01T00:00:00.000Z", "label": "NDJ 1997", "value": 2.28 },
      "intensity": "very_strong",
      "established": true,
      "ongoing": false
    }
  ]
}
```

### GET /api/enso/forecast

Último snapshot da previsão oficial. Retorna `503` enquanto a primeira sincronização não terminar.

```json
{
  "issuedAt": "2026-12-10T00:00:00.000Z",
  "alertStatus": "El Niño Advisory",
  "officialStatus": "el_nino_advisory",
  "synopsis": "A strong-to-very strong El Niño is likely through January-March 2027 (remaining greater than an 81% chance), before weakening through the Northern Hemisphere spring.",
  "discussionText": "During November, El Niño continued to strengthen ...",
  "nextIssue": "2027-01-14T00:00:00.000Z",
  "probabilitiesIssuedAt": "2026-12-01T00:00:00.000Z",
  "probabilities": [
    { "season": "NDJ", "date": "2026-12-01T00:00:00.000Z", "laNina": 0, "neutral": 0, "elNino": 100 },
    { "season": "JAS", "date": "2027-08-01T00:00:00.000Z", "laNina": 51, "neutral": 44, "elNino": 5 }
  ],
  "sources": [
    { "name": "CPC ENSO Diagnostic Discussion", "url": "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml" },
    { "name": "CPC ENSO Probabilities", "url": "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/probabilities/" }
  ],
  "iriUrl": "https://iri.columbia.edu/our-expertise/climate/forecasts/enso/current/",
  "updatedAt": "2026-12-20T20:47:03.758Z"
}
```

`date` de cada probabilidade é o mês central do trimestre.

### GET /api/enso/brazil-outlook

Padrão esperado da fase atual, previsão sazonal e avisos ativos por região. Query `region` opcional (`north`, `northeast`, `midwest`, `southeast`, `south`). Retorna `503` enquanto não houver índices sincronizados.

```json
{
  "phase": "el_nino",
  "intensity": "very_strong",
  "season": "DJF",
  "regions": [
    {
      "region": "north",
      "bbox": [-74, -13.7, -46, 5.3],
      "pattern": {
        "rain": "below",
        "temperature": "above",
        "risks": ["drought", "low_rivers", "fire", "smoke"],
        "suggestedLayers": ["incendio-nasa", "eventos-naturais"],
        "inSeason": true
      },
      "forecast": {
        "runDate": "2026-12-21T00:00:00.000Z",
        "months": [
          { "month": "2026-12-01T00:00:00.000Z", "precipitationAnomaly": 0.07, "temperatureAnomaly": 1.47 },
          { "month": "2027-01-01T00:00:00.000Z", "precipitationAnomaly": -63.8, "temperatureAnomaly": 2.2 },
          { "month": "2027-02-01T00:00:00.000Z", "precipitationAnomaly": -51.37, "temperatureAnomaly": 2.3 }
        ],
        "meanPrecipitationAnomaly": -38.37,
        "meanTemperatureAnomaly": 1.99
      },
      "agreement": "confirms",
      "alerts": { "active": 2, "maxSeverity": "potential_danger" }
    }
  ],
  "sources": [
    { "name": "Open-Meteo (ECMWF SEAS5)", "url": "https://open-meteo.com/en/docs/seasonal-forecast-api" },
    { "name": "INMET", "url": "https://alertas2.inmet.gov.br/" },
    { "name": "CPTEC/INPE", "url": "https://clima.cptec.inpe.br/" }
  ],
  "attribution": { "name": "Open-Meteo", "url": "https://open-meteo.com/", "license": "CC BY 4.0" },
  "updatedAt": "2026-12-21T00:00:00.000Z"
}
```

`pattern` é `null` na fase neutra; `forecast` é `null` enquanto não houver execução regional.

### GET /api/enso/alerts

Avisos do INMET ainda não encerrados (ativos e futuros), do mais severo para o menos severo, sem o polígono. Query opcional: `region`, `uf` (sigla maiúscula, ex. `SP`), `severity` (`potential_danger`, `danger`, `great_danger`) e `group` (`rain`, `dry`, `other`).

```json
{
  "count": 1,
  "stale": false,
  "fetchedAt": "2026-12-21T02:40:31.574Z",
  "source": "INMET",
  "sourceUrl": "https://alertas2.inmet.gov.br/",
  "cemadenUrl": "http://mapainterativo.cemaden.gov.br/",
  "alerts": [
    {
      "alertId": 56781,
      "event": "Tempestade",
      "group": "rain",
      "severity": "potential_danger",
      "severityLevel": 1,
      "color": "#FFFE00",
      "start": "2026-12-22T03:01:00.000Z",
      "end": "2026-12-23T02:59:00.000Z",
      "states": ["RS", "SC"],
      "regions": ["south"],
      "risks": ["Chuva entre 20 e 30 mm/h ou até 50 mm/dia ..."],
      "instructions": ["Em caso de rajadas de vento, não se abrigue debaixo de árvores ..."],
      "source": "INMET",
      "fetchedAt": "2026-12-21T02:40:31.574Z",
      "active": false
    }
  ]
}
```

`stale` = `true` quando a última leitura bem-sucedida do INMET tem mais de 90 minutos; a lista continua sendo servida a partir do MongoDB.

### GET /api/enso/alerts/geometry

Mesmos filtros de `/alerts`. Lê só a `enso_alert_cache` e devolve um GeoJSON `FeatureCollection` com o polígono de cada aviso ainda não encerrado. A lista de `/alerts` continua sem geometria.

```json
{
  "type": "FeatureCollection",
  "count": 1,
  "stale": false,
  "fetchedAt": "2026-12-21T02:40:31.574Z",
  "source": "INMET",
  "sourceUrl": "https://alertas2.inmet.gov.br/",
  "features": [
    {
      "type": "Feature",
      "geometry": { "type": "Polygon", "coordinates": [] },
      "properties": {
        "alertId": 56781,
        "event": "Tempestade",
        "severity": "potential_danger",
        "severityLevel": 1,
        "color": "#FFFE00",
        "start": "2026-12-22T03:01:00.000Z",
        "end": "2026-12-23T02:59:00.000Z",
        "states": ["RS", "SC"],
        "regions": ["south"],
        "active": false
      }
    }
  ]
}
```

### GET /api/enso/signals

Sinais observados por região nos últimos `days` dias (1–10, padrão 7).

```json
{
  "days": 7,
  "fires": {
    "status": "ok",
    "total": 366,
    "byRegion": [{ "region": "north", "count": 57 }, { "region": "northeast", "count": 252 }],
    "latestDate": "2026-12-20",
    "source": "NASA FIRMS"
  },
  "events": {
    "status": "ok",
    "total": 0,
    "byRegion": [{ "region": "north", "count": 0 }],
    "items": [],
    "fetchedAt": "2026-12-21T02:40:32.949Z",
    "source": "NASA EONET",
    "sourceUrl": "https://eonet.gsfc.nasa.gov/"
  },
  "alerts": {
    "total": 4,
    "byRegion": [{ "region": "north", "count": 2 }],
    "bySeverity": [{ "severity": "potential_danger", "count": 4 }],
    "stale": false,
    "fetchedAt": "2026-12-21T02:40:31.574Z"
  },
  "globalTemperature": { "year": 2026, "month": "Sep", "anomaly": 1.38, "source": "NASA GISTEMP" }
}
```

`byRegion` sempre traz as 5 regiões. `status` = `unavailable` quando não há focos gravados no período ou o EONET ainda não foi lido.

### GET /api/enso/news

Query `limit` (1–30, padrão 20). Lê só a `enso_news_cache`.

```json
{
  "count": 1,
  "limit": 20,
  "stale": false,
  "fetchedAt": "2026-12-22T21:00:00.000Z",
  "source": "Agência Brasil",
  "sourceUrl": "https://agenciabrasil.ebc.com.br/",
  "items": [
    {
      "title": "Verão sob efeito do El Niño terá calor excessivo e chuvas extremas",
      "sourceName": "Agência Brasil",
      "publishedAt": "2026-12-21T11:02:00.000Z",
      "link": "https://agenciabrasil.ebc.com.br/meio-ambiente/noticia/2026-12/verao-sob-o-efeito-do-el-nino-tera-calor-excessivo-e-chuvas-extremas",
      "description": "Os termômetros podem superar os 40 graus...",
      "imageUrl": "https://imagens.ebc.com.br/exemplo.jpg"
    }
  ]
}
```

Devolve o trecho curto e a capa quando a fonte informa. Não devolve o corpo da matéria. `stale` fica `true` quando a última coleta tem mais de 90 min.

### GET /api/enso/plume

Plume mensal do Niño 3.4 a partir das grades NMME. `503` enquanto a primeira sincronização de gráficos não terminar.

```json
{
  "issuedAt": "2026-12-08T00:00:00.000Z",
  "source": { "name": "NOAA CPC NMME", "url": "https://www.cpc.ncep.noaa.gov/products/NMME/" },
  "models": [
    { "id": "NMME", "name": "NMME", "points": [{ "date": "2026-12-01T00:00:00.000Z", "value": 3.34 }] }
  ],
  "updatedAt": "2026-12-22T11:20:00.000Z"
}
```

### GET /api/enso/brazil-maps

Grade sazonal do CPTEC. Query `season` e `year` juntas (opcional) e `variable` = `precipitation` (padrão) | `temperature`. Sem estação, devolve a mais recente já iniciada. `values` segue a grade de sul para norte e de oeste para leste; `null` é ponto sem dado.

### GET /api/enso/sync-status

`{ isRunning, tasks: { indices | outlook | regional | alerts | news | charts: { isSyncing, lastSyncTime, lastError, interval } }, budgets: { open_meteo, gnews: { usedToday, dailyBudget, dailyLimit, budgetExhausted } } }`.

### POST /api/enso/sync

Executa uma tarefa sob demanda. Query `task` = `indices` (padrão) | `outlook` | `regional` | `alerts` | `news` | `charts`.

- `indices`: `{ message, task, upserted, modified, sources: [{ file, state, records, error? }] }`, com `state` = `updated` | `unchanged` | `failed`.
- `outlook`: `{ message, task, issuedAt, probabilities }`.
- `regional`: `{ message, task, runDate, skipped, regions, points, apiCalls }`. A execução manual roda mesmo que já exista a do dia, mas também reserva cota e falha com `500` se o orçamento acabou.
- `alerts`: `{ message, task, alerts, removed, events }`.
- `news`: `{ message, task, skipped, upserted, sources }`. A execução manual ignora a janela de 30 min, mas ainda reserva a cota do GNews quando a chave existe.
- `charts`: `{ message, task, skipped, plumeModels, maps }`. A execução automática é pulada se plume e mapas já foram gravados no dia.

`400` para tarefa inválida; `409` se a mesma tarefa já estiver em andamento.

## ⏰ Sincronização Automática

| Tarefa | Cron (UTC) | Fontes |
|--------|-----------|--------|
| `indices` | `30 15 * * *` (diário) | Todos os arquivos de índices (11 downloads em paralelo) |
| `outlook` | `0 16 * * 4` (quinta-feira) | Discussion + probabilidades do CPC |
| `regional` | `0 7 * * *` (diário) | Open-Meteo Seasonal (14 pontos, 1 requisição) |
| `alerts` | `*/30 * * * *` | INMET (avisos ativos) + NASA EONET (eventos abertos dos últimos 30 dias) |
| `news` | `*/30 * * * *` | GNews (1 busca, se houver chave) + RSS da Agência Brasil |
| `charts` | `20 8 * * *` (diário) | Grades NMME do Niño 3.4 e mapas sazonais do CPTEC |

- Cada tarefa roda uma vez ao iniciar o serviço e tem trava própria (`isSyncing`). A tarefa `news` só roda no start se a última coleta tiver mais de 30 min.
- Índices: um hash SHA-1 em memória pula o parsing quando o arquivo não mudou; gravação idempotente com `bulkWrite` + `upsert` pela chave única `{ index, date }`. Falha em um arquivo não interrompe os outros; o erro fica em `tasks.indices.lastError`.
- Outlook: `upsert` pela chave única `issuedAt` (um documento por emissão, mantendo o histórico).
- Regional: pulada se já existe execução do dia; grava a média dos pontos por região e os pontos individuais com `upsert` pela chave `{ region, runDate }`.
- Alertas: INMET e EONET rodam em paralelo e um não bloqueia o outro. Os avisos são deduplicados por `id` (o mesmo aviso pode vir em `hoje` e `futuro`), gravados com `upsert` por `alertId`, e os que saíram do snapshot são removidos. Se o INMET falhar após as 3 novas tentativas, os avisos gravados continuam sendo servidos com `stale`. Os eventos do EONET ficam em memória.
- Notícias: RSS da Agência Brasil (meio ambiente e últimas) filtrados por El Niño, La Niña ou ENSO; GNews só com `GNEWS_API_KEY`. Deduplicação por `link`, no máximo 30 itens, TTL de 30 dias em `publishedAt`. Falha de uma fonte não apaga o cache.

## 🗄️ Estrutura de Dados

Coleção `enso_index_series` (~16 mil documentos):

| Campo | Tipo | Exemplo |
|-------|------|---------|
| `index` | string | `roni` |
| `frequency` | `seasonal` \| `bimonthly` \| `monthly` \| `weekly` | `seasonal` |
| `date` | Date | `2026-10-01` |
| `label` | string | `SON 2026` |
| `value` | number | `2.15` |
| `total` | number (opcional) | `29.44` |
| `source` | string | `NOAA CPC` / `NOAA PSL` |
| `sourceUrl` | string | URL do arquivo |

Índice único: `{ index: 1, date: 1 }`.

Coleção `enso_outlook` (1 documento por emissão):

| Campo | Tipo |
|-------|------|
| `issuedAt` | Date (único) |
| `alertStatus` | string |
| `synopsis` | string |
| `discussionText` | string |
| `nextIssue` | Date \| null |
| `probabilitiesIssuedAt` | Date |
| `probabilities` | `[{ season, date, laNina, neutral, elNino }]` |
| `sources` | `[{ name, url }]` |

Coleção `enso_regional_outlook` (5 documentos por dia, TTL de 90 dias em `runDate`):

| Campo | Tipo |
|-------|------|
| `region` | `north` \| `northeast` \| `midwest` \| `southeast` \| `south` |
| `runDate` | Date (dia UTC da execução) |
| `months` | `[{ month, precipitationAnomaly, temperatureAnomaly }]` (média dos pontos) |
| `points` | `[{ name, lat, lon, months }]` |
| `source`, `sourceUrl` | string |

Índice único: `{ region: 1, runDate: 1 }`.

Coleção `enso_alert_cache` (1 documento por aviso, TTL em `expiresAt` = fim do aviso + 1 dia):

| Campo | Tipo |
|-------|------|
| `alertId` | number (único) |
| `event`, `color`, `source` | string |
| `group` | `rain` \| `dry` \| `other` |
| `severity`, `severityLevel` | string, 1–3 |
| `start`, `end`, `fetchedAt`, `expiresAt` | Date |
| `states` | siglas de UF |
| `regions` | regiões |
| `risks`, `instructions` | string[] |
| `geometry` | GeoJSON do polígono do aviso |

Índice: `{ regions: 1, severityLevel: -1 }`.

Coleção `enso_news_cache` (TTL de 30 dias em `publishedAt`):

| Campo | Tipo |
|-------|------|
| `link` | string (único) |
| `title` | string |
| `sourceName` | string |
| `description` | trecho curto ou `null` |
| `imageUrl` | capa `https` ou `null` |
| `publishedAt`, `fetchedAt` | Date |

Coleção `enso_api_usage` (contador de cota, TTL de 7 dias em `lastCallAt`):

| Campo | Tipo |
|-------|------|
| `provider` | `open_meteo` \| `gnews` |
| `day` | string `YYYY-MM-DD` (UTC) |
| `count` | number |
| `lastCallAt` | Date |

Índice único: `{ provider: 1, day: 1 }`.

## 🧪 Testes

`src/__tests__/ElNino/ElNino.test.js` — integração real (NOAA CPC / PSL, Open-Meteo, INMET, NASA EONET, Agência Brasil + MongoDB), sem mocks:

```bash
npx jest src/__tests__/ElNino
```
