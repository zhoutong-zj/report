'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const db = require('./db');
const { SimpleOssClient, parseUserActivityRecord } = require('./ossClient');

const ROOT_DIR = path.resolve(__dirname, '..');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);
const DEFAULT_BACKUP_KEY = 'usertemp/xuelianxitong/_local_cache/dau.db';
const OSS_CONFIG_PATH = path.join(db.DATA_DIR, 'oss-config.json');
const AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_SYNC_DAYS = 100;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.map': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8'
};

// In-memory sync job status (single-user local server)
const syncJob = {
    running: false,
    source: 'manual',
    startedAt: null,
    finishedAt: null,
    lastAutoSyncAt: null,
    autoSyncIntervalMinutes: 10,
    startDate: null,
    endDate: null,
    totalDays: 0,
    completedDays: 0,
    skippedDays: 0,
    currentDate: null,
    currentDayTotal: 0,
    currentDayDone: 0,
    downloadedFiles: 0,
    skippedFiles: 0,
    upsertedRecords: 0,
    error: null
};

let autoSyncIntervalHandle = null;

function saveOssConfig(cfg) {
    if (!cfg || !cfg.accessKeyId || !cfg.accessKeySecret || !cfg.endpoint || !cfg.bucket) return;
    try {
        if (!fs.existsSync(db.DATA_DIR)) {
            fs.mkdirSync(db.DATA_DIR, { recursive: true });
        }
        const payload = {
            accessKeyId: String(cfg.accessKeyId).trim(),
            accessKeySecret: String(cfg.accessKeySecret).trim(),
            endpoint: String(cfg.endpoint).trim(),
            bucket: String(cfg.bucket).trim()
        };
        fs.writeFileSync(OSS_CONFIG_PATH, JSON.stringify(payload, null, 2), { mode: 0o600 });
    } catch (err) {
        console.warn('[auto-sync] Failed to persist OSS config:', err.message);
    }
}

function loadSavedOssConfig() {
    try {
        if (!fs.existsSync(OSS_CONFIG_PATH)) return null;
        const cfg = JSON.parse(fs.readFileSync(OSS_CONFIG_PATH, 'utf8'));
        if (cfg && cfg.accessKeyId && cfg.accessKeySecret && cfg.endpoint && cfg.bucket) {
            return cfg;
        }
    } catch (_) { }
    return null;
}

function startAutoSyncTimer() {
    if (autoSyncIntervalHandle) clearInterval(autoSyncIntervalHandle);
    autoSyncIntervalHandle = setInterval(() => {
        if (syncJob.running) return;
        const ossConfig = loadSavedOssConfig();
        if (!ossConfig) return;
        const today = getTodayStr();
        console.log(`[auto-sync] 每10分钟定时触发当天增量同步 (${today})`);
        runSyncJob({ ossConfig, startDate: today, endDate: today, force: false, source: 'auto-10m' });
    }, AUTO_SYNC_INTERVAL_MS);
    if (typeof autoSyncIntervalHandle.unref === 'function') {
        autoSyncIntervalHandle.unref();
    }
}

function getTodayStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function enumerateDates(startDate, endDate) {
    const result = [];
    const s = new Date(`${startDate}T00:00:00Z`);
    const e = new Date(`${endDate}T00:00:00Z`);
    if (isNaN(s.getTime()) || isNaN(e.getTime()) || s > e) return result;
    const cur = new Date(s);
    let guard = 0;
    while (cur <= e && guard < MAX_SYNC_DAYS) {
        result.push(cur.toISOString().slice(0, 10));
        cur.setUTCDate(cur.getUTCDate() + 1);
        guard++;
    }
    return result;
}

async function runWithConcurrency(items, concurrency, worker) {
    const results = new Array(items.length);
    let nextIdx = 0;

    async function runner() {
        while (true) {
            const idx = nextIdx++;
            if (idx >= items.length) break;
            results[idx] = await worker(items[idx], idx);
        }
    }

    const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runner());
    await Promise.all(workers);
    return results;
}

async function syncSingleDate(ossClient, statDate, force = false) {
    const today = getTodayStr();
    const isHistory = statDate < today;

    if (isHistory && !force) {
        const state = db.getSyncState(statDate);
        if (state && state.status === 'done') {
            syncJob.skippedDays++;
            return { skippedDay: true, downloaded: 0, skippedFiles: 0, upserted: 0 };
        }
    }

    const formattedDate = statDate.replace(/-/g, '_');
    const dauPrefix = `usertemp/xuelianxitong/${formattedDate}/user_activity/`;

    let objs = await ossClient.listAllObjects(dauPrefix);
    objs = objs.filter(obj => {
        if (!obj.name || obj.name.endsWith('/')) return false;
        const lower = obj.name.toLowerCase();
        return !lower.includes('/anonymous/') && !lower.endsWith('/anonymous.json');
    });

    // Fallback scan if subfolder layout is used
    if (objs.length === 0) {
        const fullObjs = await ossClient.listAllObjects(`usertemp/xuelianxitong/${formattedDate}/`);
        objs = fullObjs.filter(obj => {
            if (!obj.name || !obj.name.includes('/user_activity/') || obj.name.endsWith('/')) return false;
            const lower = obj.name.toLowerCase();
            return !lower.includes('/anonymous/') && !lower.endsWith('/anonymous.json');
        });
    }

    // ETag diffing: skip files already synced with identical ETag (unless force=true)
    const existingEtags = force ? new Map() : db.getExistingEtagsForDate(statDate);
    const toDownload = [];
    let skippedFiles = 0;

    for (const obj of objs) {
        const prevEtag = existingEtags.get(obj.name);
        if (prevEtag && obj.etag && prevEtag === obj.etag) {
            skippedFiles++;
        } else {
            toDownload.push(obj);
        }
    }

    syncJob.skippedFiles += skippedFiles;
    syncJob.currentDayTotal = toDownload.length;
    syncJob.currentDayDone = 0;

    const records = [];
    if (toDownload.length > 0) {
        await runWithConcurrency(toDownload, 20, async (obj) => {
            let content = '';
            try {
                content = await ossClient.getObjectText(obj.name);
            } catch (err) {
                console.warn(`[sync] Failed to fetch ${obj.name}:`, err.message);
            }
            const rec = parseUserActivityRecord(statDate, obj, content);
            if (rec) {
                records.push(rec);
            }
            syncJob.currentDayDone++;
            syncJob.downloadedFiles++;
        });
    }

    if (records.length > 0) {
        db.upsertDailyRecords(records);
        syncJob.upsertedRecords += records.length;
    }

    db.setSyncState(statDate, isHistory ? 'done' : 'today', objs.length);

    return {
        skippedDay: false,
        downloaded: toDownload.length,
        skippedFiles,
        upserted: records.length
    };
}

async function runSyncJob({ ossConfig, startDate, endDate, force = false, source = 'manual' }) {
    const ossClient = new SimpleOssClient(ossConfig);
    const dates = enumerateDates(startDate, endDate);

    syncJob.running = true;
    syncJob.source = source;
    syncJob.startedAt = new Date().toISOString();
    syncJob.finishedAt = null;
    syncJob.startDate = startDate;
    syncJob.endDate = endDate;
    syncJob.totalDays = dates.length;
    syncJob.completedDays = 0;
    syncJob.skippedDays = 0;
    syncJob.currentDate = null;
    syncJob.currentDayTotal = 0;
    syncJob.currentDayDone = 0;
    syncJob.downloadedFiles = 0;
    syncJob.skippedFiles = 0;
    syncJob.upsertedRecords = 0;
    syncJob.error = null;

    try {
        // Sync newest dates first so today/recent data appears right away
        const ordered = [...dates].reverse();
        for (const statDate of ordered) {
            syncJob.currentDate = statDate;
            await syncSingleDate(ossClient, statDate, force);
            syncJob.completedDays++;
        }
    } catch (err) {
        console.error('[sync] Error during sync job:', err);
        syncJob.error = err.message || String(err);
    } finally {
        syncJob.running = false;
        syncJob.currentDate = null;
        syncJob.finishedAt = new Date().toISOString();
        if (source !== 'manual') {
            syncJob.lastAutoSyncAt = syncJob.finishedAt;
        }
    }
}

function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
    });
    res.end(body);
}

function readJsonBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        req.on('data', chunk => {
            total += chunk.length;
            if (total > 10 * 1024 * 1024) {
                reject(new Error('请求体过大'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8').trim();
            if (!text) return resolve({});
            try {
                resolve(JSON.parse(text));
            } catch (err) {
                reject(new Error('无效的 JSON 请求体'));
            }
        });
        req.on('error', reject);
    });
}

async function handleApi(req, res, parsedUrl) {
    const pathname = parsedUrl.pathname;

    if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
            ok: true,
            mode: 'local-sqlite',
            nodeVersion: process.version,
            dbSummary: db.getDbSummary()
        });
    }

    if (req.method === 'GET' && pathname === '/api/sync/status') {
        return sendJson(res, 200, {
            ok: true,
            job: syncJob,
            dbSummary: db.getDbSummary()
        });
    }

    if (req.method === 'POST' && pathname === '/api/sync') {
        if (syncJob.running) {
            return sendJson(res, 200, {
                ok: true,
                alreadyRunning: true,
                job: syncJob
            });
        }
        const body = await readJsonBody(req);
        const today = getTodayStr();
        const startDate = body.startDate || today;
        const endDate = body.endDate || today;
        const force = Boolean(body.force);
        const source = body.source || 'manual';
        const ossConfig = (body.ossConfig && body.ossConfig.accessKeyId) ? body.ossConfig : loadSavedOssConfig();

        if (!ossConfig || !ossConfig.accessKeyId) {
            return sendJson(res, 400, { ok: false, error: '请先在「OSS 工具」页面配置 OSS 凭证' });
        }

        const sTime = Date.parse(`${startDate}T00:00:00Z`);
        const eTime = Date.parse(`${endDate}T00:00:00Z`);
        if (isNaN(sTime) || isNaN(eTime) || sTime > eTime) {
            return sendJson(res, 400, { ok: false, error: '无效的同步日期范围' });
        }
        const spanDays = Math.floor((eTime - sTime) / 86400000) + 1;
        if (spanDays > MAX_SYNC_DAYS) {
            return sendJson(res, 400, { ok: false, error: `单次同步最多支持 ${MAX_SYNC_DAYS} 天（当前选择了 ${spanDays} 天），请缩小日期范围` });
        }

        // Validate credentials shape synchronously before kicking off background task
        new SimpleOssClient(ossConfig);
        saveOssConfig(ossConfig);

        // Kick off sync asynchronously so browser gets immediate response & polls progress
        runSyncJob({ ossConfig, startDate, endDate, force, source });

        return sendJson(res, 200, {
            ok: true,
            started: true,
            job: syncJob
        });
    }

    if (req.method === 'GET' && pathname === '/api/metrics/overview') {
        const sp = parsedUrl.searchParams;
        const today = getTodayStr();
        const mode = sp.get('mode') || 'dau';
        const endDate = sp.get('endDate') || today;
        const startDate = sp.get('startDate') || endDate;
        const trendStartDate = sp.get('trendStartDate') || '';
        const trendEndDate = sp.get('trendEndDate') || '';
        const prevStartDate = sp.get('prevStartDate') || '';
        const prevEndDate = sp.get('prevEndDate') || '';
        const schoolId = sp.get('schoolId') || 'all';
        const version = sp.get('version') || 'all';
        const serviceName = sp.get('serviceName') || 'all';

        const data = db.queryOverview({
            mode,
            startDate,
            endDate,
            trendStartDate,
            trendEndDate,
            prevStartDate,
            prevEndDate,
            schoolId,
            version,
            serviceName
        });
        return sendJson(res, 200, {
            ok: true,
            data,
            dbSummary: db.getDbSummary()
        });
    }

    if (req.method === 'GET' && pathname === '/api/metrics/users') {
        const sp = parsedUrl.searchParams;
        const today = getTodayStr();
        const endDate = sp.get('endDate') || today;
        const startDate = sp.get('startDate') || endDate;
        const schoolId = sp.get('schoolId') || 'all';
        const version = sp.get('version') || 'all';
        const serviceName = sp.get('serviceName') || 'all';
        const timeSlot = sp.has('timeSlot') ? sp.get('timeSlot') : null;
        const search = sp.get('search') || '';
        const sortBy = sp.get('sortBy') || 'lastActive';
        const sortDir = sp.get('sortDir') || 'desc';
        const limit = Number(sp.get('limit') || 500);
        const offset = Number(sp.get('offset') || 0);

        const data = db.queryUsers({
            startDate, endDate, schoolId, version, serviceName, timeSlot,
            search, sortBy, sortDir, limit, offset
        });
        return sendJson(res, 200, { ok: true, data });
    }

    if (req.method === 'POST' && pathname === '/api/db/backup') {
        if (syncJob.running) {
            return sendJson(res, 409, { ok: false, error: '当前正在同步数据，请等待同步完成后再备份' });
        }
        const body = await readJsonBody(req);
        if (!body.ossConfig || !body.ossConfig.accessKeyId) {
            return sendJson(res, 400, { ok: false, error: '缺少 OSS 凭证配置' });
        }
        const backupKey = body.backupKey || DEFAULT_BACKUP_KEY;
        const ossClient = new SimpleOssClient(body.ossConfig);

        db.checkpointDb();
        if (!fs.existsSync(db.DB_PATH)) {
            return sendJson(res, 400, { ok: false, error: '本地数据库文件尚不存在，请先同步数据' });
        }
        const buffer = fs.readFileSync(db.DB_PATH);
        await ossClient.putObjectBuffer(backupKey, buffer, 'application/x-sqlite3');
        return sendJson(res, 200, {
            ok: true,
            backupKey,
            sizeBytes: buffer.length,
            backedUpAt: new Date().toISOString()
        });
    }

    if (req.method === 'POST' && pathname === '/api/db/restore') {
        if (syncJob.running) {
            return sendJson(res, 409, { ok: false, error: '当前正在同步数据，请等待同步完成后再恢复' });
        }
        const body = await readJsonBody(req);
        if (!body.ossConfig || !body.ossConfig.accessKeyId) {
            return sendJson(res, 400, { ok: false, error: '缺少 OSS 凭证配置' });
        }
        const backupKey = body.backupKey || DEFAULT_BACKUP_KEY;
        const ossClient = new SimpleOssClient(body.ossConfig);

        const buffer = await ossClient.getObjectBuffer(backupKey);
        const header = buffer.subarray(0, 16).toString('utf8');
        if (!header.startsWith('SQLite format 3')) {
            return sendJson(res, 400, { ok: false, error: '云端文件不是有效的 SQLite 数据库文件' });
        }

        db.closeDb();
        if (!fs.existsSync(db.DATA_DIR)) {
            fs.mkdirSync(db.DATA_DIR, { recursive: true });
        }
        // Remove stale WAL/SHM files before replacing main DB file
        for (const suffix of ['-wal', '-shm']) {
            const p = db.DB_PATH + suffix;
            if (fs.existsSync(p)) {
                try { fs.unlinkSync(p); } catch (_) { }
            }
        }
        fs.writeFileSync(db.DB_PATH, buffer);
        // Re-open & ensure schema/indexes exist
        const summary = db.getDbSummary();

        return sendJson(res, 200, {
            ok: true,
            backupKey,
            sizeBytes: buffer.length,
            dbSummary: summary
        });
    }

    return sendJson(res, 404, { ok: false, error: `未知接口: ${pathname}` });
}

function serveStatic(req, res, parsedUrl) {
    let reqPath = decodeURIComponent(parsedUrl.pathname || '/');
    if (reqPath === '/') {
        reqPath = '/index.html';
    }

    // Prevent directory traversal & block access to server/ and data/ folders
    const resolved = path.resolve(ROOT_DIR, '.' + reqPath);
    if (!resolved.startsWith(ROOT_DIR)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
    }
    const rel = path.relative(ROOT_DIR, resolved);
    if (rel.startsWith('data' + path.sep) || rel === 'data' || rel.startsWith('server' + path.sep) || rel === 'server') {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
    }

    let targetFile = resolved;
    if (fs.existsSync(targetFile) && fs.statSync(targetFile).isDirectory()) {
        targetFile = path.join(targetFile, 'index.html');
    }

    if (!fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store, no-cache, must-revalidate'
    });
    fs.createReadStream(targetFile).pipe(res);
}

const server = http.createServer(async (req, res) => {
    try {
        const parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
        if (parsedUrl.pathname.startsWith('/api/')) {
            await handleApi(req, res, parsedUrl);
            return;
        }
        serveStatic(req, res, parsedUrl);
    } catch (err) {
        console.error('[server] Unhandled error:', err);
        if (!res.headersSent) {
            sendJson(res, 500, { ok: false, error: err.message || '服务器内部错误' });
        }
    }
});

// Initialize DB on startup & enable 10-minute background incremental sync
db.getDb();
startAutoSyncTimer();

server.listen(PORT, HOST, () => {
    console.log(`\n🚀 Train Report 本地服务已启动: http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}`);
    console.log(`🗄️  本地 SQLite 数据库: ${db.DB_PATH}`);
    console.log(`⏱️  自动增量同步: 每 10 分钟自动同步当天增量数据\n`);
});

process.on('SIGINT', () => {
    if (autoSyncIntervalHandle) clearInterval(autoSyncIntervalHandle);
    db.closeDb();
    process.exit(0);
});
process.on('SIGTERM', () => {
    if (autoSyncIntervalHandle) clearInterval(autoSyncIntervalHandle);
    db.closeDb();
    process.exit(0);
});
