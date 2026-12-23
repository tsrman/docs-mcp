# docs-mcp — MCP «Офлайн-документация»

Поиск и чтение справочников без интернета. Каталог автономный: нужен только Node (≥ 18). В сеть сервер не обращается.

## Подключение (stdio, по умолчанию)
hermes-rs, `config.yaml` профиля:
```yaml
mcp_servers:
  docs:
    command: node            # или полный путь к node
    args: ["/путь/docs-mcp/server.mjs"]
    env:
      DOCS_DIRS: "панель=/путь/a3/dashboard;ds=/путь/a3/ds"   # необязательно
```
Claude Code: `claude mcp add --scope user docs -- node /путь/docs-mcp/server.mjs`

## Общий HTTP-сервер (для нескольких клиентов)
Один процесс держит наборы в памяти и обслуживает сразу несколько MCP-клиентов (Streamable HTTP на `/mcp`, устаревший HTTP+SSE на `/sse` + `/messages`, проверка состояния на `/health`).

Запуск:
```bash
node /путь/docs-mcp/server.mjs --http                     # 127.0.0.1:8765
node /путь/docs-mcp/server.mjs --port 9000 --host 0.0.0.0 --preload
```
Параметры:
- `--http` — включить режим HTTP (или `DOCS_HTTP=1`)
- `-p, --port <N>` — порт, включает `--http` (по умолчанию `8765`, или `DOCS_PORT`)
- `-H, --host <addr>` — адрес прослушивания (по умолчанию `127.0.0.1`, или `DOCS_HOST`)
- `--preload` — загрузить все наборы сразу при старте (или `DOCS_PRELOAD=1`)
- `-h, --help` — справка

Подключение клиентов к запущенному серверу:
- Claude Code: `claude mcp add --transport http --scope user docs http://127.0.0.1:8765/mcp`
- hermes-rs (`config.yaml` профиля):
  ```yaml
  mcp_servers:
    docs:
      url: "http://127.0.0.1:8765/mcp"   # Streamable HTTP (или /sse для legacy SSE)
  ```

### Запуск через systemd
Готовый unit-файл — [docs-mcp.service](docs-mcp.service) (при необходимости поправьте пути, `User`/`Group`, `DOCS_HOST` и `DOCS_DIRS`).

Системный сервис:
```bash
sudo cp /home/tsr/a3/docs-mcp/docs-mcp.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now docs-mcp
journalctl -u docs-mcp -f
```

Пользовательский сервис (`systemd --user`, предварительно замените `WantedBy=multi-user.target` на `WantedBy=default.target`):
```bash
mkdir -p ~/.config/systemd/user
cp /home/tsr/a3/docs-mcp/docs-mcp.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now docs-mcp
```

`DOCS_DIRS` — свои каталоги с `.md`, `.rst`, `.txt`: «имя=путь» через точку с запятой. Изменения файлов видны сразу.
`DOCS_DATA` — другой каталог с готовыми наборами, по умолчанию `data/`.

## Инструменты
- `docs_sets` — какие справочники есть и каких версий
- `docs_search` — поиск по точному имени или по английским словам
- `docs_get` — чтение страницы или раздела по адресу из поиска

## Наборы
MDN (HTML, CSS, JavaScript, Web API, HTTP, SVG), Node.js 22, Python 3.11, FastAPI, PostgreSQL 17, ClickHouse 26.8 LTS, Rust 1.100.1 (std, книга, справочник, коды ошибок), nginx, Playwright, Leaflet 1.9,
MapLibre GL JS 6.22 (API) и спецификация стиля MapLibre 27.6 (`style.json`: слои, свойства, выражения, источники), Next.js 16.5, React 19.3, Git, Bash.

Популярные библиотеки Python из DevDocs: Requests 2.34, pytest 9.2, Django 6.1, Django REST Framework 3.18, Flask 3.1, Jinja 3.1, Celery 5.7, Click 8.5, NumPy 2.5, pandas 3.1, Polars 2.2, Matplotlib 3.11, scikit-learn 1.10, PyTorch 2.15.

Пакеты Python из PyPI (сигнатуры и описания из исходников): openpyxl, SQLAlchemy, Pydantic, HTTPX, Starlette, Uvicorn, asyncpg, PyJWT, PyYAML, python-multipart (из `converter/uv.lock`), а также aiohttp, beautifulsoup4, Pillow, redis, Alembic, psycopg, Typer, Rich, Loguru, pydantic-settings, tenacity, clickhouse-connect.

- MapLibre в DevDocs — 6.22.0, на сервере VersaTiles — 6.21.0: метод из 6.22 там может отсутствовать.
- Next.js — 16.5.1; в проектах a3 его нет, под свой проект версия меняется в `sets.json`.
- FastAPI в DevDocs — 0.168.0, а в `uv.lock` — 0.141.1: новое в справочнике может отсутствовать в проекте.
- nginx — 1.31.10, в проекте 1.30.4; PostgreSQL 17 выбран без сверки с вашим сервером: версия меняется в `sets.json`.
- Справочники пакетов Python собраны из сигнатур и описаний в их исходниках. У openpyxl, PyYAML и других, где описаний мало, будут в основном сигнатуры.

## Обновление (на машине с интернетом, python3 и git)
Поправьте версии в `sets.json`, затем `node build.mjs` или `node build.mjs python openpyxl rust clickhouse`. После этого перенесите каталог.
Источники: documents.devdocs.io, pypi.org, registry.npmjs.org (контрольные суммы файлов сверяются) и github.com/ClickHouse/ClickHouse (shallow sparse checkout). Код пакетов не выполняется, только разбирается.

## Проверка
`node test.mjs` (проверяет stdio, поиск и чтение, а также общий HTTP-сервер с несколькими клиентами Streamable HTTP и SSE). Когда загружены все 57 наборов, сервер занимает около 0,7 ГБ памяти; при работе нескольких клиентов через `--http` память общая. Лишние наборы можно удалить из `data/`.

## Лицензии
Тексты принадлежат авторам, лицензия каждого набора показана в `docs_sets`. MDN — CC BY-SA 2.5 или новее: при перепечатке нужна ссылка на источник.
