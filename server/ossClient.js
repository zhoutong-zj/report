'use strict';

const crypto = require('node:crypto');

/**
 * Lightweight zero-dependency Aliyun OSS REST client (Signature V1)
 */
class SimpleOssClient {
    constructor(config) {
        if (!config || !config.accessKeyId || !config.accessKeySecret || !config.endpoint || !config.bucket) {
            throw new Error('缺少 OSS 配置参数 (accessKeyId / accessKeySecret / endpoint / bucket)');
        }
        this.accessKeyId = String(config.accessKeyId).trim();
        this.accessKeySecret = String(config.accessKeySecret).trim();
        this.bucket = String(config.bucket).trim();

        let ep = String(config.endpoint).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
        if (!ep.includes('.aliyuncs.com')) {
            ep = `${ep}.aliyuncs.com`;
        }
        this.endpoint = ep;
        this.host = `${this.bucket}.${this.endpoint}`;
    }

    _sign(method, canonicalizedResource, dateStr, contentType = '') {
        const stringToSign = `${method}\n\n${contentType}\n${dateStr}\n${canonicalizedResource}`;
        const signature = crypto
            .createHmac('sha1', this.accessKeySecret)
            .update(stringToSign, 'utf8')
            .digest('base64');
        return `OSS ${this.accessKeyId}:${signature}`;
    }

    _encodeObjectPath(key) {
        return String(key)
            .split('/')
            .map(seg => encodeURIComponent(seg))
            .join('/');
    }

    async _request(method, objectKey, queryParams = null, body = null, contentType = '') {
        const dateStr = new Date().toUTCString();
        const resource = objectKey ? `/${this.bucket}/${objectKey}` : `/${this.bucket}/`;
        const auth = this._sign(method, resource, dateStr, contentType);

        let url = `https://${this.host}/${objectKey ? this._encodeObjectPath(objectKey) : ''}`;
        if (queryParams) {
            const qs = new URLSearchParams(queryParams).toString();
            if (qs) url += `?${qs}`;
        }

        const headers = {
            Date: dateStr,
            Authorization: auth
        };
        if (contentType) {
            headers['Content-Type'] = contentType;
        }

        const resp = await fetch(url, {
            method,
            headers,
            body: body || undefined
        });

        if (!resp.ok) {
            const errText = await resp.text().catch(() => '');
            const err = new Error(`OSS ${method} 失败 (${resp.status}): ${errText.slice(0, 240)}`);
            err.status = resp.status;
            throw err;
        }
        return resp;
    }

    /**
     * List all objects under prefix with full pagination (handles > 1000 objects)
     */
    async listAllObjects(prefix) {
        const all = [];
        let marker = '';
        let safety = 0;

        while (safety < 200) {
            safety++;
            const query = {
                prefix,
                'max-keys': '1000'
            };
            if (marker) {
                query.marker = marker;
            }
            const resp = await this._request('GET', '', query);
            const xml = await resp.text();
            const parsed = parseListBucketXml(xml);
            all.push(...parsed.objects);

            if (parsed.isTruncated && parsed.nextMarker) {
                marker = parsed.nextMarker;
            } else if (parsed.isTruncated && parsed.objects.length > 0) {
                marker = parsed.objects[parsed.objects.length - 1].name;
            } else {
                break;
            }
        }
        return all;
    }

    async getObjectText(key) {
        const resp = await this._request('GET', key);
        return resp.text();
    }

    async getObjectBuffer(key) {
        const resp = await this._request('GET', key);
        const ab = await resp.arrayBuffer();
        return Buffer.from(ab);
    }

    async putObjectBuffer(key, buffer, contentType = 'application/octet-stream') {
        await this._request('PUT', key, null, buffer, contentType);
        return { key, size: buffer.length };
    }
}

function decodeXmlEntities(str) {
    return String(str || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'");
}

function extractTag(block, tag) {
    const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
    return m ? decodeXmlEntities(m[1].trim()) : '';
}

function parseListBucketXml(xml) {
    const isTruncated = /<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(xml);
    const nextMarker = extractTag(xml, 'NextMarker');
    const objects = [];
    const contentsRegex = /<Contents>([\s\S]*?)<\/Contents>/g;
    let match;
    while ((match = contentsRegex.exec(xml)) !== null) {
        const block = match[1];
        const name = extractTag(block, 'Key');
        if (!name) continue;
        objects.push({
            name,
            lastModified: extractTag(block, 'LastModified'),
            etag: extractTag(block, 'ETag'),
            size: Number(extractTag(block, 'Size') || 0)
        });
    }
    return { isTruncated, nextMarker, objects };
}

function formatGrade(rawGrade) {
    if (!rawGrade && rawGrade !== 0) return '-';
    const s = String(rawGrade).trim();
    if (!s || s === '-') return '-';
    const gradeMap = {
        onegrade: '一年级', twograde: '二年级', threegrade: '三年级',
        fourgrade: '四年级', fivegrade: '五年级', sixgrade: '六年级',
        sevengrade: '七年级', eightgrade: '八年级', ninegrade: '九年级',
        grade1: '一年级', grade2: '二年级', grade3: '三年级',
        grade4: '四年级', grade5: '五年级', grade6: '六年级',
        grade7: '七年级', grade8: '八年级', grade9: '九年级',
        '1': '一年级', '2': '二年级', '3': '三年级',
        '4': '四年级', '5': '五年级', '6': '六年级',
        '7': '七年级', '8': '八年级', '9': '九年级'
    };
    return gradeMap[s.toLowerCase()] || s;
}

function hashString(str) {
    let hash = 0;
    if (!str) return hash;
    for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
    }
    return hash;
}

function computeTimeSlot(dateInput) {
    if (!dateInput) return -1;
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return -1;
    // Use local timezone hours/minutes consistent with browser dauDetail.js
    return d.getHours() * 2 + (d.getMinutes() >= 30 ? 1 : 0);
}

function normalizeAppVersion(val) {
    if (val === null || val === undefined) return '-';
    const s = String(val).trim();
    if (!s || s === '-' || s.includes(',')) return '-';
    return /^v?\d+(\.\d+)+/i.test(s) ? s : '-';
}

/**
 * Parse a single user_activity JSON object into a normalized DB record
 */
function parseUserActivityRecord(statDate, ossObj, fileContent) {
    const key = ossObj.name;
    const formattedDate = statDate.replace(/-/g, '_');
    const parts = key.split('/');
    let fallbackUsername = '未知账号';

    for (let i = 0; i < parts.length; i++) {
        if (parts[i] === 'user_activity') {
            if (i > 0 && parts[i - 1] !== formattedDate && parts[i - 1] !== 'xuelianxitong') {
                fallbackUsername = parts[i - 1];
            } else if (i < parts.length - 1) {
                fallbackUsername = parts[i + 1].replace(/\.(json|txt)$/i, '');
            }
            break;
        }
    }
    if (fallbackUsername === '未知账号' && parts.length >= 4) {
        fallbackUsername = parts[3];
    }

    let loginName = fallbackUsername;
    let nickName = fallbackUsername;
    let schoolName = '-';
    let schoolId = '-';
    let grade = '-';
    let appVersion = '-';
    let deviceName = '-';
    let deviceId = '-';
    let phonePlatform = '-';
    let userId = '-';
    let teacherName = '-';
    let serviceName = '-';
    let identity = '普通学员';
    let latitude = null;
    let longitude = null;
    let lastActiveAt = ossObj.lastModified || new Date().toISOString();

    if (fileContent && fileContent.trim() !== '') {
        try {
            const parsedData = JSON.parse(fileContent);
            const fileData = Array.isArray(parsedData) ? (parsedData[0] || {}) : parsedData;
            const studentInfo = fileData.studentInfo || {};
            const deviceInfo = fileData.deviceInfo || {};

            loginName = fileData.loginName || studentInfo.loginName || fallbackUsername;
            nickName = fileData.nickName || studentInfo.nickName || loginName || fileData.userName || studentInfo.userName || fallbackUsername;
            schoolName = studentInfo.shopName || fileData.shopName || studentInfo.schoolName || fileData.schoolName || '-';
            schoolId = studentInfo.shopId || fileData.shopId || studentInfo.schoolId || fileData.schoolId || '-';
            const rawGrade = studentInfo.gradeName || fileData.gradeName || studentInfo.grade || fileData.grade || studentInfo.className || fileData.className || '';
            grade = formatGrade(rawGrade);
            appVersion = normalizeAppVersion(
                deviceInfo.versionName ||
                fileData.versionName ||
                studentInfo.versionName ||
                fileData.appVersion ||
                fileData.clientVersion ||
                studentInfo.appVersion ||
                fileData.version
            );
            deviceName = deviceInfo.deviceName || fileData.deviceName || studentInfo.deviceName || '-';
            deviceId = deviceInfo.deviceId || fileData.deviceId || studentInfo.deviceId || '-';
            phonePlatform = deviceInfo.phonePlatformVersion || fileData.phonePlatformVersion || studentInfo.phonePlatformVersion || '-';
            userId = String(fileData.userId || studentInfo.id || studentInfo.userId || ('U' + String(Math.abs(hashString(loginName))).slice(0, 8)));
            teacherName = studentInfo.teacherName || fileData.teacherName || studentInfo.teacher || fileData.teacher || '-';
            serviceName = studentInfo.serviceName || fileData.serviceName || '-';
            identity = fileData.identity || studentInfo.identity || '普通学员';

            const locInfo = fileData.locationInfo || studentInfo.locationInfo || null;
            if (locInfo && locInfo.latitude !== undefined && locInfo.longitude !== undefined) {
                const lat = Number(locInfo.latitude);
                const lng = Number(locInfo.longitude);
                if (!isNaN(lat) && !isNaN(lng)) {
                    latitude = lat;
                    longitude = lng;
                }
            }
            if (!ossObj.lastModified && (studentInfo.lastActiveTime || fileData.lastActiveTime)) {
                lastActiveAt = studentInfo.lastActiveTime || fileData.lastActiveTime;
            }
        } catch (_) {
            // Fall back to filename metadata if JSON is malformed
        }
    }

    const lowerLogin = String(loginName || '').toLowerCase();
    const lowerNick = String(nickName || '').toLowerCase();
    if (!loginName || lowerLogin === 'anonymous' || lowerNick === 'anonymous') {
        return null;
    }

    return {
        statDate,
        loginName: String(loginName).trim(),
        timeSlot: computeTimeSlot(lastActiveAt),
        userId: String(userId || '-'),
        nickName: String(nickName || loginName),
        schoolId: String(schoolId || '-'),
        schoolName: String(schoolName || '-'),
        grade: String(grade || '-'),
        teacherName: String(teacherName || '-'),
        serviceName: String(serviceName || '-'),
        identity: String(identity || '普通学员'),
        appVersion: normalizeAppVersion(appVersion),
        deviceName: String(deviceName || '-'),
        deviceId: String(deviceId || '-'),
        phonePlatform: String(phonePlatform || '-'),
        latitude,
        longitude,
        lastActiveAt: String(lastActiveAt || ''),
        ossKey: key,
        etag: String(ossObj.etag || '')
    };
}

module.exports = {
    SimpleOssClient,
    parseUserActivityRecord
};
