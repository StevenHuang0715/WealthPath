import fs from 'fs';
import path from 'path';
import https from 'https';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PORTFOLIO_FILE = path.join(DATA_DIR, 'portfolio.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function fetchHttpsJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          Accept: 'application/json',
        },
        timeout: 10000,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`HTTP ${res.statusCode}`));
          }
          try {
            resolve(JSON.parse(raw));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
    });
    req.on('error', reject);
  });
}

function formatUtcDate(tsSeconds, gmtoffsetSeconds = 0) {
  const d = new Date((tsSeconds + gmtoffsetSeconds) * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function fetchYahooDailyHistory(symbol, market, period1Sec, period2Sec) {
  const candidates =
    market === 'TW'
      ? symbol.includes('.')
        ? [symbol]
        : [`${symbol}.TW`, `${symbol}.TWO`]
      : [symbol];

  let lastError = null;
  for (const ticker of candidates) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      ticker
    )}?period1=${period1Sec}&period2=${period2Sec}&interval=1d&includePrePost=false`;

    try {
      const json = await fetchHttpsJson(url);
      const result = json?.chart?.result?.[0];
      if (!result || !Array.isArray(result.timestamp)) {
        continue;
      }

      const offset = result.meta?.gmtoffset || 0;
      const closes = result.indicators?.quote?.[0]?.close || [];
      const adjCloses = result.indicators?.adjclose?.[0]?.adjclose || [];
      const pricesByDate = {};

      result.timestamp.forEach((ts, idx) => {
        const rawClose = closes[idx];
        const fallbackAdj = adjCloses[idx];
        const price =
          typeof rawClose === 'number' && !Number.isNaN(rawClose)
            ? rawClose
            : typeof fallbackAdj === 'number' && !Number.isNaN(fallbackAdj)
            ? fallbackAdj
            : null;
        if (price !== null) {
          const dateStr = formatUtcDate(ts, offset);
          pricesByDate[dateStr] = Number(price.toFixed(4));
        }
      });

      if (Object.keys(pricesByDate).length > 0) {
        return {
          resolvedTicker: ticker,
          currency: result.meta?.currency || (market === 'TW' ? 'TWD' : 'USD'),
          pricesByDate,
        };
      }
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error(`無法取得 ${symbol} 歷史收盤價`);
}

function parseTwseRocDate(dateText) {
  const parts = String(dateText).split('/');
  if (parts.length !== 3) return null;
  const year = Number(parts[0]) + 1911;
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!year || !month || !day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

async function fetchTwseClosingPrice(symbol, targetDate) {
  const dateObj = new Date(`${targetDate}T12:00:00Z`);
  if (Number.isNaN(dateObj.getTime())) throw new Error('交易日期格式錯誤');
  const y = dateObj.getUTCFullYear();
  const m = dateObj.getUTCMonth() + 1;
  const twseDate = `${y}${String(m).padStart(2, '0')}01`;
  const url = `https://www.twse.com.tw/exchangeReport/STOCK_DAY?response=json&date=${twseDate}&stockNo=${encodeURIComponent(symbol)}`;
  const json = await fetchHttpsJson(url);
  if (!Array.isArray(json?.data)) throw new Error('證交所查無此標的');

  const rows = json.data
    .map((row) => {
      const date = parseTwseRocDate(row[0]);
      const closeText = String(row[6] || '').replace(/,/g, '');
      const price = Number(closeText);
      return date && Number.isFinite(price) ? { date, price } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (rows.length === 0) throw new Error('證交所查無該月收盤價');
  const exact = rows.find((row) => row.date === targetDate);
  if (exact) return exact;
  const previous = [...rows].reverse().find((row) => row.date <= targetDate);
  if (previous) return previous;
  return rows[0];
}

export function wealthPathApiPlugin() {
  return {
    name: 'wealthpath-local-api',
    configureServer(server) {
      server.middlewares.use('/api/portfolio', async (req, res, next) => {
        try {
          if (req.method === 'GET') {
            ensureDataDir();
            if (!fs.existsSync(PORTFOLIO_FILE)) {
              return sendJson(res, 200, { exists: false, data: null });
            }
            const raw = fs.readFileSync(PORTFOLIO_FILE, 'utf-8');
            return sendJson(res, 200, { exists: true, data: JSON.parse(raw) });
          }

          if (req.method === 'POST') {
            ensureDataDir();
            const body = await readJsonBody(req);
            const payload = {
              ...body,
              updatedAt: new Date().toISOString(),
            };
            fs.writeFileSync(
              PORTFOLIO_FILE,
              JSON.stringify(payload, null, 2),
              'utf-8'
            );
            return sendJson(res, 200, {
              ok: true,
              file: PORTFOLIO_FILE,
              updatedAt: payload.updatedAt,
            });
          }

          return next();
        } catch (err) {
          return sendJson(res, 500, { error: err.message });
        }
      });

      server.middlewares.use('/api/market-price', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const body = await readJsonBody(req);
          const market = body?.market === 'US' ? 'US' : 'TW';
          const symbol = String(body?.symbol || '').trim().toUpperCase();
          const date = String(body?.date || '').trim();
          if (!symbol || !date) {
            return sendJson(res, 400, { error: '請提供股票代號與交易日期' });
          }

          if (market === 'TW') {
            try {
              const result = await fetchTwseClosingPrice(symbol, date);
              return sendJson(res, 200, {
                market,
                symbol,
                source: 'TWSE',
                date: result.date,
                price: result.price,
              });
            } catch (twseError) {
              const startMs = Date.parse(`${date}T00:00:00Z`);
              const endMs = startMs + 15 * 86400000;
              const yahoo = await fetchYahooDailyHistory(
                symbol,
                market,
                Math.floor(startMs / 1000) - 86400,
                Math.floor(endMs / 1000)
              );
              const prices = yahoo.pricesByDate;
              const availableDates = Object.keys(prices).sort();
              const exact = prices[date] ? date : availableDates.find((d) => d >= date);
              const resolvedDate =
                exact ||
                [...availableDates].reverse().find((d) => d <= date);
              if (!resolvedDate) throw twseError;
              return sendJson(res, 200, {
                market,
                symbol,
                source: yahoo.resolvedTicker,
                date: resolvedDate,
                price: prices[resolvedDate],
              });
            }
          }

          const startMs = Date.parse(`${date}T00:00:00Z`);
          const yahoo = await fetchYahooDailyHistory(
            symbol,
            market,
            Math.floor(startMs / 1000) - 86400,
            Math.floor((startMs + 15 * 86400000) / 1000)
          );
          const prices = yahoo.pricesByDate;
          const availableDates = Object.keys(prices).sort();
          const exact = prices[date] ? date : availableDates.find((d) => d >= date);
          const resolvedDate =
            exact ||
            [...availableDates].reverse().find((d) => d <= date);
          if (!resolvedDate) {
            return sendJson(res, 404, { error: '公開資料查無該日市價' });
          }
          return sendJson(res, 200, {
            market,
            symbol,
            source: yahoo.resolvedTicker,
            date: resolvedDate,
            price: prices[resolvedDate],
          });
        } catch (err) {
          return sendJson(res, 500, { error: err.message });
        }
      });

      server.middlewares.use('/api/prices', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        try {
          const body = await readJsonBody(req);
          const items = Array.isArray(body?.items) ? body.items : [];
          const startDate = body?.startDate;

          const nowSec = Math.floor(Date.now() / 1000) + 86400;
          const startMs = startDate
            ? Date.parse(`${startDate}T00:00:00Z`)
            : Date.now() - 45 * 86400 * 1000;
          const period1Sec = Math.floor(
            (Number.isNaN(startMs) ? Date.now() - 45 * 86400 * 1000 : startMs) /
              1000
          ) - 7 * 86400;

          const results = {};
          const errors = {};

          await Promise.all(
            items.map(async (item) => {
              const key = `${item.market}:${item.symbol}`;
              if (results[key] || errors[key]) return;
              try {
                results[key] = await fetchYahooDailyHistory(
                  item.symbol,
                  item.market,
                  period1Sec,
                  nowSec
                );
              } catch (err) {
                errors[key] = err.message;
              }
            })
          );

          return sendJson(res, 200, { results, errors });
        } catch (err) {
          return sendJson(res, 500, { error: err.message });
        }
      });
    },
  };
}
