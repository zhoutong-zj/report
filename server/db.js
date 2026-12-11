'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'dau.db');

let db = null;
let dataVersion = 0;
let summaryCache = null;
const OVERVIEW_CACHE_MAX = 64;
const overviewCache = new Map();

function invalidateCaches() {
    dataVersion++;
    summaryCache = null;
    overviewCache.clear();
}

function getOverviewCache(key) {
    if (!overviewCache.has(key)) return null;
    const val = overviewCache.get(key);
    // Refresh LRU order
    overviewCache.delete(key);
    overviewCache.set(key, val);
    return val;
}

function setOverviewCache(key, val) {
    if (overviewCache.has(key)) {
        overviewCache.delete(key);
    } else if (overviewCache.size >= OVERVIEW_CACHE_MAX) {
        const oldestKey = overviewCache.keys().next().value;
        if (oldestKey !== undefined) overviewCache.delete(oldestKey);
    }
    overviewCache.set(key, val);
}

function ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }
}

/**
 * Compute ISO 8601 week key, e.g. "2026-W49"
 */
function getIsoWeekKey(dateStr) {
    const parts = String(dateStr || '').split('-');
    if (parts.length !== 3) return '';
    const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    if (isNaN(d.getTime())) return '';
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getMonthKey(dateStr) {
    return String(dateStr || '').slice(0, 7);
}

function initSchema(database) {
    database.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA cache_size = -64000;
        PRAGMA temp_store = MEMORY;
        PRAGMA mmap_size = 268435456;
        PRAGMA busy_timeout = 5000;

        CREATE TABLE IF NOT EXISTS user_daily_activity (
            stat_date TEXT NOT NULL,
            login_name TEXT NOT NULL,
            week_key TEXT NOT NULL,
            month_key TEXT NOT NULL,
            time_slot INTEGER DEFAULT -1,
            user_id TEXT DEFAULT '-',
            nick_name TEXT DEFAULT '-',
            school_id TEXT DEFAULT '-',
            school_name TEXT DEFAULT '-',
            grade TEXT DEFAULT '-',
            teacher_name TEXT DEFAULT '-',
            service_name TEXT DEFAULT '-',
            identity TEXT DEFAULT '普通学员',
            app_version TEXT DEFAULT '-',
            device_name TEXT DEFAULT '-',
            device_id TEXT DEFAULT '-',
            phone_platform TEXT DEFAULT '-',
            latitude REAL,
            longitude REAL,
            last_active_at TEXT,
            oss_key TEXT,
            etag TEXT,
            PRIMARY KEY (stat_date, login_name)
        );

        CREATE INDEX IF NOT EXISTS idx_uda_week ON user_daily_activity (week_key, login_name);
        CREATE INDEX IF NOT EXISTS idx_uda_month ON user_daily_activity (month_key, login_name);
        CREATE INDEX IF NOT EXISTS idx_uda_school_date ON user_daily_activity (school_id, stat_date);
        CREATE INDEX IF NOT EXISTS idx_uda_version_date ON user_daily_activity (app_version, stat_date);
        CREATE INDEX IF NOT EXISTS idx_uda_service_date ON user_daily_activity (service_name, stat_date);
        CREATE INDEX IF NOT EXISTS idx_uda_date_school_login ON user_daily_activity (stat_date, school_id, login_name);
        CREATE INDEX IF NOT EXISTS idx_uda_date_version_login ON user_daily_activity (stat_date, app_version, login_name);
        CREATE INDEX IF NOT EXISTS idx_uda_date_service_login ON user_daily_activity (stat_date, service_name, login_name);
        CREATE INDEX IF NOT EXISTS idx_uda_school_date_login ON user_daily_activity (school_id, stat_date, login_name);
        CREATE INDEX IF NOT EXISTS idx_uda_date_last_active ON user_daily_activity (stat_date, last_active_at DESC);

        CREATE TABLE IF NOT EXISTS users (
            login_name TEXT PRIMARY KEY,
            user_id TEXT DEFAULT '-',
            nick_name TEXT DEFAULT '-',
            school_id TEXT DEFAULT '-',
            school_name TEXT DEFAULT '-',
            grade TEXT DEFAULT '-',
            teacher_name TEXT DEFAULT '-',
            service_name TEXT DEFAULT '-',
            identity TEXT DEFAULT '普通学员',
            app_version TEXT DEFAULT '-',
            device_name TEXT DEFAULT '-',
            device_id TEXT DEFAULT '-',
            phone_platform TEXT DEFAULT '-',
            latitude REAL,
            longitude REAL,
            first_active_date TEXT,
            last_active_date TEXT,
            last_active_at TEXT,
            last_oss_key TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_users_first_date ON users (first_active_date);

        CREATE TABLE IF NOT EXISTS sync_state (
            stat_date TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            file_count INTEGER DEFAULT 0,
            last_sync_at TEXT
        );
    `);
}

function getDb() {
    if (!db) {
        ensureDataDir();
        db = new DatabaseSync(DB_PATH);
        initSchema(db);
    }
    return db;
}

function closeDb() {
    invalidateCaches();
    if (db) {
        try {
            db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
        } catch (_) { }
        try {
            db.close();
        } catch (_) { }
        db = null;
    }
}

function checkpointDb() {
    const database = getDb();
    database.exec('PRAGMA wal_checkpoint(TRUNCATE);');
}

function getSyncState(statDate) {
    const database = getDb();
    return database.prepare('SELECT * FROM sync_state WHERE stat_date = ?').get(statDate) || null;
}

function setSyncState(statDate, status, fileCount) {
    const database = getDb();
    database.prepare(`
        INSERT INTO sync_state (stat_date, status, file_count, last_sync_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(stat_date) DO UPDATE SET
            status = excluded.status,
            file_count = excluded.file_count,
            last_sync_at = excluded.last_sync_at
    `).run(statDate, status, fileCount, new Date().toISOString());
    summaryCache = null;
}

/**
 * Returns Map<oss_key, etag> for a specific date so sync can skip unchanged files
 */
function getExistingEtagsForDate(statDate) {
    const database = getDb();
    const rows = database.prepare(
        'SELECT oss_key, etag FROM user_daily_activity WHERE stat_date = ? AND oss_key IS NOT NULL'
    ).all(statDate);
    const map = new Map();
    for (const row of rows) {
        map.set(row.oss_key, row.etag || '');
    }
    return map;
}

/**
 * Batch upsert daily activity records (strict deduplication by (stat_date, login_name))
 */
function upsertDailyRecords(records) {
    if (!Array.isArray(records) || records.length === 0) return;
    const database = getDb();

    const stmtDaily = database.prepare(`
        INSERT INTO user_daily_activity (
            stat_date, login_name, week_key, month_key, time_slot,
            user_id, nick_name, school_id, school_name, grade,
            teacher_name, service_name, identity, app_version,
            device_name, device_id, phone_platform, latitude, longitude,
            last_active_at, oss_key, etag
        ) VALUES (
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?
        )
        ON CONFLICT(stat_date, login_name) DO UPDATE SET
            week_key = excluded.week_key,
            month_key = excluded.month_key,
            time_slot = excluded.time_slot,
            user_id = excluded.user_id,
            nick_name = excluded.nick_name,
            school_id = excluded.school_id,
            school_name = excluded.school_name,
            grade = excluded.grade,
            teacher_name = excluded.teacher_name,
            service_name = excluded.service_name,
            identity = excluded.identity,
            app_version = excluded.app_version,
            device_name = excluded.device_name,
            device_id = excluded.device_id,
            phone_platform = excluded.phone_platform,
            latitude = COALESCE(excluded.latitude, user_daily_activity.latitude),
            longitude = COALESCE(excluded.longitude, user_daily_activity.longitude),
            last_active_at = excluded.last_active_at,
            oss_key = excluded.oss_key,
            etag = excluded.etag
    `);

    const stmtUser = database.prepare(`
        INSERT INTO users (
            login_name, user_id, nick_name, school_id, school_name,
            grade, teacher_name, service_name, identity, app_version,
            device_name, device_id, phone_platform, latitude, longitude,
            first_active_date, last_active_date, last_active_at, last_oss_key
        ) VALUES (
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, ?
        )
        ON CONFLICT(login_name) DO UPDATE SET
            first_active_date = CASE
                WHEN users.first_active_date IS NULL OR excluded.first_active_date < users.first_active_date
                THEN excluded.first_active_date
                ELSE users.first_active_date
            END,
            user_id = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.user_id ELSE users.user_id END,
            nick_name = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.nick_name ELSE users.nick_name END,
            school_id = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.school_id ELSE users.school_id END,
            school_name = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.school_name ELSE users.school_name END,
            grade = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.grade ELSE users.grade END,
            teacher_name = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.teacher_name ELSE users.teacher_name END,
            service_name = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.service_name ELSE users.service_name END,
            identity = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.identity ELSE users.identity END,
            app_version = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.app_version ELSE users.app_version END,
            device_name = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.device_name ELSE users.device_name END,
            device_id = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.device_id ELSE users.device_id END,
            phone_platform = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.phone_platform ELSE users.phone_platform END,
            latitude = CASE WHEN excluded.latitude IS NOT NULL AND excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.latitude ELSE users.latitude END,
            longitude = CASE WHEN excluded.longitude IS NOT NULL AND excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.longitude ELSE users.longitude END,
            last_active_at = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.last_active_at ELSE users.last_active_at END,
            last_oss_key = CASE WHEN excluded.last_active_date >= COALESCE(users.last_active_date, '') THEN excluded.last_oss_key ELSE users.last_oss_key END,
            last_active_date = CASE
                WHEN users.last_active_date IS NULL OR excluded.last_active_date > users.last_active_date
                THEN excluded.last_active_date
                ELSE users.last_active_date
            END
    `);

    database.exec('BEGIN IMMEDIATE');
    try {
        for (const r of records) {
            const weekKey = getIsoWeekKey(r.statDate);
            const monthKey = getMonthKey(r.statDate);
            stmtDaily.run(
                r.statDate, r.loginName, weekKey, monthKey, r.timeSlot,
                r.userId, r.nickName, r.schoolId, r.schoolName, r.grade,
                r.teacherName, r.serviceName, r.identity, r.appVersion,
                r.deviceName, r.deviceId, r.phonePlatform, r.latitude, r.longitude,
                r.lastActiveAt, r.ossKey, r.etag
            );
            stmtUser.run(
                r.loginName, r.userId, r.nickName, r.schoolId, r.schoolName,
                r.grade, r.teacherName, r.serviceName, r.identity, r.appVersion,
                r.deviceName, r.deviceId, r.phonePlatform, r.latitude, r.longitude,
                r.statDate, r.statDate, r.lastActiveAt, r.ossKey
            );
        }
        database.exec('COMMIT');
        invalidateCaches();
    } catch (err) {
        try { database.exec('ROLLBACK'); } catch (_) { }
        throw err;
    }
}

function getDbSummary() {
    if (summaryCache) {
        return summaryCache;
    }
    const database = getDb();
    // Avoid full-table COUNT(DISTINCT login_name): use users PK count + PK B-tree endpoints
    const countRow = database.prepare(`
        SELECT
            COUNT(*) AS totalRecords,
            MIN(stat_date) AS minDate,
            MAX(stat_date) AS maxDate
        FROM user_daily_activity
    `).get();

    const userRow = database.prepare(`SELECT COUNT(*) AS uniqueUsers FROM users`).get();
    const activeDaysRow = database.prepare(`SELECT COUNT(DISTINCT stat_date) AS activeDays FROM user_daily_activity`).get();

    const syncRow = database.prepare(`
        SELECT
            COUNT(*) AS syncedDays,
            MAX(last_sync_at) AS lastSyncAt
        FROM sync_state
    `).get();

    let fileSizeBytes = 0;
    try {
        if (fs.existsSync(DB_PATH)) {
            fileSizeBytes = fs.statSync(DB_PATH).size;
        }
    } catch (_) { }

    summaryCache = {
        dbPath: DB_PATH,
        fileSizeBytes,
        totalRecords: countRow ? Number(countRow.totalRecords || 0) : 0,
        uniqueUsers: userRow ? Number(userRow.uniqueUsers || 0) : 0,
        activeDays: activeDaysRow ? Number(activeDaysRow.activeDays || 0) : 0,
        minDate: countRow ? countRow.minDate : null,
        maxDate: countRow ? countRow.maxDate : null,
        syncedDays: syncRow ? Number(syncRow.syncedDays || 0) : 0,
        lastSyncAt: syncRow ? syncRow.lastSyncAt : null
    };
    return summaryCache;
}

function buildFilterClause(filters, tableAlias = 'a') {
    const clauses = [];
    const params = [];

    if (filters.startDate) {
        clauses.push(`${tableAlias}.stat_date >= ?`);
        params.push(filters.startDate);
    }
    if (filters.endDate) {
        clauses.push(`${tableAlias}.stat_date <= ?`);
        params.push(filters.endDate);
    }
    if (filters.schoolId && filters.schoolId !== 'all') {
        clauses.push(`(${tableAlias}.school_id = ? OR ${tableAlias}.school_name = ?)`);
        params.push(filters.schoolId, filters.schoolId);
    }
    if (filters.version && filters.version !== 'all') {
        clauses.push(`${tableAlias}.app_version = ?`);
        params.push(filters.version);
    }
    if (filters.serviceName && filters.serviceName !== 'all') {
        clauses.push(`${tableAlias}.service_name = ?`);
        params.push(filters.serviceName);
    }

    return {
        whereSql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
        params
    };
}

function shiftDateStr(dateStr, deltaDays) {
    const parts = String(dateStr).split('-');
    const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    d.setUTCDate(d.getUTCDate() + deltaDays);
    return d.toISOString().slice(0, 10);
}

/**
 * Given an ISO week key like "2026-W49", return { monday: "YYYY-MM-DD", sunday: "YYYY-MM-DD" }
 */
function getWeekBoundsFromKey(weekKey) {
    const m = String(weekKey || '').match(/^(\d{4})-W(\d{2})$/);
    if (!m) return null;
    const year = Number(m[1]);
    const week = Number(m[2]);
    // Jan 4 is always in ISO week 1
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const jan4Day = jan4.getUTCDay() || 7;
    const week1Monday = new Date(jan4);
    week1Monday.setUTCDate(jan4.getUTCDate() - (jan4Day - 1));
    const monday = new Date(week1Monday);
    monday.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return {
        monday: monday.toISOString().slice(0, 10),
        sunday: sunday.toISOString().slice(0, 10)
    };
}

function getMonthBoundsFromKey(monthKey) {
    const m = String(monthKey || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const first = new Date(Date.UTC(year, month - 1, 1));
    const last = new Date(Date.UTC(year, month, 0));
    return {
        first: first.toISOString().slice(0, 10),
        last: last.toISOString().slice(0, 10)
    };
}

function queryOverview({
    mode = 'dau',
    startDate,
    endDate,
    trendStartDate,
    trendEndDate,
    prevStartDate,
    prevEndDate,
    schoolId = 'all',
    version = 'all',
    serviceName = 'all'
}) {
    const cacheKey = `${dataVersion}|${mode}|${startDate}|${endDate}|${trendStartDate || ''}|${trendEndDate || ''}|${prevStartDate || ''}|${prevEndDate || ''}|${schoolId}|${version}|${serviceName}`;
    const cached = getOverviewCache(cacheKey);
    if (cached) {
        return cached;
    }

    const database = getDb();
    const filters = { startDate, endDate, schoolId, version, serviceName };
    const { whereSql, params } = buildFilterClause(filters, 'a');
    const isSingleDay = Boolean(startDate && endDate && startDate === endDate);
    const hasDimFilter = (schoolId && schoolId !== 'all') || (version && version !== 'all') || (serviceName && serviceName !== 'all');
    // Since PRIMARY KEY is (stat_date, login_name), login_name is already unique within any single stat_date
    const userCountExpr = isSingleDay ? 'COUNT(*)' : 'COUNT(DISTINCT a.login_name)';

    // 1. Core KPIs for the focused period [startDate, endDate]
    const kpiRow = database.prepare(`
        SELECT
            ${userCountExpr} AS activeUsers,
            COUNT(*) AS totalCheckins,
            COUNT(DISTINCT CASE WHEN a.school_id IS NOT NULL AND a.school_id != '-' THEN a.school_id ELSE a.school_name END) AS schoolCount,
            ${isSingleDay ? 'CASE WHEN COUNT(*) > 0 THEN 1 ELSE 0 END' : 'COUNT(DISTINCT a.stat_date)'} AS coveredDays
        FROM user_daily_activity a
        ${whereSql}
    `).get(...params);

    const activeUsersVal = Number(kpiRow ? kpiRow.activeUsers : 0);

    // New users whose first_active_date falls in [startDate, endDate]
    const newUsersRow = database.prepare(`
        SELECT ${userCountExpr} AS newUsers
        FROM user_daily_activity a
        INNER JOIN users u ON u.login_name = a.login_name
        ${whereSql ? `${whereSql} AND` : 'WHERE'} u.first_active_date BETWEEN ? AND ?
    `).get(...params, startDate, endDate);

    // Previous comparable period active users for period-over-period comparison
    let prevActiveUsers = null;
    if (prevStartDate && prevEndDate) {
        const prevIsSingleDay = prevStartDate === prevEndDate;
        const prevClause = buildFilterClause({
            startDate: prevStartDate,
            endDate: prevEndDate,
            schoolId,
            version,
            serviceName
        }, 'a');
        const prevRow = database.prepare(`
            SELECT ${prevIsSingleDay ? 'COUNT(*)' : 'COUNT(DISTINCT a.login_name)'} AS cnt
            FROM user_daily_activity a
            ${prevClause.whereSql}
        `).get(...prevClause.params);
        prevActiveUsers = Number(prevRow ? prevRow.cnt : 0);
    }

    // 2. Anchor snapshot at endDate: DAU(endDate), WAU(7d ending endDate), MAU(30d ending endDate)
    const anchorDate = endDate;
    const wauStart = shiftDateStr(anchorDate, -6);
    const mauStart = shiftDateStr(anchorDate, -29);
    const dimFilters = { schoolId, version, serviceName };

    const dimClause = buildFilterClause(dimFilters, 'a');
    const extraDimAnd = dimClause.whereSql ? `AND ${dimClause.whereSql.replace(/^WHERE\s+/, '')}` : '';

    // Reuse activeUsersVal whenever the focused period matches an anchor window exactly
    const dauVal = (isSingleDay && endDate === anchorDate)
        ? activeUsersVal
        : Number((database.prepare(`
            SELECT COUNT(*) AS cnt
            FROM user_daily_activity a
            WHERE a.stat_date = ? ${extraDimAnd}
        `).get(anchorDate, ...dimClause.params) || {}).cnt || 0);

    const wauVal = (startDate === wauStart && endDate === anchorDate)
        ? activeUsersVal
        : Number((database.prepare(`
            SELECT COUNT(DISTINCT a.login_name) AS cnt
            FROM user_daily_activity a
            WHERE a.stat_date BETWEEN ? AND ? ${extraDimAnd}
        `).get(wauStart, anchorDate, ...dimClause.params) || {}).cnt || 0);

    const mauVal = (startDate === mauStart && endDate === anchorDate)
        ? activeUsersVal
        : Number((database.prepare(`
            SELECT COUNT(DISTINCT a.login_name) AS cnt
            FROM user_daily_activity a
            WHERE a.stat_date BETWEEN ? AND ? ${extraDimAnd}
        `).get(mauStart, anchorDate, ...dimClause.params) || {}).cnt || 0);

    // 3. Trend series over [trendStartDate || startDate, trendEndDate || endDate]
    const tStart = trendStartDate || startDate;
    const tEnd = trendEndDate || endDate;
    const trendClause = buildFilterClause({
        startDate: tStart,
        endDate: tEnd,
        schoolId,
        version,
        serviceName
    }, 'a');

    let trend = [];
    if (mode === 'wau') {
        const rows = database.prepare(`
            SELECT
                a.week_key AS bucket,
                MIN(a.stat_date) AS minDate,
                MAX(a.stat_date) AS maxDate,
                COUNT(DISTINCT a.login_name) AS activeUsers,
                COUNT(*) AS checkins
            FROM user_daily_activity a
            ${trendClause.whereSql}
            GROUP BY a.week_key
            ORDER BY a.week_key ASC
        `).all(...trendClause.params);
        trend = rows.map(r => {
            const bounds = getWeekBoundsFromKey(r.bucket);
            const wStart = bounds ? bounds.monday : r.minDate;
            const wEnd = bounds ? bounds.sunday : r.maxDate;
            const shortRange = `${wStart.slice(5).replace('-', '/')}~${wEnd.slice(5).replace('-', '/')}`;
            return {
                bucket: r.bucket,
                label: `${wStart} ~ ${wEnd} (${r.bucket})`,
                shortLabel: shortRange,
                startDate: wStart,
                endDate: wEnd,
                activeUsers: Number(r.activeUsers || 0),
                checkins: Number(r.checkins || 0)
            };
        });
    } else if (mode === 'mau') {
        const rows = database.prepare(`
            SELECT
                a.month_key AS bucket,
                MIN(a.stat_date) AS minDate,
                MAX(a.stat_date) AS maxDate,
                COUNT(DISTINCT a.login_name) AS activeUsers,
                COUNT(*) AS checkins
            FROM user_daily_activity a
            ${trendClause.whereSql}
            GROUP BY a.month_key
            ORDER BY a.month_key ASC
        `).all(...trendClause.params);
        trend = rows.map(r => {
            const bounds = getMonthBoundsFromKey(r.bucket);
            const mStart = bounds ? bounds.first : r.minDate;
            const mEnd = bounds ? bounds.last : r.maxDate;
            const parts = String(r.bucket).split('-');
            const cnLabel = parts.length === 2 ? `${parts[0]}年${Number(parts[1])}月` : r.bucket;
            return {
                bucket: r.bucket,
                label: `${cnLabel} (${mStart} ~ ${mEnd})`,
                shortLabel: cnLabel,
                startDate: mStart,
                endDate: mEnd,
                activeUsers: Number(r.activeUsers || 0),
                checkins: Number(r.checkins || 0)
            };
        });
    } else {
        // Grouped by stat_date: PRIMARY KEY (stat_date, login_name) guarantees COUNT(*) === COUNT(DISTINCT login_name)
        const rows = database.prepare(`
            SELECT
                a.stat_date AS bucket,
                COUNT(*) AS activeUsers
            FROM user_daily_activity a
            ${trendClause.whereSql}
            GROUP BY a.stat_date
            ORDER BY a.stat_date ASC
        `).all(...trendClause.params);
        trend = rows.map(r => {
            const cnt = Number(r.activeUsers || 0);
            return {
                bucket: r.bucket,
                label: r.bucket,
                shortLabel: r.bucket.slice(5).replace('-', '/'),
                startDate: r.bucket,
                endDate: r.bucket,
                activeUsers: cnt,
                checkins: cnt
            };
        });
    }

    // Peak single day inside [startDate, endDate]
    let peakRow = null;
    if (isSingleDay) {
        peakRow = activeUsersVal > 0 ? { peakDate: startDate, peakUsers: activeUsersVal } : null;
    } else if (mode !== 'wau' && mode !== 'mau' && tStart <= startDate && tEnd >= endDate) {
        // Compute peak directly from daily trend without re-scanning the DB
        for (const pt of trend) {
            if (pt.bucket >= startDate && pt.bucket <= endDate) {
                if (!peakRow || pt.activeUsers > peakRow.peakUsers || (pt.activeUsers === peakRow.peakUsers && pt.bucket > peakRow.peakDate)) {
                    peakRow = { peakDate: pt.bucket, peakUsers: pt.activeUsers };
                }
            }
        }
    } else {
        peakRow = database.prepare(`
            SELECT a.stat_date AS peakDate, COUNT(*) AS peakUsers
            FROM user_daily_activity a
            ${whereSql}
            GROUP BY a.stat_date
            ORDER BY peakUsers DESC, a.stat_date DESC
            LIMIT 1
        `).get(...params);
    }

    // 4. School breakdown (deduplicated active users in range)
    const schoolRows = database.prepare(`
        SELECT
            COALESCE(NULLIF(a.school_id, '-'), a.school_name, '未知学校') AS schoolId,
            COALESCE(NULLIF(a.school_name, '-'), NULLIF(a.school_id, '-'), '未知学校') AS schoolName,
            ${userCountExpr} AS activeUsers,
            COUNT(*) AS checkins
        FROM user_daily_activity a
        ${whereSql}
        GROUP BY COALESCE(NULLIF(a.school_id, '-'), a.school_name, '未知学校')
        ORDER BY activeUsers DESC
    `).all(...params);

    // 5. Version breakdown
    const versionRows = database.prepare(`
        SELECT
            COALESCE(NULLIF(a.app_version, ''), '-') AS appVersion,
            ${userCountExpr} AS activeUsers
        FROM user_daily_activity a
        ${whereSql}
        GROUP BY COALESCE(NULLIF(a.app_version, ''), '-')
        ORDER BY activeUsers DESC
    `).all(...params);

    // 6. Card / service breakdown
    const cardRows = database.prepare(`
        SELECT
            COALESCE(NULLIF(a.service_name, ''), '-') AS serviceName,
            ${userCountExpr} AS activeUsers
        FROM user_daily_activity a
        ${whereSql}
        GROUP BY COALESCE(NULLIF(a.service_name, ''), '-')
        ORDER BY activeUsers DESC
    `).all(...params);

    // 7. Active frequency distribution (how many days each user was active in the range)
    let freqRows;
    if (isSingleDay) {
        freqRows = activeUsersVal > 0 ? [{ bucket: '1天', userCount: activeUsersVal }] : [];
    } else {
        // Grouped by login_name: PRIMARY KEY (stat_date, login_name) guarantees COUNT(*) === COUNT(DISTINCT stat_date)
        freqRows = database.prepare(`
            SELECT
                CASE
                    WHEN days = 1 THEN '1天'
                    WHEN days BETWEEN 2 AND 3 THEN '2-3天'
                    WHEN days BETWEEN 4 AND 7 THEN '4-7天'
                    WHEN days BETWEEN 8 AND 14 THEN '8-14天'
                    ELSE '15天+'
                END AS bucket,
                CASE
                    WHEN days = 1 THEN 1
                    WHEN days BETWEEN 2 AND 3 THEN 2
                    WHEN days BETWEEN 4 AND 7 THEN 3
                    WHEN days BETWEEN 8 AND 14 THEN 4
                    ELSE 5
                END AS sortOrder,
                COUNT(*) AS userCount
            FROM (
                SELECT a.login_name, COUNT(*) AS days
                FROM user_daily_activity a
                ${whereSql}
                GROUP BY a.login_name
            ) t
            GROUP BY bucket, sortOrder
            ORDER BY sortOrder ASC
        `).all(...params);
    }

    // 7b. Intraday 24h half-hour timeline distribution (48 slots: 00:00 ~ 23:30)
    const timelineRows = database.prepare(`
        SELECT
            a.time_slot AS timeSlot,
            ${userCountExpr} AS activeUsers
        FROM user_daily_activity a
        ${whereSql ? `${whereSql} AND` : 'WHERE'} a.time_slot >= 0 AND a.time_slot < 48
        GROUP BY a.time_slot
        ORDER BY a.time_slot ASC
    `).all(...params);

    // 8. Filter options across the full date range (reuse breakdowns directly when no dimension filter is active!)
    let optSchools = schoolRows;
    let optVersions = versionRows;
    let optCards = cardRows;

    if (hasDimFilter) {
        const rangeClause = buildFilterClause({ startDate, endDate }, 'a');
        optSchools = database.prepare(`
            SELECT
                COALESCE(NULLIF(a.school_id, '-'), a.school_name, '未知学校') AS schoolId,
                COALESCE(NULLIF(a.school_name, '-'), NULLIF(a.school_id, '-'), '未知学校') AS schoolName,
                ${userCountExpr} AS activeUsers
            FROM user_daily_activity a
            ${rangeClause.whereSql}
            GROUP BY COALESCE(NULLIF(a.school_id, '-'), a.school_name, '未知学校')
            ORDER BY activeUsers DESC
        `).all(...rangeClause.params);

        optVersions = database.prepare(`
            SELECT
                COALESCE(NULLIF(a.app_version, ''), '-') AS appVersion,
                ${userCountExpr} AS activeUsers
            FROM user_daily_activity a
            ${rangeClause.whereSql}
            GROUP BY COALESCE(NULLIF(a.app_version, ''), '-')
            ORDER BY activeUsers DESC
        `).all(...rangeClause.params);

        optCards = database.prepare(`
            SELECT
                COALESCE(NULLIF(a.service_name, ''), '-') AS serviceName,
                ${userCountExpr} AS activeUsers
            FROM user_daily_activity a
            ${rangeClause.whereSql}
            GROUP BY COALESCE(NULLIF(a.service_name, ''), '-')
            ORDER BY activeUsers DESC
        `).all(...rangeClause.params);
    }

    const totalCheckinsVal = Number(kpiRow ? kpiRow.totalCheckins : 0);
    const coveredDaysVal = Number(kpiRow ? kpiRow.coveredDays : 0);
    const newUsersVal = Number(newUsersRow ? newUsersRow.newUsers : 0);
    const returningUsersVal = Math.max(0, activeUsersVal - newUsersVal);
    const avgDauVal = coveredDaysVal > 0 ? Number((totalCheckinsVal / coveredDaysVal).toFixed(1)) : 0;
    const periodStickiness = activeUsersVal > 0 ? Number(((avgDauVal / activeUsersVal) * 100).toFixed(1)) : 0;

    let delta = null;
    let deltaPct = null;
    if (prevActiveUsers !== null) {
        delta = activeUsersVal - prevActiveUsers;
        if (prevActiveUsers > 0) {
            deltaPct = Number(((delta / prevActiveUsers) * 100).toFixed(1));
        }
    }

    const stickiness = mauVal > 0 ? Number(((dauVal / mauVal) * 100).toFixed(1)) : 0;

    const result = {
        mode,
        startDate,
        endDate,
        kpis: {
            activeUsers: activeUsersVal,
            totalCheckins: totalCheckinsVal,
            schoolCount: Number(kpiRow ? kpiRow.schoolCount : 0),
            coveredDays: coveredDaysVal,
            newUsers: newUsersVal,
            returningUsers: returningUsersVal,
            avgDau: avgDauVal,
            periodStickiness,
            prevActiveUsers,
            delta,
            deltaPct,
            peakDate: peakRow ? peakRow.peakDate : null,
            peakUsers: peakRow ? Number(peakRow.peakUsers || 0) : 0,
            anchorDate,
            dau: dauVal,
            wau: wauVal,
            mau: mauVal,
            stickiness
        },
        trend,
        schoolBreakdown: schoolRows.map(r => ({
            schoolId: r.schoolId,
            schoolName: r.schoolName,
            activeUsers: Number(r.activeUsers || 0),
            checkins: Number(r.checkins || 0)
        })),
        versionBreakdown: versionRows.map(r => ({
            appVersion: r.appVersion,
            activeUsers: Number(r.activeUsers || 0)
        })),
        cardBreakdown: cardRows.map(r => ({
            serviceName: r.serviceName,
            activeUsers: Number(r.activeUsers || 0)
        })),
        frequencyBreakdown: freqRows.map(r => ({
            bucket: r.bucket,
            userCount: Number(r.userCount || 0)
        })),
        timelineBreakdown: timelineRows.map(r => ({
            timeSlot: Number(r.timeSlot),
            activeUsers: Number(r.activeUsers || 0)
        })),
        filterOptions: {
            schools: optSchools.map(r => ({
                schoolId: r.schoolId,
                schoolName: r.schoolName,
                activeUsers: Number(r.activeUsers || 0)
            })),
            versions: optVersions.map(r => ({
                appVersion: r.appVersion,
                activeUsers: Number(r.activeUsers || 0)
            })),
            cards: optCards.map(r => ({
                serviceName: r.serviceName,
                activeUsers: Number(r.activeUsers || 0)
            }))
        }
    };

    setOverviewCache(cacheKey, result);
    return result;
}

function queryUsers({
    startDate,
    endDate,
    schoolId = 'all',
    version = 'all',
    serviceName = 'all',
    timeSlot = null,
    search = '',
    sortBy = 'lastActive',
    sortDir = 'desc',
    limit = 500,
    offset = 0
}) {
    const database = getDb();
    const { whereSql, params } = buildFilterClause({ startDate, endDate, schoolId, version, serviceName }, 'a');

    const extraClauses = [];
    const extraParams = [];
    if (timeSlot !== null && timeSlot !== '' && timeSlot !== undefined) {
        const slotNum = Number(timeSlot);
        if (!isNaN(slotNum) && slotNum >= 0 && slotNum < 48) {
            extraClauses.push('a.time_slot = ?');
            extraParams.push(slotNum);
        }
    }
    const q = String(search || '').trim();
    if (q) {
        const like = `%${q}%`;
        extraClauses.push(`(
            a.login_name LIKE ? OR
            a.nick_name LIKE ? OR
            a.school_name LIKE ? OR
            a.school_id LIKE ? OR
            a.teacher_name LIKE ? OR
            a.service_name LIKE ? OR
            a.app_version LIKE ? OR
            a.device_name LIKE ? OR
            a.device_id LIKE ?
        )`);
        extraParams.push(like, like, like, like, like, like, like, like, like);
    }

    const fullWhere = whereSql
        ? (extraClauses.length ? `${whereSql} AND ${extraClauses.join(' AND ')}` : whereSql)
        : (extraClauses.length ? `WHERE ${extraClauses.join(' AND ')}` : '');
    const allParams = [...params, ...extraParams];

    const isSingleDay = Boolean(startDate && endDate && startDate === endDate);
    const totalRow = database.prepare(`
        SELECT ${isSingleDay ? 'COUNT(*)' : 'COUNT(DISTINCT a.login_name)'} AS total
        FROM user_daily_activity a
        ${fullWhere}
    `).get(...allParams);

    const dir = sortDir === 'asc' ? 'ASC' : 'DESC';
    let orderSql = `lastActiveAt ${dir}, activeDays DESC`;
    if (sortBy === 'activeDays') {
        orderSql = `activeDays ${dir}, lastActiveAt DESC`;
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 500, 1), 2000);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    // Aggregate per user across the date range, taking latest date's attributes
    // Note: PRIMARY KEY (stat_date, login_name) guarantees COUNT(*) === COUNT(DISTINCT a.stat_date) when grouped by login_name
    const rows = database.prepare(`
        SELECT
            a.login_name AS loginName,
            COUNT(*) AS activeDays,
            MIN(a.stat_date) AS rangeFirstDate,
            MAX(a.stat_date) AS rangeLastDate,
            MAX(a.last_active_at) AS lastActiveAt,
            COALESCE(u.first_active_date, MIN(a.stat_date)) AS firstActiveDate,
            COALESCE(u.user_id, MAX(a.user_id)) AS userId,
            COALESCE(u.nick_name, MAX(a.nick_name)) AS nickName,
            COALESCE(u.school_id, MAX(a.school_id)) AS schoolId,
            COALESCE(u.school_name, MAX(a.school_name)) AS schoolName,
            COALESCE(u.grade, MAX(a.grade)) AS grade,
            COALESCE(u.teacher_name, MAX(a.teacher_name)) AS teacherName,
            COALESCE(u.service_name, MAX(a.service_name)) AS serviceName,
            COALESCE(u.identity, MAX(a.identity)) AS identity,
            COALESCE(u.app_version, MAX(a.app_version)) AS appVersion,
            COALESCE(u.device_name, MAX(a.device_name)) AS deviceName,
            COALESCE(u.device_id, MAX(a.device_id)) AS deviceId,
            COALESCE(u.phone_platform, MAX(a.phone_platform)) AS phonePlatform,
            COALESCE(MAX(a.latitude), u.latitude) AS latitude,
            COALESCE(MAX(a.longitude), u.longitude) AS longitude,
            COALESCE(u.last_oss_key, MAX(a.oss_key)) AS ossKey
        FROM user_daily_activity a
        LEFT JOIN users u ON u.login_name = a.login_name
        ${fullWhere}
        GROUP BY a.login_name
        ORDER BY ${orderSql}
        LIMIT ? OFFSET ?
    `).all(...allParams, safeLimit, safeOffset);

    return {
        total: Number(totalRow ? totalRow.total : 0),
        limit: safeLimit,
        offset: safeOffset,
        items: rows.map(r => ({
            loginName: r.loginName,
            activeDays: Number(r.activeDays || 0),
            rangeFirstDate: r.rangeFirstDate,
            rangeLastDate: r.rangeLastDate,
            lastActiveAt: r.lastActiveAt,
            firstActiveDate: r.firstActiveDate,
            userId: r.userId || '-',
            nickName: r.nickName || r.loginName,
            schoolId: r.schoolId || '-',
            schoolName: r.schoolName || '-',
            grade: r.grade || '-',
            teacherName: r.teacherName || '-',
            serviceName: r.serviceName || '-',
            identity: r.identity || '普通学员',
            appVersion: r.appVersion || '-',
            deviceName: r.deviceName || '-',
            deviceId: r.deviceId || '-',
            phonePlatform: r.phonePlatform || '-',
            latitude: r.latitude,
            longitude: r.longitude,
            ossKey: r.ossKey || ''
        }))
    };
}

module.exports = {
    DATA_DIR,
    DB_PATH,
    getDb,
    closeDb,
    checkpointDb,
    getSyncState,
    setSyncState,
    getExistingEtagsForDate,
    upsertDailyRecords,
    getDbSummary,
    queryOverview,
    queryUsers
};
