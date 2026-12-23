# Report (relatórios PDF por camada)

Módulo TypeScript alinhado à [arquitetura do backend](../../../../Arquitetura.md): **Service** / **Controller** / **Routes** / **Types** / **Middleware**. Gera, com **pdfkit**, um relatório PDF por camada do globo, no formato de guia técnico (capa, sumário, tabelas e figuras numeradas), com a identidade visual e marca d'água do BioScan, em **13 idiomas** (**i18next**).

## Estrutura

```
Report/
├── ReportController.ts   # Resposta HTTP (application/pdf, attachment)
├── ReportService.ts      # Busca dos pontos via GlobeService + estatísticas
├── ReportSstImagery.ts   # Snapshot WMS da anomalia SST, com cache TTL por data
├── ReportDocument.ts     # Conteúdo e ordem das secções do relatório
├── ReportPdfLayout.ts    # Primitivas de layout (títulos, tabelas, mapa, sumário, marca d'água, texto RTL)
├── ReportCatalog.ts      # Dados fixos por camada (fonte, portal, referências, sites) + resolução dos textos traduzidos
├── ReportLocale.ts       # Instância i18next, textos e formatação de números/datas por idioma
├── ReportRoutes.ts       # Montagem em /api/reports
├── ReportTypes.ts        # Idiomas, fontes por idioma, limites, identidade visual, tipos
├── ReportMiddleware.ts   # Validação de camada, idioma e limit
├── locales/              # Textos do relatório: pt.json (origem) e uma tradução por idioma
├── assets/
│   ├── bioscan-logo.png  # Logo completa (capa)
│   ├── bioscan-mark.png  # Símbolo (marca d'água)
│   ├── world-land.json   # Contornos de terra Natural Earth 110m (mapas)
│   └── fonts/            # Fontes Noto (SIL Open Font License) para escritas não latinas
└── README.md
```

## Fonte

Os dados das camadas do globo vêm do **`GlobeService`** (mesma normalização `PontoGloboV1` das rotas `/api/globe/*` e `/api/fire/nasa`), portanto o relatório reflete exatamente o que a camada mostra no globo.

Os avisos do INMET (`aviso_inmet`) são lidos do cache Mongo `enso_alert_cache` via `ElNinoService.getAlertGeometry`. O PDF desenha os polígonos com a cor oficial de cada aviso, no mesmo visual da camada no globo, e o recorte acompanha a área dos avisos. A tabela de registros continua a usar o centroide aproximado do anel externo, no contrato `PontoGloboV1`. A anomalia da temperatura do mar (`anomalia_sst`) é uma camada de imagem da NASA GIBS, sem registros pontuais. O PDF embute o mapa WMS da mesma camada e da data selecionada, sobre os continentes, no visual da anomalia mostrado no globo. O snapshot fica em `proxy_cache_entries` com TTL de 12 h, de modo que novos downloads da mesma data reutilizam o cache. Se o GIBS falhar e existir cache, o PDF usa o último mapa válido; sem cache, o relatório segue com o mapa-múndi sem a imagem da anomalia. Os tiles do globo continuam a ser carregados pelo navegador.

## Rotas (`/api/reports`)

| Método | Caminho | Descrição |
|--------|---------|-----------|
| `GET` | `/` | Descoberta: camadas, idiomas e limites. |
| `GET` | `/:layerId/pdf` | Download do PDF. `layerId`: `incendio`, `ameacada_gbif`, `sismo`, `lixo_marinho`, `geleira`, `aviso_inmet`, `anomalia_sst`. `lang` (padrão `pt`): `en`, `zh`, `hi`, `es`, `fr`, `ar`, `bn`, `pt`, `ru`, `ur`, `id`, `de`, `ja`. O arquivo é salvo com o título da camada no idioma escolhido. Aceita os mesmos filtros da camada (bbox, datas, `category`, `kingdom`, `startDate`/`endDate`, `region`, `uf`, `severity`, `group`, `date`, etc.). `limit` padrão **2000**, máximo **5000**. |

Respostas de erro: **400** (camada, idioma ou parâmetros inválidos), **503** (serviço da camada indisponível, ex. MongoDB não ligado), **502** (fonte externa falhou), **500** (falha na geração).

## Idiomas

- Textos em `locales/<idioma>.json`, carregados pelo **i18next** (`ReportLocale.ts`) com fallback para `pt`. Todas as traduções têm as mesmas chaves e placeholders (`{{title}}`, `{{count}}`...) de `pt.json`.
- Nomes oficiais, siglas, referências bibliográficas e URLs ficam em `ReportCatalog.ts` e não são traduzidos.
- Números formatados com `Intl` no idioma do relatório (sempre com algarismos ocidentais); datas dos registros em ISO (UTC).
- Fontes por idioma (`REPORT_LANGUAGE_CONFIG`): Times (en, es, fr, pt, de, id), Noto Serif (ru), Noto Serif SC (zh), Noto Serif JP (ja), Noto Serif Devanagari (hi), Noto Serif Bengali (bn), Noto Naskh Arabic (ar, ur).
- Árabe e urdu são escritos da direita para a esquerda: o layout quebra as linhas e reordena as palavras (`toVisualOrder`), espelha tabelas, títulos e sumário.

### Fontes CJK

`NotoSerifSC` e `NotoSerifJP` são subconjuntos (GB2312 nível 1 / JIS X 0208 nível 1, kana, latim e todos os caracteres de `zh.json` / `ja.json`) para manter o repositório leve. Ao alterar esses dois arquivos de tradução, regenere os subconjuntos com `pyftsubset` (fonttools) a partir das fontes completas do Google Fonts, incluindo os caracteres novos (`--text-file`, `--layout-features='*'`, `--no-hinting`).

## Conteúdo do PDF

1. Capa com mapa dos registos ou com o mapa da anomalia SST, fonte, data e logo
2. Fonte dos dados, siglas e histórico do documento
3. Sumário, lista de tabelas e lista de figuras
4. Introdução, filtros dos dados escolhidos e resumo estatístico (severidade, faixas de latitude, distribuição temporal)
5. Tabela com todos os registos incluídos
6. Limitações, perguntas frequentes, referências, sites relevantes e apêndice com o significado de cada informação mostrada

## Integração no servidor

- Registo em `src/index.js` **antes** da ligação ao MongoDB, com as mesmas dependências do globo (`depsGlobe`).
- `nasaFireService`, `extinctionService` e `elNinoService` são lidos de `app.locals` em cada pedido; sem eles, `incendio`, `ameacada_gbif` e `aviso_inmet` respondem **503**.

## Camadas não suportadas

`eventos-naturais` (NASA EONET) e `estacoes-openaq` não possuem normalização `PontoGloboV1` no backend e por isso não geram relatório.
