(() => {
    'use strict';

    const DEFAULT_OSS_HOST = 'https://zhongtai-prod.oss-cn-shanghai.aliyuncs.com';
    const BASE_ROOT = 'usertemp/xuelianxitong';
    const CAPTURE_DIR = 'task_capture';
    const USERNAME_HISTORY_KEY = 'studentAvatar_username_history';
    const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|webp|gif|bmp)$/i;

    function escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function formatBytes(bytes) {
        if (!bytes || bytes <= 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    function encodeOssKeyPath(key) {
        return key.split('/').map(seg => encodeURIComponent(seg)).join('/');
    }

    /**
     * 解析文件名中的拍摄时间，例如：
     * oGrF5OYVRN-Qd5OPKrYXeQ_2026_12_23_144656.jpg -> 2026-12-23 14:46:56
     */
    function parseCaptureMeta(key, lastModified) {
        const parts = key.split('/');
        const fileName = parts[parts.length - 1] || key;

        // 提取学生账号：usertemp/xuelianxitong/{date}/task_capture/{student}/{file}
        let studentId = '';
        const captureIdx = parts.indexOf(CAPTURE_DIR);
        if (captureIdx !== -1 && parts.length > captureIdx + 2) {
            studentId = parts[captureIdx + 1];
        } else if (parts.length >= 2) {
            studentId = parts[parts.length - 2];
        }

        // 匹配 YYYY_MM_DD_HHMMSS 或 YYYYMMDD_HHMMSS
        let captureTimeText = '';
        let shortTimeText = '';
        let timestampMs = 0;

        const match = fileName.match(/(\d{4})[_-](\d{2})[_-](\d{2})[_-](\d{2})(\d{2})(\d{2})/);
        if (match) {
            const [, y, mo, d, h, mi, s] = match;
            captureTimeText = `${y}-${mo}-${d} ${h}:${mi}:${s}`;
            shortTimeText = `${h}:${mi}:${s}`;
            const parsed = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}`);
            if (!isNaN(parsed.getTime())) {
                timestampMs = parsed.getTime();
            }
        } else if (lastModified) {
            const d = new Date(lastModified);
            if (!isNaN(d.getTime())) {
                timestampMs = d.getTime();
                const pad = n => String(n).padStart(2, '0');
                captureTimeText = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
                shortTimeText = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
            }
        }

        return {
            fileName,
            studentId: studentId || '未知账号',
            captureTimeText: captureTimeText || '-',
            shortTimeText: shortTimeText || '--:--:--',
            timestampMs
        };
    }

    class StudentAvatarGallery {
        constructor() {
            this.allPhotos = [];
            this.filteredPhotos = [];
            this.activeStudentFilter = 'ALL';
            this.currentSort = 'time-desc';
            this.currentDensity = 'medium';
            this.currentPrefix = '';

            // 批量管理与删除状态
            this.isBatchMode = false;
            this.selectedKeys = new Set();
            this.pendingDeletePhotos = [];
            this.isDeleting = false;

            // Lightbox state
            this.lbIndex = -1;
            this.lbScale = 1;
            this.lbRotate = 0;
            this.lbOffsetX = 0;
            this.lbOffsetY = 0;
            this.isDragging = false;
            this.dragStartX = 0;
            this.dragStartY = 0;
            this.slideshowTimer = null;

            this.cacheDom();
            this.initDateAndParams();
            this.loadUsernameHistory();
            this.bindEvents();
            this.syncParentMenu();
            this.fetchPhotos();
        }

        cacheDom() {
            this.usernameInput = document.getElementById('usernameInput');
            this.clearUsernameBtn = document.getElementById('clearUsernameBtn');
            this.usernameDatalist = document.getElementById('avatarUsernameHistory');
            this.dateInput = document.getElementById('dateInput');
            this.quickDateBtns = document.querySelectorAll('.quick-date-btn');
            this.searchBtn = document.getElementById('searchBtn');
            this.sortSelect = document.getElementById('sortSelect');
            this.densityBtns = document.querySelectorAll('.density-btn');
            this.batchModeBtn = document.getElementById('batchModeBtn');
            this.slideshowStartBtn = document.getElementById('slideshowStartBtn');
            this.copyPathBtn = document.getElementById('copyPathBtn');
            this.currentPrefixText = document.getElementById('currentPrefixText');

            this.batchActionBar = document.getElementById('batchActionBar');
            this.batchSelectAllCheckbox = document.getElementById('batchSelectAllCheckbox');
            this.batchSelectedCount = document.getElementById('batchSelectedCount');
            this.batchDeleteBtn = document.getElementById('batchDeleteBtn');
            this.batchExitBtn = document.getElementById('batchExitBtn');

            this.statPhotoCount = document.getElementById('statPhotoCount');
            this.statStudentCount = document.getElementById('statStudentCount');
            this.statTotalSize = document.getElementById('statTotalSize');

            this.studentChipsSection = document.getElementById('studentChipsSection');
            this.studentChipsList = document.getElementById('studentChipsList');

            this.loadingState = document.getElementById('loadingState');
            this.emptyState = document.getElementById('emptyState');
            this.emptyTitle = document.getElementById('emptyTitle');
            this.emptyDesc = document.getElementById('emptyDesc');
            this.emptyViewAllBtn = document.getElementById('emptyViewAllBtn');
            this.emptyYesterdayBtn = document.getElementById('emptyYesterdayBtn');
            this.emptyRetryBtn = document.getElementById('emptyRetryBtn');
            this.photoGrid = document.getElementById('photoGrid');

            // Lightbox DOM
            this.lightboxModal = document.getElementById('lightboxModal');
            this.lightboxBackdrop = document.getElementById('lightboxBackdrop');
            this.lbCounter = document.getElementById('lbCounter');
            this.lbStudent = document.getElementById('lbStudent');
            this.lbTime = document.getElementById('lbTime');
            this.lbFilename = document.getElementById('lbFilename');
            this.lbDim = document.getElementById('lbDim');
            this.lbZoomOutBtn = document.getElementById('lbZoomOutBtn');
            this.lbZoomInBtn = document.getElementById('lbZoomInBtn');
            this.lbZoomLabel = document.getElementById('lbZoomLabel');
            this.lbResetBtn = document.getElementById('lbResetBtn');
            this.lbRotateLeftBtn = document.getElementById('lbRotateLeftBtn');
            this.lbRotateRightBtn = document.getElementById('lbRotateRightBtn');
            this.lbSlideshowBtn = document.getElementById('lbSlideshowBtn');
            this.lbSlideshowIcon = document.getElementById('lbSlideshowIcon');
            this.lbCopyUrlBtn = document.getElementById('lbCopyUrlBtn');
            this.lbOpenRawBtn = document.getElementById('lbOpenRawBtn');
            this.lbDownloadBtn = document.getElementById('lbDownloadBtn');
            this.lbDeleteBtn = document.getElementById('lbDeleteBtn');
            this.lbCloseBtn = document.getElementById('lbCloseBtn');

            // 删除确认弹窗 DOM
            this.deleteConfirmModal = document.getElementById('deleteConfirmModal');
            this.deleteConfirmBackdrop = document.getElementById('deleteConfirmBackdrop');
            this.deleteConfirmTitle = document.getElementById('deleteConfirmTitle');
            this.deleteConfirmSubtitle = document.getElementById('deleteConfirmSubtitle');
            this.deleteConfirmBody = document.getElementById('deleteConfirmBody');
            this.deleteCancelBtn = document.getElementById('deleteCancelBtn');
            this.deleteGoConfigBtn = document.getElementById('deleteGoConfigBtn');
            this.deleteConfirmBtn = document.getElementById('deleteConfirmBtn');
            this.lbPrevBtn = document.getElementById('lbPrevBtn');
            this.lbNextBtn = document.getElementById('lbNextBtn');
            this.lbImageWrapper = document.getElementById('lbImageWrapper');
            this.lbImage = document.getElementById('lbImage');
            this.lbSpinner = document.getElementById('lbSpinner');
            this.lbFilmstrip = document.getElementById('lbFilmstrip');
            this.toastContainer = document.getElementById('toastContainer');
        }

        syncParentMenu() {
            if (window.parent && window.parent !== window) {
                try {
                    window.parent.postMessage({
                        action: 'syncMenu',
                        activeMenu: 'studentAvatar/studentAvatar.html'
                    }, '*');
                } catch (_) {}
            }
        }

        initDateAndParams() {
            const initialDate = window.DateManager
                ? window.DateManager.getDate()
                : new Date().toISOString().split('T')[0];
            this.dateInput.value = initialDate;
            this.updateQuickDateActiveState();

            // 支持 URL 参数 ?username=xxx&date=yyyy-mm-dd
            const params = new URLSearchParams(window.location.search);
            const urlUser = params.get('username');
            const urlDate = params.get('date');
            if (urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) {
                this.dateInput.value = urlDate;
                this.updateQuickDateActiveState();
            }
            if (urlUser) {
                this.usernameInput.value = urlUser.trim();
                this.toggleClearBtn();
            }
        }

        bindEvents() {
            // 搜索按钮 & 回车
            this.searchBtn.addEventListener('click', () => this.fetchPhotos());

            this.usernameInput.addEventListener('input', () => {
                this.handleSmartPasteOrInput();
                this.toggleClearBtn();
            });

            this.usernameInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    this.fetchPhotos();
                }
            });

            this.clearUsernameBtn.addEventListener('click', () => {
                this.usernameInput.value = '';
                this.toggleClearBtn();
                this.activeStudentFilter = 'ALL';
                this.fetchPhotos();
            });

            // 日期变更 & 快捷日期
            this.dateInput.addEventListener('change', () => {
                const val = this.dateInput.value;
                if (val && window.DateManager) {
                    window.DateManager.setDate(val);
                }
                this.updateQuickDateActiveState();
                this.activeStudentFilter = 'ALL';
                this.fetchPhotos();
            });

            this.quickDateBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const offset = parseInt(btn.getAttribute('data-offset'), 10) || 0;
                    const targetDate = window.DateManager
                        ? window.DateManager.getDateWithOffset(offset)
                        : this.getDateWithOffsetFallback(offset);
                    this.dateInput.value = targetDate;
                    if (window.DateManager) {
                        window.DateManager.setDate(targetDate);
                    }
                    this.updateQuickDateActiveState();
                    this.activeStudentFilter = 'ALL';
                    this.fetchPhotos();
                });
            });

            // 监听全站统一日期变更
            window.addEventListener('unifiedDateChanged', (e) => {
                const newDate = e.detail && e.detail.date;
                if (newDate && newDate !== this.dateInput.value) {
                    this.dateInput.value = newDate;
                    this.updateQuickDateActiveState();
                    this.activeStudentFilter = 'ALL';
                    this.fetchPhotos();
                }
            });

            // 排序
            this.sortSelect.addEventListener('change', () => {
                this.currentSort = this.sortSelect.value;
                this.applyFilterAndRender();
            });

            // 密度切换
            this.densityBtns.forEach(btn => {
                btn.addEventListener('click', () => {
                    const density = btn.getAttribute('data-density');
                    this.currentDensity = density;
                    this.densityBtns.forEach(b => b.classList.toggle('active', b === btn));
                    this.updateGridClasses();
                });
            });

            // 批量管理
            this.batchModeBtn.addEventListener('click', () => {
                this.setBatchMode(!this.isBatchMode);
            });

            this.batchExitBtn.addEventListener('click', () => {
                this.setBatchMode(false);
            });

            this.batchSelectAllCheckbox.addEventListener('change', () => {
                if (this.batchSelectAllCheckbox.checked) {
                    this.filteredPhotos.forEach(p => this.selectedKeys.add(p.key));
                } else {
                    this.filteredPhotos.forEach(p => this.selectedKeys.delete(p.key));
                }
                this.syncSelectionUI();
            });

            this.batchDeleteBtn.addEventListener('click', () => {
                const targets = this.filteredPhotos.filter(p => this.selectedKeys.has(p.key));
                if (targets.length > 0) {
                    this.promptDeletePhotos(targets);
                }
            });

            // 删除确认弹窗事件
            this.deleteCancelBtn.addEventListener('click', () => this.closeDeleteModal());
            this.deleteConfirmBackdrop.addEventListener('click', () => this.closeDeleteModal());
            this.deleteConfirmBtn.addEventListener('click', () => this.executePendingDelete());
            this.deleteGoConfigBtn.addEventListener('click', () => {
                this.closeDeleteModal();
                this.closeLightbox();
                if (window.parent && window.parent !== window) {
                    window.parent.postMessage({
                        action: 'navigate',
                        page: 'ossTool/ossTool.html',
                        activeMenu: 'ossTool/ossTool.html'
                    }, '*');
                } else {
                    window.location.href = '../ossTool/ossTool.html';
                }
            });

            // 复制当前 OSS 目录路径
            this.copyPathBtn.addEventListener('click', () => {
                if (!this.currentPrefix) return;
                this.copyText(this.currentPrefix, '已复制 OSS 目录路径');
            });

            // 全屏画廊按钮
            this.slideshowStartBtn.addEventListener('click', () => {
                if (this.filteredPhotos.length > 0) {
                    this.openLightbox(0);
                }
            });

            // 空状态快捷按钮
            this.emptyViewAllBtn.addEventListener('click', () => {
                this.usernameInput.value = '';
                this.toggleClearBtn();
                this.activeStudentFilter = 'ALL';
                this.fetchPhotos();
            });

            this.emptyYesterdayBtn.addEventListener('click', () => {
                const yesterday = window.DateManager
                    ? window.DateManager.getDateWithOffset(-1)
                    : this.getDateWithOffsetFallback(-1);
                this.dateInput.value = yesterday;
                if (window.DateManager) window.DateManager.setDate(yesterday);
                this.updateQuickDateActiveState();
                this.activeStudentFilter = 'ALL';
                this.fetchPhotos();
            });

            this.emptyRetryBtn.addEventListener('click', () => this.fetchPhotos());

            // Lightbox 事件
            this.bindLightboxEvents();

            // 页面卸载时确保退出父级全屏覆盖
            window.addEventListener('beforeunload', () => {
                this.notifyParentFullscreen(false);
            });
        }

        /**
         * 如果用户粘贴了完整的 OSS 图片 URL，自动识别其中的日期与学生账号
         */
        handleSmartPasteOrInput() {
            const raw = this.usernameInput.value.trim();
            if (!raw.includes('task_capture/')) return;

            const match = raw.match(/(\d{4})[_-](\d{2})[_-](\d{2})\/task_capture\/([^/?#]+)/);
            if (match) {
                const [, y, m, d, student] = match;
                const extractedDate = `${y}-${m}-${d}`;
                this.dateInput.value = extractedDate;
                this.usernameInput.value = decodeURIComponent(student);
                if (window.DateManager) {
                    window.DateManager.setDate(extractedDate);
                }
                this.updateQuickDateActiveState();
                this.showToast(`已自动解析日期 ${extractedDate} 与账号 ${student}`);
            }
        }

        toggleClearBtn() {
            this.clearUsernameBtn.style.display = this.usernameInput.value.trim() ? 'flex' : 'none';
        }

        getDateWithOffsetFallback(offset) {
            const d = new Date();
            d.setDate(d.getDate() + offset);
            const pad = n => String(n).padStart(2, '0');
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        }

        updateQuickDateActiveState() {
            const cur = this.dateInput.value;
            this.quickDateBtns.forEach(btn => {
                const offset = parseInt(btn.getAttribute('data-offset'), 10) || 0;
                const d = window.DateManager
                    ? window.DateManager.getDateWithOffset(offset)
                    : this.getDateWithOffsetFallback(offset);
                btn.classList.toggle('active', cur === d);
            });
        }

        loadUsernameHistory() {
            try {
                const saved = JSON.parse(localStorage.getItem(USERNAME_HISTORY_KEY) || '[]');
                const list = Array.isArray(saved) ? saved : [];
                if (!list.includes('18800000009')) {
                    list.unshift('18800000009');
                }
                this.usernameDatalist.innerHTML = list
                    .slice(0, 20)
                    .map(u => `<option value="${escapeHtml(u)}"></option>`)
                    .join('');
            } catch (_) {}
        }

        saveUsernameToHistory(username) {
            if (!username) return;
            try {
                let list = JSON.parse(localStorage.getItem(USERNAME_HISTORY_KEY) || '[]');
                if (!Array.isArray(list)) list = [];
                list = [username, ...list.filter(item => item !== username)].slice(0, 20);
                localStorage.setItem(USERNAME_HISTORY_KEY, JSON.stringify(list));
                this.loadUsernameHistory();
            } catch (_) {}
        }

        /**
         * 获取 OSS 客户端与自定义 Host（如果用户在 OSS 工具页配置了凭证）
         */
        getOssContext() {
            const savedConfig = localStorage.getItem('oss_tool_config');
            if (!savedConfig || typeof OSS === 'undefined') {
                return { client: null, host: DEFAULT_OSS_HOST };
            }
            try {
                const config = JSON.parse(savedConfig);
                const { accessKeyId, accessKeySecret, endpoint, bucket } = config;
                if (!accessKeyId || !accessKeySecret || !endpoint || !bucket) {
                    return { client: null, host: DEFAULT_OSS_HOST };
                }
                const cleanEndpoint = endpoint.replace(/^https?:\/\//, '').replace(/\/+$/, '');
                const region = cleanEndpoint.includes('.aliyuncs.com')
                    ? cleanEndpoint.split('.aliyuncs.com')[0]
                    : cleanEndpoint;
                const host = `https://${bucket}.${cleanEndpoint}`;
                const client = new OSS({
                    region,
                    accessKeyId,
                    accessKeySecret,
                    bucket,
                    secure: true
                });
                return { client, host };
            } catch (e) {
                console.warn('初始化 OSS 客户端失败，将使用公共链接模式:', e);
                return { client: null, host: DEFAULT_OSS_HOST };
            }
        }

        buildPrefix() {
            const dateVal = this.dateInput.value || this.getDateWithOffsetFallback(0);
            const formattedDate = dateVal.replace(/-/g, '_');
            const username = this.usernameInput.value.trim().replace(/^\/+|\/+$/g, '');
            if (username) {
                return `${BASE_ROOT}/${formattedDate}/${CAPTURE_DIR}/${username}/`;
            }
            return `${BASE_ROOT}/${formattedDate}/${CAPTURE_DIR}/`;
        }

        async fetchPhotos() {
            const username = this.usernameInput.value.trim();
            if (username) {
                this.saveUsernameToHistory(username);
            }

            const prefix = this.buildPrefix();
            this.currentPrefix = prefix;
            this.currentPrefixText.textContent = prefix;
            this.activeStudentFilter = 'ALL';
            this.selectedKeys.clear();
            this.setBatchMode(false);

            this.showLoading();

            const { client, host } = this.getOssContext();
            let rawObjects = [];
            let fetchError = null;

            if (client) {
                try {
                    rawObjects = await this.listWithOssClient(client, prefix, host);
                } catch (err) {
                    console.warn('OSS SDK 列举失败，降级到公共读 XML 列举:', err);
                    try {
                        rawObjects = await this.listWithPublicXml(prefix, DEFAULT_OSS_HOST);
                    } catch (pubErr) {
                        fetchError = pubErr;
                    }
                }
            } else {
                try {
                    rawObjects = await this.listWithPublicXml(prefix, DEFAULT_OSS_HOST);
                } catch (pubErr) {
                    fetchError = pubErr;
                }
            }

            if (fetchError) {
                this.allPhotos = [];
                this.filteredPhotos = [];
                this.updateStats();
                this.renderStudentChips();
                this.showEmpty(
                    '拉取 OSS 图片目录失败',
                    `无法读取 ${prefix}（${fetchError.message || '请检查网络、CORS 或在 OSS 工具页配置凭证'}）。`
                );
                return;
            }

            this.allPhotos = rawObjects.map(obj => {
                const meta = parseCaptureMeta(obj.key, obj.lastModified);
                return {
                    key: obj.key,
                    url: obj.url,
                    publicUrl: obj.publicUrl,
                    size: obj.size || 0,
                    lastModified: obj.lastModified || '',
                    ...meta
                };
            });

            this.renderStudentChips();
            this.applyFilterAndRender();
        }

        async listWithOssClient(client, prefix, host) {
            const results = [];
            let marker = null;
            let pageCount = 0;
            const MAX_PAGES = 5;

            do {
                const params = { prefix, 'max-keys': 1000 };
                if (marker) params.marker = marker;
                const res = await client.list(params);
                const objects = res.objects || [];
                objects.forEach(obj => {
                    if (!obj || !obj.name || obj.name.endsWith('/')) return;
                    if (!IMAGE_EXT_REGEX.test(obj.name)) return;
                    const publicUrl = `${host}/${encodeOssKeyPath(obj.name)}`;
                    let signedUrl = publicUrl;
                    try {
                        signedUrl = client.signatureUrl(obj.name, { expires: 3600 });
                    } catch (_) {}
                    results.push({
                        key: obj.name,
                        url: signedUrl,
                        publicUrl,
                        size: obj.size || 0,
                        lastModified: obj.lastModified || ''
                    });
                });
                const nextMarker = res.isTruncated ? res.nextMarker : null;
                marker = (nextMarker && nextMarker !== marker) ? nextMarker : null;
                pageCount++;
            } while (marker && pageCount < MAX_PAGES);

            return results;
        }

        async listWithPublicXml(prefix, host) {
            const results = [];
            let marker = '';
            let isTruncated = false;
            let pageCount = 0;
            const MAX_PAGES = 5;

            do {
                let listUrl = `${host}/?prefix=${encodeURIComponent(prefix)}&max-keys=1000`;
                if (marker) {
                    listUrl += `&marker=${encodeURIComponent(marker)}`;
                }
                const response = await fetch(listUrl);
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                const xmlText = await response.text();
                const parser = new DOMParser();
                const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
                const contents = xmlDoc.getElementsByTagName('Contents');

                let lastKey = '';
                for (let i = 0; i < contents.length; i++) {
                    const keyEl = contents[i].getElementsByTagName('Key')[0];
                    const sizeEl = contents[i].getElementsByTagName('Size')[0];
                    const lastModEl = contents[i].getElementsByTagName('LastModified')[0];
                    if (!keyEl) continue;

                    const key = keyEl.textContent || '';
                    lastKey = key;
                    if (!key || key.endsWith('/') || !IMAGE_EXT_REGEX.test(key)) continue;

                    const publicUrl = `${host}/${encodeOssKeyPath(key)}`;
                    results.push({
                        key,
                        url: publicUrl,
                        publicUrl,
                        size: sizeEl ? (parseInt(sizeEl.textContent, 10) || 0) : 0,
                        lastModified: lastModEl ? lastModEl.textContent : ''
                    });
                }

                const truncatedEl = xmlDoc.getElementsByTagName('IsTruncated')[0];
                const nextMarkerEl = xmlDoc.getElementsByTagName('NextMarker')[0];
                isTruncated = truncatedEl ? truncatedEl.textContent.trim().toLowerCase() === 'true' : false;
                const nextMarker = (nextMarkerEl && nextMarkerEl.textContent) ? nextMarkerEl.textContent : lastKey;

                if (isTruncated && nextMarker && nextMarker !== marker) {
                    marker = nextMarker;
                } else {
                    isTruncated = false;
                }
                pageCount++;
            } while (isTruncated && pageCount < MAX_PAGES);

            return results;
        }

        renderStudentChips() {
            if (this.allPhotos.length === 0) {
                this.studentChipsSection.style.display = 'none';
                this.studentChipsList.innerHTML = '';
                return;
            }

            const counts = new Map();
            this.allPhotos.forEach(p => {
                counts.set(p.studentId, (counts.get(p.studentId) || 0) + 1);
            });

            const students = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);

            this.studentChipsSection.style.display = 'flex';
            const chipsHtml = [
                `<button type="button" class="student-chip ${this.activeStudentFilter === 'ALL' ? 'active' : ''}" data-student="ALL">
                    <span>全部学生</span>
                    <span class="chip-count">${this.allPhotos.length}</span>
                </button>`,
                ...students.map(([studentId, count]) => `
                    <button type="button" class="student-chip ${this.activeStudentFilter === studentId ? 'active' : ''}" data-student="${escapeHtml(studentId)}">
                        <span>${escapeHtml(studentId)}</span>
                        <span class="chip-count">${count}</span>
                    </button>
                `)
            ].join('');

            this.studentChipsList.innerHTML = chipsHtml;
            this.studentChipsList.querySelectorAll('.student-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.activeStudentFilter = btn.getAttribute('data-student') || 'ALL';
                    this.studentChipsList.querySelectorAll('.student-chip').forEach(b => {
                        b.classList.toggle('active', b === btn);
                    });
                    this.applyFilterAndRender();
                });
            });
        }

        applyFilterAndRender() {
            let list = this.allPhotos.slice();
            if (this.activeStudentFilter !== 'ALL') {
                list = list.filter(item => item.studentId === this.activeStudentFilter);
            }

            // 排序
            switch (this.currentSort) {
                case 'time-asc':
                    list.sort((a, b) => (a.timestampMs - b.timestampMs) || a.fileName.localeCompare(b.fileName));
                    break;
                case 'size-desc':
                    list.sort((a, b) => b.size - a.size);
                    break;
                case 'name-asc':
                    list.sort((a, b) => a.fileName.localeCompare(b.fileName));
                    break;
                case 'time-desc':
                default:
                    list.sort((a, b) => (b.timestampMs - a.timestampMs) || b.fileName.localeCompare(a.fileName));
                    break;
            }

            this.filteredPhotos = list;
            this.updateStats();
            this.renderGrid();
        }

        updateStats() {
            const photos = this.filteredPhotos;
            const totalSize = photos.reduce((acc, p) => acc + (p.size || 0), 0);
            const uniqueStudents = new Set(photos.map(p => p.studentId));

            this.statPhotoCount.textContent = String(photos.length);
            this.statStudentCount.textContent = String(uniqueStudents.size);
            this.statTotalSize.textContent = formatBytes(totalSize);
            this.slideshowStartBtn.disabled = photos.length === 0;
            this.batchModeBtn.disabled = photos.length === 0;
            if (photos.length === 0 && this.isBatchMode) {
                this.setBatchMode(false);
            }
            this.syncSelectionUI();
        }

        updateGridClasses() {
            this.photoGrid.className = `photo-grid density-${this.currentDensity}${this.isBatchMode ? ' batch-mode' : ''}`;
        }

        setBatchMode(active) {
            this.isBatchMode = !!active;
            if (!this.isBatchMode) {
                this.selectedKeys.clear();
            }
            this.batchModeBtn.classList.toggle('active-mode', this.isBatchMode);
            this.batchActionBar.style.display = this.isBatchMode ? 'flex' : 'none';
            this.updateGridClasses();
            this.syncSelectionUI();
        }

        togglePhotoSelection(key) {
            if (this.selectedKeys.has(key)) {
                this.selectedKeys.delete(key);
            } else {
                this.selectedKeys.add(key);
            }
            this.syncSelectionUI();
        }

        syncSelectionUI() {
            const visibleKeys = this.filteredPhotos.map(p => p.key);
            const selectedVisibleCount = visibleKeys.filter(k => this.selectedKeys.has(k)).length;
            this.batchSelectedCount.textContent = String(selectedVisibleCount);
            this.batchDeleteBtn.disabled = selectedVisibleCount === 0;
            this.batchSelectAllCheckbox.checked = visibleKeys.length > 0 && selectedVisibleCount === visibleKeys.length;
            this.batchSelectAllCheckbox.indeterminate = selectedVisibleCount > 0 && selectedVisibleCount < visibleKeys.length;

            this.photoGrid.querySelectorAll('.photo-card').forEach(card => {
                const key = card.getAttribute('data-key');
                card.classList.toggle('is-selected', this.selectedKeys.has(key));
            });
        }

        showLoading() {
            this.emptyState.style.display = 'none';
            this.photoGrid.innerHTML = '';
            this.loadingState.style.display = 'grid';
            this.loadingState.innerHTML = Array.from({ length: 8 }).map(() => `
                <div class="skeleton-card">
                    <div class="skeleton-thumb"></div>
                    <div class="skeleton-lines">
                        <div class="skeleton-line"></div>
                        <div class="skeleton-line short"></div>
                    </div>
                </div>
            `).join('');
        }

        showEmpty(title, desc) {
            this.loadingState.style.display = 'none';
            this.photoGrid.innerHTML = '';
            this.emptyTitle.textContent = title;
            this.emptyDesc.textContent = desc;
            this.emptyViewAllBtn.style.display = this.usernameInput.value.trim() ? 'inline-flex' : 'none';
            this.emptyState.style.display = 'flex';
        }

        renderGrid() {
            this.loadingState.style.display = 'none';

            if (this.filteredPhotos.length === 0) {
                this.showEmpty(
                    '当前目录暂无学生头像照片',
                    `目录 ${this.currentPrefix} 下未找到图片文件（支持 jpg / png / webp / gif）。`
                );
                return;
            }

            this.emptyState.style.display = 'none';
            this.photoGrid.innerHTML = '';

            const fragment = document.createDocumentFragment();
            this.filteredPhotos.forEach((photo, index) => {
                const card = document.createElement('article');
                card.className = `photo-card${this.selectedKeys.has(photo.key) ? ' is-selected' : ''}`;
                card.setAttribute('data-key', photo.key);
                card.style.animationDelay = `${Math.min(index * 24, 360)}ms`;

                card.innerHTML = `
                    <div class="photo-thumb-wrap is-loading" data-index="${index}">
                        <button type="button" class="photo-select-check" title="勾选此照片">
                            <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
                                <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                            </svg>
                        </button>
                        <img class="photo-thumb" src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.fileName)}" loading="lazy">
                        <span class="photo-badge-student" title="学生账号">${escapeHtml(photo.studentId)}</span>
                        <span class="photo-badge-time" title="拍摄时间">${escapeHtml(photo.shortTimeText)}</span>
                        <div class="photo-hover-overlay">
                            <button type="button" class="card-action-btn action-preview" title="放大预览">
                                <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor">
                                    <path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14zm2.5-4h-2v2H9v-2H7V9h2V7h1v2h2v1z" />
                                </svg>
                            </button>
                            <a class="card-action-btn action-open" href="${escapeHtml(photo.url)}" target="_blank" rel="noopener noreferrer" title="新标签打开原图">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                                    <path d="M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z" />
                                </svg>
                            </a>
                            <button type="button" class="card-action-btn action-copy" title="复制图片链接">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                                    <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
                                </svg>
                            </button>
                            <button type="button" class="card-action-btn action-download" title="下载照片">
                                <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor">
                                    <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
                                </svg>
                            </button>
                            <button type="button" class="card-action-btn action-delete" title="删除此头像">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                                </svg>
                            </button>
                        </div>
                    </div>
                    <div class="photo-meta">
                        <div class="photo-meta-top">
                            <span class="photo-datetime" title="完整拍摄时间">${escapeHtml(photo.captureTimeText)}</span>
                            <span class="photo-size">${escapeHtml(formatBytes(photo.size))}</span>
                        </div>
                        <div class="photo-filename" title="${escapeHtml(photo.fileName)}">${escapeHtml(photo.fileName)}</div>
                    </div>
                `;

                const thumbWrap = card.querySelector('.photo-thumb-wrap');
                const img = card.querySelector('.photo-thumb');

                img.addEventListener('load', () => {
                    thumbWrap.classList.remove('is-loading');
                });

                img.addEventListener('error', () => {
                    thumbWrap.classList.remove('is-loading');
                    img.style.display = 'none';
                    const fallback = document.createElement('div');
                    fallback.className = 'photo-error-fallback';
                    fallback.innerHTML = `
                        <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
                            <path d="M21 5v6.59l-3-3.01-4 4.01-4-4-4 4-3-3.01V5c0-1.1.9-2 2-2h14c1.1 0 2 .9 2 2zm-3 6.42l3 3.01V19c0 1.1-.9 2-2 2H5c-1.1 0-2-.9-2-2v-6.58l3 2.99 4-4 4 4 4-3.99z" />
                        </svg>
                        <span>图片加载失败</span>
                    `;
                    thumbWrap.appendChild(fallback);
                });

                // 点击图片区域：批量模式下切换勾选，普通模式下打开灯箱
                thumbWrap.addEventListener('click', (e) => {
                    if (
                        e.target.closest('.action-open') ||
                        e.target.closest('.action-copy') ||
                        e.target.closest('.action-download') ||
                        e.target.closest('.action-delete')
                    ) {
                        return;
                    }
                    if (this.isBatchMode || e.target.closest('.photo-select-check')) {
                        this.togglePhotoSelection(photo.key);
                        return;
                    }
                    this.openLightbox(index);
                });

                card.querySelector('.action-copy').addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.copyText(photo.publicUrl, '已复制图片链接');
                });

                card.querySelector('.action-download').addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.downloadPhoto(photo);
                });

                card.querySelector('.action-delete').addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.promptDeletePhotos([photo]);
                });

                fragment.appendChild(card);
            });

            this.photoGrid.appendChild(fragment);
        }

        /* ==================== 灯箱 Lightbox 逻辑 ==================== */
        bindLightboxEvents() {
            this.lbCloseBtn.addEventListener('click', () => this.closeLightbox());
            this.lightboxBackdrop.addEventListener('click', () => this.closeLightbox());

            this.lbPrevBtn.addEventListener('click', () => this.navigateLightbox(-1));
            this.lbNextBtn.addEventListener('click', () => this.navigateLightbox(1));

            this.lbZoomInBtn.addEventListener('click', () => this.setZoom(this.lbScale + 0.25));
            this.lbZoomOutBtn.addEventListener('click', () => this.setZoom(this.lbScale - 0.25));
            this.lbResetBtn.addEventListener('click', () => this.resetTransform());
            this.lbRotateLeftBtn.addEventListener('click', () => this.rotateBy(-90));
            this.lbRotateRightBtn.addEventListener('click', () => this.rotateBy(90));
            this.lbSlideshowBtn.addEventListener('click', () => this.toggleSlideshow());

            this.lbCopyUrlBtn.addEventListener('click', () => {
                const photo = this.filteredPhotos[this.lbIndex];
                if (photo) this.copyText(photo.publicUrl, '已复制图片链接');
            });

            this.lbDownloadBtn.addEventListener('click', () => {
                const photo = this.filteredPhotos[this.lbIndex];
                if (photo) this.downloadPhoto(photo);
            });

            this.lbDeleteBtn.addEventListener('click', () => {
                const photo = this.filteredPhotos[this.lbIndex];
                if (photo) {
                    this.stopSlideshow();
                    this.promptDeletePhotos([photo]);
                }
            });

            // 鼠标滚轮缩放
            this.lbImageWrapper.addEventListener('wheel', (e) => {
                if (!this.lightboxModal.classList.contains('open')) return;
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.2 : -0.2;
                this.setZoom(this.lbScale + delta);
            }, { passive: false });

            // 双击切换 1x / 2x
            this.lbImage.addEventListener('dblclick', () => {
                if (this.lbScale > 1.05) {
                    this.resetTransform();
                } else {
                    this.setZoom(2);
                }
            });

            // 拖拽平移
            this.lbImage.addEventListener('mousedown', (e) => {
                if (this.lbScale <= 1) return;
                e.preventDefault();
                this.isDragging = true;
                this.dragStartX = e.clientX - this.lbOffsetX;
                this.dragStartY = e.clientY - this.lbOffsetY;
                this.lbImage.classList.add('dragging');
            });

            window.addEventListener('mousemove', (e) => {
                if (!this.isDragging) return;
                this.lbOffsetX = e.clientX - this.dragStartX;
                this.lbOffsetY = e.clientY - this.dragStartY;
                this.applyTransform();
            });

            window.addEventListener('mouseup', () => {
                if (!this.isDragging) return;
                this.isDragging = false;
                this.lbImage.classList.remove('dragging');
            });

            // 键盘快捷键
            document.addEventListener('keydown', (e) => {
                if (this.deleteConfirmModal.classList.contains('open')) {
                    if (e.key === 'Escape') {
                        this.closeDeleteModal();
                    }
                    return;
                }
                if (!this.lightboxModal.classList.contains('open')) return;
                if (e.key === 'Escape') {
                    this.closeLightbox();
                } else if (e.key === 'ArrowLeft') {
                    this.navigateLightbox(-1);
                } else if (e.key === 'ArrowRight') {
                    this.navigateLightbox(1);
                } else if (e.key === '+' || e.key === '=') {
                    this.setZoom(this.lbScale + 0.25);
                } else if (e.key === '-') {
                    this.setZoom(this.lbScale - 0.25);
                } else if (e.key === '0') {
                    this.resetTransform();
                } else if (e.key === 'r' || e.key === 'R') {
                    this.rotateBy(90);
                } else if (e.key === ' ') {
                    e.preventDefault();
                    this.toggleSlideshow();
                }
            });
        }

        openLightbox(index) {
            if (index < 0 || index >= this.filteredPhotos.length) return;
            this.lbIndex = index;
            this.lightboxModal.classList.add('open');
            this.lightboxModal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            this.notifyParentFullscreen(true);
            this.renderFilmstrip();
            this.showLightboxPhoto(index);
        }

        closeLightbox() {
            this.stopSlideshow();
            this.lightboxModal.classList.remove('open');
            this.lightboxModal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            this.notifyParentFullscreen(false);
        }

        notifyParentFullscreen(active) {
            if (window.parent && window.parent !== window) {
                try {
                    window.parent.postMessage({
                        action: 'toggleContentFullscreen',
                        fullscreen: !!active
                    }, '*');
                } catch (_) {}
            }
        }

        renderFilmstrip() {
            this.lbFilmstrip.innerHTML = this.filteredPhotos.map((photo, i) => `
                <div class="filmstrip-item ${i === this.lbIndex ? 'active' : ''}" data-idx="${i}" title="${escapeHtml(photo.captureTimeText)}">
                    <img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.fileName)}" loading="lazy">
                </div>
            `).join('');

            this.lbFilmstrip.querySelectorAll('.filmstrip-item').forEach(el => {
                el.addEventListener('click', () => {
                    const idx = parseInt(el.getAttribute('data-idx'), 10);
                    if (!isNaN(idx)) {
                        this.showLightboxPhoto(idx);
                    }
                });
            });
        }

        showLightboxPhoto(index) {
            const total = this.filteredPhotos.length;
            if (total === 0) return;

            this.lbIndex = (index + total) % total;
            const photo = this.filteredPhotos[this.lbIndex];

            this.resetTransform();
            this.lbCounter.textContent = `${this.lbIndex + 1} / ${total}`;
            this.lbStudent.textContent = `账号: ${photo.studentId}`;
            this.lbTime.textContent = photo.captureTimeText;
            this.lbFilename.textContent = photo.fileName;
            this.lbFilename.title = photo.fileName;
            this.lbDim.textContent = formatBytes(photo.size);
            this.lbOpenRawBtn.href = photo.url;

            this.lbPrevBtn.disabled = total <= 1;
            this.lbNextBtn.disabled = total <= 1;

            this.lbSpinner.style.display = 'block';
            this.lbImage.style.opacity = '0.2';

            const img = this.lbImage;
            img.onload = () => {
                this.lbSpinner.style.display = 'none';
                img.style.opacity = '1';
                if (img.naturalWidth && img.naturalHeight) {
                    this.lbDim.textContent = `${img.naturalWidth} × ${img.naturalHeight} · ${formatBytes(photo.size)}`;
                }
            };
            img.onerror = () => {
                this.lbSpinner.style.display = 'none';
                img.style.opacity = '1';
                this.showToast('原图加载失败');
            };
            img.src = photo.url;

            // 高亮并居中胶片缩略图
            const items = this.lbFilmstrip.querySelectorAll('.filmstrip-item');
            items.forEach((el, i) => {
                const isActive = i === this.lbIndex;
                el.classList.toggle('active', isActive);
                if (isActive) {
                    el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                }
            });
        }

        navigateLightbox(step) {
            if (this.filteredPhotos.length <= 1) return;
            this.showLightboxPhoto(this.lbIndex + step);
        }

        setZoom(scale) {
            this.lbScale = Math.max(0.25, Math.min(5, Math.round(scale * 100) / 100));
            if (this.lbScale <= 1) {
                this.lbOffsetX = 0;
                this.lbOffsetY = 0;
            }
            this.lbZoomLabel.textContent = `${Math.round(this.lbScale * 100)}%`;
            this.applyTransform();
        }

        rotateBy(deg) {
            this.lbRotate = (this.lbRotate + deg) % 360;
            this.applyTransform();
        }

        resetTransform() {
            this.lbScale = 1;
            this.lbRotate = 0;
            this.lbOffsetX = 0;
            this.lbOffsetY = 0;
            this.lbZoomLabel.textContent = '100%';
            this.applyTransform();
        }

        applyTransform() {
            this.lbImage.style.transform = `translate3d(${this.lbOffsetX}px, ${this.lbOffsetY}px, 0) scale(${this.lbScale}) rotate(${this.lbRotate}deg)`;
        }

        toggleSlideshow() {
            if (this.slideshowTimer) {
                this.stopSlideshow();
            } else {
                if (this.filteredPhotos.length <= 1) {
                    this.showToast('当前只有 1 张照片，无需轮播');
                    return;
                }
                this.lbSlideshowBtn.classList.add('active');
                this.lbSlideshowIcon.innerHTML = '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />';
                this.slideshowTimer = setInterval(() => {
                    this.navigateLightbox(1);
                }, 2600);
                this.showToast('已开启自动轮播（按 Space 暂停）');
            }
        }

        stopSlideshow() {
            if (this.slideshowTimer) {
                clearInterval(this.slideshowTimer);
                this.slideshowTimer = null;
            }
            this.lbSlideshowBtn.classList.remove('active');
            this.lbSlideshowIcon.innerHTML = '<path d="M8 5v14l11-7z" />';
        }

        /* ==================== 删除头像（OSS）逻辑 ==================== */
        promptDeletePhotos(photos) {
            if (!Array.isArray(photos) || photos.length === 0) return;

            const { client } = this.getOssContext();
            this.pendingDeletePhotos = photos;
            this.deleteConfirmBtn.disabled = false;
            this.deleteConfirmBtn.textContent = '确认永久删除';

            if (!client) {
                this.deleteConfirmTitle.textContent = '需要配置 OSS 凭证';
                this.deleteConfirmSubtitle.textContent = '删除 OSS 文件需要具备写权限的 AccessKey 凭证';
                this.deleteConfirmBody.innerHTML = `
                    <p>当前未检测到已保存的 OSS 凭证配置（<code>oss_tool_config</code>）。请先前往左侧菜单的「<strong>OSS 工具</strong>」页面填写并保存 AccessKeyId / AccessKeySecret，然后再执行删除操作。</p>
                `;
                this.deleteConfirmBtn.style.display = 'none';
                this.deleteGoConfigBtn.style.display = 'inline-flex';
                this.openDeleteModal();
                return;
            }

            this.deleteConfirmBtn.style.display = 'inline-flex';
            this.deleteGoConfigBtn.style.display = 'none';

            if (photos.length === 1) {
                const p = photos[0];
                this.deleteConfirmTitle.textContent = '确认删除这张头像照片？';
                this.deleteConfirmSubtitle.textContent = '此操作将从 OSS 永久删除，无法恢复';
                this.deleteConfirmBody.innerHTML = `
                    <div class="confirm-preview-row">
                        <img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.fileName)}">
                        <div class="confirm-preview-info">
                            <span class="confirm-preview-title">账号 ${escapeHtml(p.studentId)} · ${escapeHtml(p.captureTimeText)}</span>
                            <span class="confirm-preview-path">${escapeHtml(p.key)}</span>
                        </div>
                    </div>
                `;
            } else {
                const students = Array.from(new Set(photos.map(p => p.studentId)));
                const previewList = photos.slice(0, 8).map(p => escapeHtml(p.key)).join('<br>');
                const moreText = photos.length > 8 ? `<br>... 其余 ${photos.length - 8} 个文件` : '';
                this.deleteConfirmTitle.textContent = `确认批量删除 ${photos.length} 张头像照片？`;
                this.deleteConfirmSubtitle.textContent = `涉及 ${students.length} 个学生账号，删除后无法恢复`;
                this.deleteConfirmBody.innerHTML = `
                    <div class="confirm-key-list">${previewList}${moreText}</div>
                `;
            }

            this.openDeleteModal();
        }

        openDeleteModal() {
            this.deleteConfirmModal.classList.add('open');
            this.deleteConfirmModal.setAttribute('aria-hidden', 'false');
        }

        closeDeleteModal() {
            if (this.isDeleting) return;
            this.deleteConfirmModal.classList.remove('open');
            this.deleteConfirmModal.setAttribute('aria-hidden', 'true');
            this.pendingDeletePhotos = [];
        }

        async executePendingDelete() {
            if (this.isDeleting || this.pendingDeletePhotos.length === 0) return;

            const { client } = this.getOssContext();
            if (!client) {
                this.showToast('未检测到 OSS 凭证，请先在 OSS 工具页配置');
                return;
            }

            const targets = this.pendingDeletePhotos.slice();
            const keysToDelete = targets.map(p => p.key);

            this.isDeleting = true;
            this.deleteConfirmBtn.disabled = true;
            this.deleteCancelBtn.disabled = true;
            this.deleteConfirmBtn.textContent = '正在删除...';

            try {
                // 与「学生查询 - 删除个人数据」保持完全一致：统一优先使用 deleteMulti (HTTP POST /?delete)
                // 避免单文件调用 client.delete (HTTP DELETE) 在 OSS CORS 未放行 DELETE 方法时失败
                const batchSize = 1000;
                for (let i = 0; i < keysToDelete.length; i += batchSize) {
                    const batch = keysToDelete.slice(i, i + batchSize);
                    if (typeof client.deleteMulti === 'function') {
                        await client.deleteMulti(batch, { quiet: true });
                    } else {
                        for (const key of batch) {
                            await client.delete(key);
                        }
                    }
                }

                const deletedSet = new Set(keysToDelete);
                const wasLightboxOpen = this.lightboxModal.classList.contains('open');
                const prevLbIndex = this.lbIndex;

                this.allPhotos = this.allPhotos.filter(p => !deletedSet.has(p.key));
                keysToDelete.forEach(k => this.selectedKeys.delete(k));

                // 若当前筛选的学生已无照片，切回全部
                if (
                    this.activeStudentFilter !== 'ALL' &&
                    !this.allPhotos.some(p => p.studentId === this.activeStudentFilter)
                ) {
                    this.activeStudentFilter = 'ALL';
                }

                this.renderStudentChips();
                this.applyFilterAndRender();

                if (wasLightboxOpen) {
                    if (this.filteredPhotos.length === 0) {
                        this.closeLightbox();
                    } else {
                        const nextIdx = Math.min(prevLbIndex, this.filteredPhotos.length - 1);
                        this.renderFilmstrip();
                        this.showLightboxPhoto(nextIdx);
                    }
                }

                this.isDeleting = false;
                this.closeDeleteModal();
                this.showToast(`已成功删除 ${keysToDelete.length} 张头像照片`);
            } catch (err) {
                console.error('删除 OSS 头像失败:', err);
                const errMsg = err && (err.message || err.code || String(err)) || '请检查 OSS 写权限及 CORS 配置';
                this.showToast(`删除失败：${errMsg}`);
                alert(`删除头像失败：${errMsg}`);
            } finally {
                this.isDeleting = false;
                this.deleteConfirmBtn.disabled = false;
                this.deleteCancelBtn.disabled = false;
                this.deleteConfirmBtn.textContent = '确认永久删除';
            }
        }

        /* ==================== 工具函数 ==================== */
        async copyText(text, successMsg) {
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text);
                } else {
                    const ta = document.createElement('textarea');
                    ta.value = text;
                    ta.style.position = 'fixed';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.select();
                    document.execCommand('copy');
                    document.body.removeChild(ta);
                }
                this.showToast(successMsg || '复制成功');
            } catch (_) {
                this.showToast('复制失败，请手动复制');
            }
        }

        async downloadPhoto(photo) {
            try {
                const res = await fetch(photo.url);
                if (!res.ok) throw new Error('fetch failed');
                const blob = await res.blob();
                const blobUrl = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = blobUrl;
                a.download = photo.fileName || 'student-avatar.jpg';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
                this.showToast(`正在下载 ${photo.fileName}`);
            } catch (_) {
                // 降级直接打开下载链接
                const a = document.createElement('a');
                a.href = photo.url;
                a.download = photo.fileName || 'student-avatar.jpg';
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            }
        }

        showToast(message) {
            const toast = document.createElement('div');
            toast.className = 'toast-item';
            toast.textContent = message;
            this.toastContainer.appendChild(toast);
            setTimeout(() => {
                toast.style.opacity = '0';
                toast.style.transition = 'opacity 0.25s ease';
                setTimeout(() => toast.remove(), 260);
            }, 2200);
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        window.studentAvatarGallery = new StudentAvatarGallery();
    });
})();
