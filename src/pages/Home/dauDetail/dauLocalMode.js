(function () {
    'use strict';

    const STORAGE_MODE_KEY = 'dau_local_db_mode_enabled';

    document.addEventListener('DOMContentLoaded', () => {
        const toggleEl = document.getElementById('localModeToggle');
        const legacyContainer = document.getElementById('legacyDauContainer');
        const localContainer = document.getElementById('localDauContainer');
        const legacyDateFilter = document.getElementById('legacyDateFilter');
        const pageTitleEl = document.getElementById('dauPageTitle');
        const pageSubtitleEl = document.getElementById('dauPageSubtitle');
        const localBadgeEl = document.getElementById('localModeActiveBadge');
        const localHeaderMetaRow = document.getElementById('localHeaderMetaRow');
        const localHeaderSyncActions = document.getElementById('localHeaderSyncActions');
        const legacyDateInput = document.getElementById('dauDateInput');

        if (!toggleEl || !legacyContainer || !localContainer) return;

        // Period & Sync DOM
        const periodTabs = document.querySelectorAll('.local-period-tab');
        const quickPillsWrap = document.getElementById('localQuickPills');
        const periodStepperWrap = document.getElementById('localPeriodStepper');
        const prevPeriodBtn = document.getElementById('localPrevPeriodBtn');
        const nextPeriodBtn = document.getElementById('localNextPeriodBtn');
        const singleDateInput = document.getElementById('localSingleDate');
        const monthInput = document.getElementById('localMonthInput');
        const weekLabelEl = document.getElementById('localWeekLabel');
        const customRangeWrap = document.getElementById('localCustomRangeWrap');
        const startDateInput = document.getElementById('localStartDate');
        const endDateInput = document.getElementById('localEndDate');
        const queryBtn = document.getElementById('localQueryBtn');
        const scopeBadgeEl = document.getElementById('localScopeBadge');

        const localRefreshBtn = document.getElementById('localRefreshBtn');
        const syncTodayBtn = document.getElementById('localSyncTodayBtn');
        const syncHistoryBtn = document.getElementById('localSyncHistoryBtn');
        const syncHistoryMenu = document.getElementById('localSyncHistoryMenu');
        const cloudBtn = document.getElementById('localCloudBtn');
        const cloudMenu = document.getElementById('localCloudMenu');
        const backupBtn = document.getElementById('localBackupBtn');
        const restoreBtn = document.getElementById('localRestoreBtn');

        const dbMetaText = document.getElementById('localDbMetaText');
        const syncProgressWrap = document.getElementById('localSyncProgressWrap');
        const syncProgressText = document.getElementById('localSyncProgressText');
        const syncProgressFill = document.getElementById('localSyncProgressFill');

        const emptyGuide = document.getElementById('localEmptyGuide');
        const emptySync7Btn = document.getElementById('emptySync7Btn');
        const emptySync30Btn = document.getElementById('emptySync30Btn');
        const emptyRestoreBtn = document.getElementById('emptyRestoreBtn');

        // KPI DOM
        const kpiRangeLabel = document.getElementById('kpiRangeLabel');
        const kpiRangeUsers = document.getElementById('kpiRangeUsers');
        const kpiDeltaBadge = document.getElementById('kpiDeltaBadge');
        const kpiRangeSub = document.getElementById('kpiRangeSub');
        const kpiSecondLabel = document.getElementById('kpiSecondLabel');
        const kpiSecondValue = document.getElementById('kpiSecondValue');
        const kpiStickinessSub = document.getElementById('kpiStickinessSub');
        const kpiNewUsers = document.getElementById('kpiNewUsers');
        const kpiReturningUsers = document.getElementById('kpiReturningUsers');
        const kpiNewUsersSub = document.getElementById('kpiNewUsersSub');
        const kpiSchoolCount = document.getElementById('kpiSchoolCount');
        const kpiPeakWrap = document.getElementById('kpiPeakWrap');
        const kpiSchoolSub = document.getElementById('kpiSchoolSub');

        // Chart & Table DOM
        const chartTabs = document.querySelectorAll('.local-chart-tab');
        const chartSubtitle = document.getElementById('localChartSubtitle');
        const localOpenSchoolMapBtn = document.getElementById('localOpenSchoolMapBtn');
        const resetFilterBtn = document.getElementById('localResetFilterBtn');
        const localVersionLegendBar = document.getElementById('localVersionLegendBar');
        const localVersionLegendTags = document.getElementById('localVersionLegendTags');
        const mainChartDom = document.getElementById('localMainChart');

        const searchInput = document.getElementById('localSearchInput');
        const schoolSelect = document.getElementById('localSchoolSelect');
        const versionSelect = document.getElementById('localVersionSelect');
        const cardSelect = document.getElementById('localCardSelect');
        const sortBtn = document.getElementById('localSortBtn');
        const sortText = document.getElementById('localSortText');
        const tableSummary = document.getElementById('localTableSummary');
        const tableBody = document.getElementById('localTableBody');
        const prevPageBtn = document.getElementById('localPrevPageBtn');
        const nextPageBtn = document.getElementById('localNextPageBtn');
        const pageInfo = document.getElementById('localPageInfo');
        const toastEl = document.getElementById('dauToast');

        // Local Server Guide Modal DOM
        const guideModal = document.getElementById('localServerGuideModal');
        const guideReasonEl = document.getElementById('localGuideReason');
        const guideFullCmdEl = document.getElementById('localGuideFullCmd');
        const guideShortCmdEl = document.getElementById('localGuideShortCmd');
        const guideUrlEl = document.getElementById('localGuideUrl');
        const guideOpenLink = document.getElementById('localGuideOpenLink');
        const guideCloseX = document.getElementById('localGuideCloseX');
        const guideCloseBtn = document.getElementById('localGuideCloseBtn');
        const guideCopyAllBtn = document.getElementById('localGuideCopyAllBtn');
        const guideRetryBtn = document.getElementById('localGuideRetryBtn');

        // State
        let isLocalMode = false;
        let currentPeriodMode = 'dau'; // 'dau' | 'wau' | 'mau' | 'custom'
        let currentSubPreset = 'today'; // dau: 'today'|'yesterday'|'dayBefore'|'pick'; wau: 'thisWeek'|'lastWeek'|'rolling7'; mau: 'thisMonth'|'lastMonth'|'rolling30'
        let currentRange = {
            startDate: '',
            endDate: '',
            prevStartDate: '',
            prevEndDate: '',
            trendStartDate: '',
            trendEndDate: '',
            title: '',
            compareLabel: '较上期',
            daysCount: 1
        };

        let currentChartTab = 'school'; // 'school' | 'timeline' | 'trend' | 'freq'
        let selectedTimeSlot = null; // null | 0..47
        let sortBy = 'lastActive'; // 'lastActive' | 'activeDays'
        let sortDir = 'desc';
        let currentPage = 1;
        const pageSize = 100;
        let lastTotalUsers = 0;
        let lastLoadedUsers = [];
        let lastOverviewData = null;
        let mainChart = null;
        let mainChartTheme = null;
        let lastChartSignature = '';
        let syncPollTimer = null;
        let autoSyncTimer = null;
        let currentSyncSilent = false;
        let searchDebounceTimer = null;
        let savedLegacySubtitle = '';
        let toastTimer = null;
        const AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000; // 每 10 分钟自动增量同步当天数据

        // ==========================================
        // Date & Period Calculation Helpers
        // ==========================================
        function getTodayStr() {
            const d = new Date();
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        }

        function shiftDate(dateStr, deltaDays) {
            const parts = String(dateStr).split('-');
            const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
            d.setUTCDate(d.getUTCDate() + deltaDays);
            return d.toISOString().slice(0, 10);
        }

        function diffDaysInclusive(startStr, endStr) {
            const s = new Date(`${startStr}T00:00:00Z`);
            const e = new Date(`${endStr}T00:00:00Z`);
            if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
            return Math.max(1, Math.round((e - s) / 86400000) + 1);
        }

        function getWeekRangeContaining(dateStr) {
            const parts = String(dateStr).split('-');
            const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
            const day = d.getUTCDay() || 7; // Mon=1 .. Sun=7
            const mon = new Date(d);
            mon.setUTCDate(d.getUTCDate() - (day - 1));
            const sun = new Date(mon);
            sun.setUTCDate(mon.getUTCDate() + 6);
            return {
                start: mon.toISOString().slice(0, 10),
                end: sun.toISOString().slice(0, 10)
            };
        }

        function getMonthRange(ymStr) {
            const parts = String(ymStr).split('-');
            const y = Number(parts[0]);
            const m = Number(parts[1]);
            const first = new Date(Date.UTC(y, m - 1, 1));
            const last = new Date(Date.UTC(y, m, 0));
            return {
                ym: `${y}-${String(m).padStart(2, '0')}`,
                label: `${y}年${m}月`,
                start: first.toISOString().slice(0, 10),
                end: last.toISOString().slice(0, 10)
            };
        }

        function shiftMonth(ymStr, deltaMonths) {
            const parts = String(ymStr).split('-');
            const d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1 + deltaMonths, 1));
            return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        }

        function formatShortMD(dateStr) {
            return String(dateStr || '').slice(5).replace('-', '/');
        }

        function formatTimeSlotRange(slotIndex) {
            if (slotIndex === null || slotIndex === undefined || isNaN(slotIndex)) return '';
            const idx = Math.max(0, Math.min(47, Number(slotIndex)));
            const startHour = Math.floor(idx / 2);
            const startMin = (idx % 2) * 30;
            const endSlot = idx + 1;
            const endHour = Math.floor(endSlot / 2);
            const endMin = (endSlot % 2) * 30;
            const startText = `${String(startHour).padStart(2, '0')}:${String(startMin).padStart(2, '0')}`;
            const endText = endHour >= 24 ? '24:00' : `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`;
            return `${startText} - ${endText}`;
        }

        function showToast(msg) {
            if (!toastEl) return;
            toastEl.textContent = msg;
            toastEl.style.display = 'block';
            setTimeout(() => toastEl.classList.add('show'), 10);
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                toastEl.classList.remove('show');
                setTimeout(() => { toastEl.style.display = 'none'; }, 250);
            }, 2600);
        }

        function escapeHtml(str) {
            return String(str || '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        }

        function formatBytes(bytes) {
            const n = Number(bytes || 0);
            if (n < 1024) return `${n} B`;
            if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
            return `${(n / (1024 * 1024)).toFixed(2)} MB`;
        }

        function formatDateTime(isoStr) {
            if (!isoStr) return '-';
            const d = new Date(isoStr);
            if (isNaN(d.getTime())) return String(isoStr);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
        }

        function formatGradeLocal(rawGrade) {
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

        function getLocalVersionBadgeClass(version) {
            if (typeof window.getDauVersionBadgeClass === 'function') {
                return window.getDauVersionBadgeClass(version);
            }
            const v = String(version || '').trim();
            if (!v || v === '-') return 'dau-version-default';
            let hash = 0;
            for (let i = 0; i < v.length; i++) {
                hash = ((hash << 5) - hash) + v.charCodeAt(i);
                hash |= 0;
            }
            return `dau-version-c${Math.abs(hash) % 10}`;
        }

        function toModalUserItem(u) {
            const hasCoords = u.latitude !== null && u.latitude !== undefined && u.longitude !== null && u.longitude !== undefined && !isNaN(Number(u.latitude)) && !isNaN(Number(u.longitude));
            const locInfo = hasCoords ? {
                latitude: Number(u.latitude),
                longitude: Number(u.longitude),
                updateTime: u.lastActiveAt || '-'
            } : null;
            return {
                key: u.ossKey || '',
                lastModified: u.lastActiveAt || '-',
                username: u.nickName || u.loginName || '-',
                loginName: u.loginName || '-',
                account: u.loginName || '-',
                userId: u.userId || '-',
                schoolName: u.schoolName || '-',
                schoolId: u.schoolId || '-',
                shopName: u.schoolName || '-',
                shopId: u.schoolId || '-',
                grade: formatGradeLocal(u.grade),
                teacherName: u.teacherName || '-',
                serviceName: u.serviceName || '-',
                identity: u.identity || '普通学员',
                appVersion: u.appVersion || '-',
                deviceName: u.deviceName || '-',
                deviceId: u.deviceId || '-',
                phonePlatformVersion: u.phonePlatform || '-',
                locationInfo: locInfo,
                rawJson: u,
                rawData: u
            };
        }

        function renderLocalVersionLegend(versions) {
            if (!localVersionLegendBar || !localVersionLegendTags) return;
            const list = (versions || []).filter(v => v.activeUsers > 0);
            if (list.length === 0) {
                localVersionLegendBar.style.display = 'none';
                return;
            }
            localVersionLegendBar.style.display = 'flex';
            const selectedVer = versionSelect.value || 'all';
            localVersionLegendTags.innerHTML = list.map(v => {
                const verStr = v.appVersion || '-';
                const cls = getLocalVersionBadgeClass(verStr);
                const isActive = selectedVer === verStr ? 'active' : '';
                const label = verStr === '-' ? '未知版本' : `v${verStr}`;
                return `
                    <button type="button" class="dau-version-legend-tag ${cls} ${isActive}" data-version="${escapeHtml(verStr)}" title="点击筛选 ${escapeHtml(label)}">
                        <span>${escapeHtml(label)}</span>
                        <strong>${v.activeUsers}人</strong>
                    </button>
                `;
            }).join('');

            localVersionLegendTags.querySelectorAll('.dau-version-legend-tag').forEach(btn => {
                btn.addEventListener('click', () => {
                    const ver = btn.getAttribute('data-version');
                    versionSelect.value = (versionSelect.value === ver) ? 'all' : ver;
                    currentPage = 1;
                    loadLocalDashboard();
                });
            });
        }

        function getOssConfig() {
            try {
                const raw = localStorage.getItem('oss_tool_config');
                if (!raw) return null;
                const cfg = JSON.parse(raw);
                if (!cfg.accessKeyId || !cfg.accessKeySecret || !cfg.endpoint || !cfg.bucket) return null;
                return cfg;
            } catch (_) {
                return null;
            }
        }

        async function checkLocalServerHealth() {
            if (window.location.protocol === 'file:') {
                return { ok: false, reason: '当前是 file:// 打开，请使用 npm run dev 通过 http://localhost:3000 访问后再开启本地库模式' };
            }
            try {
                const resp = await fetch('/api/health', { cache: 'no-store' });
                if (!resp.ok) {
                    return { ok: false, reason: '本地 SQLite 服务未响应，请先运行 npm run dev 启动服务' };
                }
                const data = await resp.json();
                if (data && data.ok) return { ok: true, data };
                return { ok: false, reason: '本地 SQLite 服务状态异常' };
            } catch (_) {
                return { ok: false, reason: '未检测到本地 SQLite 服务，请在项目根目录运行 npm run dev' };
            }
        }

        // ==========================================
        // Friendly Period Builder & UI Controls
        // ==========================================
        function setDauDay(dateStr) {
            const today = getTodayStr();
            const d = dateStr || today;
            const prev = shiftDate(d, -1);
            currentRange = {
                startDate: d,
                endDate: d,
                prevStartDate: prev,
                prevEndDate: prev,
                trendStartDate: shiftDate(d, -13),
                trendEndDate: d,
                title: d === today ? '今日日活 (DAU)' : (d === shiftDate(today, -1) ? '昨日日活 (DAU)' : `${d} 日活 (DAU)`),
                compareLabel: '较前一日',
                daysCount: 1
            };
            if (d === today) currentSubPreset = 'today';
            else if (d === shiftDate(today, -1)) currentSubPreset = 'yesterday';
            else if (d === shiftDate(today, -2)) currentSubPreset = 'dayBefore';
            else currentSubPreset = 'pick';

            singleDateInput.value = d;
            renderPeriodControls();
        }

        function setWauByPreset(preset, anchorDate) {
            const today = getTodayStr();
            currentSubPreset = preset;

            if (preset === 'rolling7') {
                const end = anchorDate || today;
                const start = shiftDate(end, -6);
                const prevEnd = shiftDate(start, -1);
                const prevStart = shiftDate(prevEnd, -6);
                currentRange = {
                    startDate: start,
                    endDate: end,
                    prevStartDate: prevStart,
                    prevEndDate: prevEnd,
                    trendStartDate: shiftDate(end, -55),
                    trendEndDate: end,
                    title: '近 7 天周活 (滚动 WAU)',
                    compareLabel: '较前 7 天',
                    daysCount: 7
                };
            } else {
                const refDate = anchorDate || (preset === 'lastWeek' ? shiftDate(today, -7) : today);
                const wk = getWeekRangeContaining(refDate);
                const todayWk = getWeekRangeContaining(today);
                const lastWk = getWeekRangeContaining(shiftDate(today, -7));
                const prevStart = shiftDate(wk.start, -7);
                const prevEnd = shiftDate(wk.end, -7);

                let title = `自然周活 (${formatShortMD(wk.start)}~${formatShortMD(wk.end)})`;
                if (wk.start === todayWk.start) {
                    title = '本周周活 (自然周 WAU)';
                    currentSubPreset = 'thisWeek';
                } else if (wk.start === lastWk.start) {
                    title = '上周周活 (自然周 WAU)';
                    currentSubPreset = 'lastWeek';
                } else {
                    currentSubPreset = 'pickWeek';
                }

                currentRange = {
                    startDate: wk.start,
                    endDate: wk.end,
                    prevStartDate: prevStart,
                    prevEndDate: prevEnd,
                    trendStartDate: shiftDate(wk.end, -55),
                    trendEndDate: wk.end,
                    title,
                    compareLabel: '较上一周',
                    daysCount: 7
                };
            }
            renderPeriodControls();
        }

        function setMauByPreset(preset, ymOrDate) {
            const today = getTodayStr();
            const todayYm = today.slice(0, 7);
            const lastYm = shiftMonth(todayYm, -1);
            currentSubPreset = preset;

            if (preset === 'rolling30') {
                const end = today;
                const start = shiftDate(end, -29);
                const prevEnd = shiftDate(start, -1);
                const prevStart = shiftDate(prevEnd, -29);
                const trendStartYm = shiftMonth(todayYm, -5);
                currentRange = {
                    startDate: start,
                    endDate: end,
                    prevStartDate: prevStart,
                    prevEndDate: prevEnd,
                    trendStartDate: `${trendStartYm}-01`,
                    trendEndDate: end,
                    title: '近 30 天月活 (滚动 MAU)',
                    compareLabel: '较前 30 天',
                    daysCount: 30
                };
                monthInput.value = todayYm;
            } else {
                const targetYm = ymOrDate
                    ? String(ymOrDate).slice(0, 7)
                    : (preset === 'lastMonth' ? lastYm : todayYm);
                const mRange = getMonthRange(targetYm);
                const prevMRange = getMonthRange(shiftMonth(targetYm, -1));
                const trendStartYm = shiftMonth(targetYm, -5);

                let title = `${mRange.label} 月活 (MAU)`;
                if (targetYm === todayYm) {
                    title = `本月月活 (${mRange.label} · MAU)`;
                    currentSubPreset = 'thisMonth';
                } else if (targetYm === lastYm) {
                    title = `上月月活 (${mRange.label} · MAU)`;
                    currentSubPreset = 'lastMonth';
                } else {
                    currentSubPreset = 'pickMonth';
                }

                currentRange = {
                    startDate: mRange.start,
                    endDate: mRange.end,
                    prevStartDate: prevMRange.start,
                    prevEndDate: prevMRange.end,
                    trendStartDate: `${trendStartYm}-01`,
                    trendEndDate: mRange.end,
                    title,
                    compareLabel: '较上个月',
                    daysCount: diffDaysInclusive(mRange.start, mRange.end)
                };
                monthInput.value = targetYm;
            }
            renderPeriodControls();
        }

        function setCustomRange(start, end) {
            const today = getTodayStr();
            const s = start || shiftDate(today, -13);
            const e = end || today;
            const days = diffDaysInclusive(s, e);
            const prevEnd = shiftDate(s, -1);
            const prevStart = shiftDate(prevEnd, -(days - 1));
            currentRange = {
                startDate: s,
                endDate: e,
                prevStartDate: prevStart,
                prevEndDate: prevEnd,
                trendStartDate: s,
                trendEndDate: e,
                title: `自定义区间活跃 (共 ${days} 天)`,
                compareLabel: `较前 ${days} 天`,
                daysCount: days
            };
            startDateInput.value = s;
            endDateInput.value = e;
            renderPeriodControls();
        }

        function renderPeriodControls() {
            // 1. Render quick pills for current mode
            let pills = [];
            if (currentPeriodMode === 'dau') {
                pills = [
                    { key: 'today', label: '今天' },
                    { key: 'yesterday', label: '昨天' },
                    { key: 'dayBefore', label: '前天' }
                ];
            } else if (currentPeriodMode === 'wau') {
                pills = [
                    { key: 'thisWeek', label: '本周 (自然周)' },
                    { key: 'lastWeek', label: '上周' },
                    { key: 'rolling7', label: '近 7 天 (滚动)' }
                ];
            } else if (currentPeriodMode === 'mau') {
                pills = [
                    { key: 'thisMonth', label: '本月 (自然月)' },
                    { key: 'lastMonth', label: '上月' },
                    { key: 'rolling30', label: '近 30 天 (滚动)' }
                ];
            }

            if (pills.length > 0) {
                quickPillsWrap.style.display = 'inline-flex';
                quickPillsWrap.innerHTML = pills.map(p =>
                    `<button type="button" class="local-quick-pill ${currentSubPreset === p.key ? 'active' : ''}" data-preset="${p.key}">${p.label}</button>`
                ).join('');
                quickPillsWrap.querySelectorAll('.local-quick-pill').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const preset = btn.getAttribute('data-preset');
                        const today = getTodayStr();
                        if (currentPeriodMode === 'dau') {
                            if (preset === 'today') setDauDay(today);
                            else if (preset === 'yesterday') setDauDay(shiftDate(today, -1));
                            else if (preset === 'dayBefore') setDauDay(shiftDate(today, -2));
                        } else if (currentPeriodMode === 'wau') {
                            setWauByPreset(preset);
                        } else if (currentPeriodMode === 'mau') {
                            setMauByPreset(preset);
                        }
                        currentPage = 1;
                        loadLocalDashboard();
                    });
                });
            } else {
                quickPillsWrap.style.display = 'none';
                quickPillsWrap.innerHTML = '';
            }

            // 2. Toggle stepper / inputs per mode
            if (currentPeriodMode === 'custom') {
                periodStepperWrap.style.display = 'none';
                customRangeWrap.style.display = 'flex';
            } else {
                periodStepperWrap.style.display = 'inline-flex';
                customRangeWrap.style.display = 'none';
                singleDateInput.style.display = currentPeriodMode === 'dau' ? 'inline-block' : 'none';
                weekLabelEl.style.display = currentPeriodMode === 'wau' ? 'inline-flex' : 'none';
                monthInput.style.display = currentPeriodMode === 'mau' ? 'inline-block' : 'none';

                if (currentPeriodMode === 'dau') {
                    prevPeriodBtn.textContent = '‹ 前一天';
                    nextPeriodBtn.textContent = '后一天 ›';
                } else if (currentPeriodMode === 'wau') {
                    prevPeriodBtn.textContent = '‹ 上一周';
                    nextPeriodBtn.textContent = '下一周 ›';
                    weekLabelEl.textContent = `${currentRange.startDate} ~ ${currentRange.endDate}`;
                } else if (currentPeriodMode === 'mau') {
                    prevPeriodBtn.textContent = '‹ 上个月';
                    nextPeriodBtn.textContent = '下个月 ›';
                }
            }

            // 3. Clear scope badge
            if (currentPeriodMode === 'dau') {
                scopeBadgeEl.textContent = `当前统计：${currentRange.startDate}（单日去重）`;
            } else {
                scopeBadgeEl.textContent = `当前统计：${currentRange.startDate} 至 ${currentRange.endDate}（共 ${currentRange.daysCount} 天，按账号去重）`;
            }
        }

        function switchPeriodMode(mode) {
            currentPeriodMode = mode;
            periodTabs.forEach(t => {
                t.classList.toggle('active', t.getAttribute('data-mode') === mode);
            });
            const today = getTodayStr();
            if (mode === 'dau') {
                setDauDay((legacyDateInput && legacyDateInput.value) || today);
            } else if (mode === 'wau') {
                setWauByPreset('thisWeek');
            } else if (mode === 'mau') {
                setMauByPreset('thisMonth');
            } else {
                setCustomRange(shiftDate(today, -13), today);
            }
            currentPage = 1;
            loadLocalDashboard();
        }

        async function copyTextSafe(text) {
            const val = String(text || '');
            if (!val) return false;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(val);
                    return true;
                }
            } catch (_) { }
            try {
                const ta = document.createElement('textarea');
                ta.value = val;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand('copy');
                document.body.removeChild(ta);
                return ok;
            } catch (_) {
                return false;
            }
        }

        function openServerGuideModal(reason) {
            if (!guideModal) {
                showToast(reason || '未检测到本地 SQLite 服务，请先运行 npm run dev');
                return;
            }
            if (guideReasonEl) {
                guideReasonEl.textContent = reason || '未检测到本地 SQLite 服务，请先在终端启动服务后再开启';
            }
            const targetUrl = (window.location.protocol === 'http:' || window.location.protocol === 'https:')
                ? `${window.location.origin}/src/pages/Home/dauDetail/dauDetail.html`
                : 'http://localhost:3000';
            if (guideUrlEl) guideUrlEl.textContent = targetUrl;
            if (guideOpenLink) guideOpenLink.href = targetUrl;
            guideModal.style.display = 'flex';
        }

        function closeServerGuideModal() {
            if (guideModal) guideModal.style.display = 'none';
        }

        // ==========================================
        // Mode Entry / Exit
        // ==========================================
        async function enterLocalMode(fromInit = false) {
            const health = await checkLocalServerHealth();
            if (!health.ok) {
                toggleEl.checked = false;
                try { localStorage.setItem(STORAGE_MODE_KEY, 'false'); } catch (_) { }
                if (!fromInit) openServerGuideModal(health.reason);
                return;
            }
            closeServerGuideModal();

            isLocalMode = true;
            toggleEl.checked = true;
            try { localStorage.setItem(STORAGE_MODE_KEY, 'true'); } catch (_) { }

            if (pageSubtitleEl && !savedLegacySubtitle) {
                savedLegacySubtitle = pageSubtitleEl.textContent;
            }
            if (pageTitleEl) pageTitleEl.textContent = '活跃分析 (日活 / 周活 / 月活)';
            if (localBadgeEl) localBadgeEl.style.display = 'inline-flex';
            if (pageSubtitleEl) pageSubtitleEl.style.display = 'none';
            if (localHeaderMetaRow) localHeaderMetaRow.style.display = 'flex';
            if (localHeaderSyncActions) localHeaderSyncActions.style.display = 'flex';
            if (legacyDateFilter) legacyDateFilter.style.display = 'none';
            legacyContainer.style.display = 'none';
            localContainer.style.display = 'flex';

            if (!currentRange.startDate) {
                setDauDay((legacyDateInput && legacyDateInput.value) || getTodayStr());
            }

            updateDbMeta(health.data.dbSummary);
            const syncStatus = await refreshSyncStatus();
            await loadLocalDashboard();

            // 进入日活页 / 刷新页面 / 开启本地模式时，自动静默触发一次当天增量同步（并补齐近期断档天数）
            triggerAutoIncrementalSync(health.data.dbSummary, syncStatus && syncStatus.job);
            startAutoSyncSchedule();
        }

        function exitLocalMode() {
            isLocalMode = false;
            toggleEl.checked = false;
            try { localStorage.setItem(STORAGE_MODE_KEY, 'false'); } catch (_) { }

            if (syncPollTimer) {
                clearInterval(syncPollTimer);
                syncPollTimer = null;
            }
            if (autoSyncTimer) {
                clearInterval(autoSyncTimer);
                autoSyncTimer = null;
            }
            if (pageTitleEl) pageTitleEl.textContent = '单日日活详细数据列表';
            if (pageSubtitleEl) {
                pageSubtitleEl.style.display = '';
                if (savedLegacySubtitle) pageSubtitleEl.textContent = savedLegacySubtitle;
            }
            if (localHeaderMetaRow) localHeaderMetaRow.style.display = 'none';
            if (localHeaderSyncActions) localHeaderSyncActions.style.display = 'none';
            if (localBadgeEl) localBadgeEl.style.display = 'none';
            if (legacyDateFilter) legacyDateFilter.style.display = 'flex';
            localContainer.style.display = 'none';
            legacyContainer.style.display = 'flex';
            window.dispatchEvent(new Event('resize'));
        }

        function updateDbMeta(summary) {
            if (!dbMetaText || !summary) return;
            if (!summary.totalRecords) {
                dbMetaText.textContent = `本地库：暂无数据 · 文件大小 ${formatBytes(summary.fileSizeBytes)}`;
                return;
            }
            const rangeText = summary.minDate && summary.maxDate ? `${summary.minDate} ~ ${summary.maxDate}` : '-';
            dbMetaText.textContent = `本地库 ${summary.activeDays} 天 (${rangeText}) · ${summary.uniqueUsers} 用户 · ${summary.totalRecords} 条 · ${formatBytes(summary.fileSizeBytes)} · 每10分钟自动增量同步`;
        }

        function updateFilterDropdowns(options) {
            if (!options) return;
            const prevSchool = schoolSelect.value || 'all';
            const prevVersion = versionSelect.value || 'all';
            const prevCard = cardSelect.value || 'all';

            let sHtml = '<option value="all">全部学校</option>';
            (options.schools || []).forEach(s => {
                sHtml += `<option value="${escapeHtml(s.schoolId)}">${escapeHtml(s.schoolName)} (${s.activeUsers}人)</option>`;
            });
            schoolSelect.innerHTML = sHtml;
            if (Array.from(schoolSelect.options).some(o => o.value === prevSchool)) schoolSelect.value = prevSchool;

            let vHtml = '<option value="all">全部版本</option>';
            (options.versions || []).forEach(v => {
                const label = v.appVersion === '-' ? `未知版本 (${v.activeUsers}人)` : `v${v.appVersion} (${v.activeUsers}人)`;
                vHtml += `<option value="${escapeHtml(v.appVersion)}">${escapeHtml(label)}</option>`;
            });
            versionSelect.innerHTML = vHtml;
            if (Array.from(versionSelect.options).some(o => o.value === prevVersion)) versionSelect.value = prevVersion;

            let cHtml = '<option value="all">全部卡类型</option>';
            (options.cards || []).forEach(c => {
                const label = c.serviceName === '-' ? `未标注卡类型 (${c.activeUsers}人)` : `${c.serviceName} (${c.activeUsers}人)`;
                cHtml += `<option value="${escapeHtml(c.serviceName)}">${escapeHtml(label)}</option>`;
            });
            cardSelect.innerHTML = cHtml;
            if (Array.from(cardSelect.options).some(o => o.value === prevCard)) cardSelect.value = prevCard;
        }

        function hasActiveDimFilter() {
            return schoolSelect.value !== 'all' || versionSelect.value !== 'all' || cardSelect.value !== 'all' || selectedTimeSlot !== null || (searchInput.value || '').trim() !== '';
        }

        // ==========================================
        // Data Loading & Rendering
        // ==========================================
        async function loadLocalDashboard() {
            if (!isLocalMode) return;
            const params = new URLSearchParams({
                mode: currentPeriodMode,
                startDate: currentRange.startDate,
                endDate: currentRange.endDate,
                trendStartDate: currentRange.trendStartDate,
                trendEndDate: currentRange.trendEndDate,
                prevStartDate: currentRange.prevStartDate,
                prevEndDate: currentRange.prevEndDate,
                schoolId: schoolSelect.value || 'all',
                version: versionSelect.value || 'all',
                serviceName: cardSelect.value || 'all'
            });

            try {
                const resp = await fetch(`/api/metrics/overview?${params.toString()}`, { cache: 'no-store' });
                const json = await resp.json();
                if (!json.ok) {
                    showToast(json.error || '查询失败');
                    return;
                }

                updateDbMeta(json.dbSummary);
                lastOverviewData = json.data;

                const isDbEmpty = !json.dbSummary || json.dbSummary.totalRecords === 0;
                emptyGuide.style.display = isDbEmpty ? 'flex' : 'none';

                renderKpis(json.data);
                updateFilterDropdowns(json.data.filterOptions);
                renderLocalVersionLegend(json.data.filterOptions && json.data.filterOptions.versions);
                renderChart(json.data);

                resetFilterBtn.style.display = hasActiveDimFilter() ? 'inline-flex' : 'none';
                await loadLocalUsers();
            } catch (err) {
                console.error('loadLocalDashboard error:', err);
                showToast('读取本地数据库失败，请确认本地服务正常运行');
            }
        }

        function renderKpis(data) {
            const k = data.kpis || {};
            const active = k.activeUsers || 0;

            // Card 1: Clear Primary Metric + Period-over-Period Delta
            kpiRangeLabel.textContent = currentRange.title;
            kpiRangeUsers.textContent = active;
            if (k.prevActiveUsers !== null && k.prevActiveUsers !== undefined) {
                kpiDeltaBadge.style.display = 'inline-flex';
                const d = k.delta || 0;
                const pctText = k.deltaPct !== null && k.deltaPct !== undefined ? ` (${d > 0 ? '+' : ''}${k.deltaPct}%)` : '';
                if (d > 0) {
                    kpiDeltaBadge.className = 'kpi-delta up';
                    kpiDeltaBadge.textContent = `${currentRange.compareLabel} ↑ +${d}${pctText}`;
                } else if (d < 0) {
                    kpiDeltaBadge.className = 'kpi-delta down';
                    kpiDeltaBadge.textContent = `${currentRange.compareLabel} ↓ ${d}${pctText}`;
                } else {
                    kpiDeltaBadge.className = 'kpi-delta flat';
                    kpiDeltaBadge.textContent = `${currentRange.compareLabel} 持平`;
                }
            } else {
                kpiDeltaBadge.style.display = 'none';
            }

            if (currentPeriodMode === 'dau') {
                kpiRangeSub.textContent = `统计日期：${currentRange.startDate}（按账号去重）`;
            } else {
                kpiRangeSub.textContent = `统计范围：${currentRange.startDate} ~ ${currentRange.endDate} · 有数据 ${k.coveredDays || 0} 天`;
            }

            // Card 2: DAU mode shows WAU/MAU snapshot; WAU/MAU/Custom shows Avg DAU & Avg Days
            if (currentPeriodMode === 'dau') {
                kpiSecondLabel.textContent = '近 7 天周活 / 近 30 天月活';
                kpiSecondValue.innerHTML = `<span>WAU <strong>${k.wau || 0}</strong></span><span class="triple-sep">/</span><span>MAU <strong>${k.mau || 0}</strong></span>`;
                kpiStickinessSub.textContent = `当日 DAU/MAU 黏性比：${k.stickiness || 0}%`;
            } else {
                const avgDays = active > 0 ? (k.totalCheckins / active).toFixed(1) : '0';
                kpiSecondLabel.textContent = '日均活跃 (Avg DAU) / 人均天数';
                kpiSecondValue.innerHTML = `<span><strong>${k.avgDau || 0}</strong> 人/天</span><span class="triple-sep">·</span><span><strong>${avgDays}</strong> 天/人</span>`;
                kpiStickinessSub.textContent = `累计活跃 ${k.totalCheckins || 0} 人次 · 周期黏性比 ${k.periodStickiness || 0}%`;
            }

            // Card 3: New vs Returning Users
            const newU = k.newUsers || 0;
            const retU = k.returningUsers || 0;
            const newPct = active > 0 ? ((newU / active) * 100).toFixed(1) : '0';
            const retPct = active > 0 ? ((retU / active) * 100).toFixed(1) : '0';
            kpiNewUsers.textContent = newU;
            kpiReturningUsers.textContent = retU;
            kpiNewUsersSub.textContent = `首次活跃占 ${newPct}% · 老用户回访占 ${retPct}%`;

            // Card 4: Schools & Peak Day
            kpiSchoolCount.textContent = k.schoolCount || 0;
            if (currentPeriodMode === 'dau') {
                kpiPeakWrap.innerHTML = `共 <strong>${active}</strong> 人`;
                kpiSchoolSub.textContent = `当日共有 ${k.schoolCount || 0} 所学校产生学习活跃`;
            } else if (k.peakDate) {
                kpiPeakWrap.innerHTML = `峰值 <strong>${k.peakUsers}</strong> 人`;
                kpiSchoolSub.textContent = `本周期最高峰日：${k.peakDate}（${k.peakUsers} 人）`;
            } else {
                kpiPeakWrap.innerHTML = `峰值 <strong>0</strong> 人`;
                kpiSchoolSub.textContent = '当前周期暂无活跃记录';
            }
        }

        function renderChart(data) {
            if (!mainChartDom || typeof echarts === 'undefined' || !data) return;
            const theme = window.ThemeManager ? window.ThemeManager.getTheme() : 'dark';
            const colors = window.ThemeManager ? window.ThemeManager.getChartTheme(theme) : {};
            const isDark = theme === 'dark';

            // 仅在首次初始化或主题切换时重建 ECharts 实例；常规数据更新直接复用实例平滑过渡，避免闪动重绘
            const needReinit = !mainChart || mainChart.isDisposed() || mainChartTheme !== theme;
            if (needReinit) {
                if (mainChart && !mainChart.isDisposed()) {
                    mainChart.dispose();
                }
                mainChart = echarts.init(mainChartDom, isDark ? 'dark' : null);
                mainChartTheme = theme;
                lastChartSignature = '';
            } else {
                mainChart.off('click');
            }

            // 如果当前展示的图表数据与上次完全一致（例如后台同步了今天，但当前看的是昨天），跳过重复渲染
            const sigPayload = currentChartTab === 'school'
                ? { tab: 'school', theme, sel: schoolSelect.value, data: data.schoolBreakdown }
                : currentChartTab === 'timeline'
                    ? { tab: 'timeline', theme, sel: selectedTimeSlot, data: data.timelineBreakdown }
                    : currentChartTab === 'trend'
                        ? { tab: 'trend', theme, mode: currentPeriodMode, s: currentRange.startDate, e: currentRange.endDate, data: data.trend }
                        : { tab: 'freq', theme, data: data.frequencyBreakdown };
            const nextSignature = JSON.stringify(sigPayload);
            const isSameData = !needReinit && nextSignature === lastChartSignature;
            lastChartSignature = nextSignature;

            let option = null;

            if (currentChartTab === 'trend') {
                const trend = data.trend || [];
                const labels = trend.map(t => t.shortLabel || t.bucket);
                const modeTitle = currentPeriodMode === 'wau' ? '周活人数' : (currentPeriodMode === 'mau' ? '月活人数' : '日活人数');
                const trendDesc = currentPeriodMode === 'dau'
                    ? '近 14 天每日日活趋势（橙色为当前选中日期，点击任意一天可快速切换）'
                    : (currentPeriodMode === 'wau'
                        ? '近 8 周自然周周活对比（橙色为当前选中周，点击任意一周可查看该周详情）'
                        : (currentPeriodMode === 'mau'
                            ? '近 6 个月自然月月活对比（橙色为当前选中月，点击任意月份可查看该月详情）'
                            : '自定义区间内每日活跃人数变化（点击某一天可下钻）'));
                chartSubtitle.textContent = trendDesc;

                const isBar = currentPeriodMode === 'wau' || currentPeriodMode === 'mau';
                const seriesData = trend.map(t => {
                    const isFocused = (t.startDate === currentRange.startDate && t.endDate === currentRange.endDate)
                        || (currentPeriodMode === 'dau' && t.bucket === currentRange.startDate);
                    return {
                        value: t.activeUsers,
                        raw: t,
                        itemStyle: isFocused ? {
                            color: '#f59e0b',
                            borderRadius: isBar ? [5, 5, 0, 0] : 0
                        } : {
                            color: '#10b981',
                            borderRadius: isBar ? [5, 5, 0, 0] : 0
                        },
                        symbolSize: isFocused ? 11 : 7
                    };
                });

                option = {
                    backgroundColor: 'transparent',
                    tooltip: {
                        trigger: 'axis',
                        formatter: (params) => {
                            const p = params[0];
                            if (!p || !p.data || !p.data.raw) return '';
                            const r = p.data.raw;
                            return `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(r.label)}</div>
                                    <div>${modeTitle}（去重）：<strong style="color:#10b981;">${r.activeUsers}</strong> 人</div>
                                    <div>累计活跃人次：${r.checkins} 次</div>
                                    <div style="font-size:11px;color:#94a3b8;margin-top:4px;">💡 点击可切换到该周期查看详情</div>`;
                        }
                    },
                    grid: { top: 36, left: 50, right: 24, bottom: 32 },
                    xAxis: {
                        type: 'category',
                        data: labels,
                        axisLine: { lineStyle: { color: colors.borderColor || '#334155' } },
                        axisLabel: { color: colors.textColor || '#94a3b8', fontSize: 11 }
                    },
                    yAxis: {
                        type: 'value',
                        minInterval: 1,
                        splitLine: { lineStyle: { color: colors.gridColor || 'rgba(148,163,184,0.15)' } },
                        axisLabel: { color: colors.textColor || '#94a3b8', fontSize: 11 }
                    },
                    series: [{
                        name: modeTitle,
                        type: isBar ? 'bar' : 'line',
                        smooth: !isBar,
                        barMaxWidth: 46,
                        lineStyle: { width: 3, color: '#10b981' },
                        areaStyle: isBar ? undefined : {
                            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                                { offset: 0, color: 'rgba(16, 185, 129, 0.32)' },
                                { offset: 1, color: 'rgba(16, 185, 129, 0.02)' }
                            ])
                        },
                        label: {
                            show: trend.length <= 31,
                            position: 'top',
                            formatter: '{c} 人',
                            color: isDark ? '#34d399' : '#059669',
                            fontWeight: 'bold',
                            fontSize: 11
                        },
                        data: seriesData
                    }]
                };

                mainChart.on('click', (params) => {
                    const raw = params && params.data && params.data.raw;
                    if (!raw || !raw.startDate) return;
                    if (currentPeriodMode === 'dau') {
                        setDauDay(raw.startDate);
                    } else if (currentPeriodMode === 'wau') {
                        setWauByPreset('pickWeek', raw.startDate);
                    } else if (currentPeriodMode === 'mau') {
                        setMauByPreset('pickMonth', raw.bucket);
                    } else {
                        setDauDay(raw.startDate);
                        currentPeriodMode = 'dau';
                        periodTabs.forEach(t => t.classList.toggle('active', t.getAttribute('data-mode') === 'dau'));
                    }
                    currentPage = 1;
                    loadLocalDashboard();
                });
            } else if (currentChartTab === 'school') {
                const schools = data.schoolBreakdown || [];
                const selectedSchool = schoolSelect.value || 'all';
                const needZoom = schools.length > 15;
                chartSubtitle.textContent = `${currentRange.title} · 全部学校去重活跃人数（共 ${schools.length} 所，点击柱条可筛选该学校${needZoom ? '，支持滑块/滚轮缩放' : ''}）`;
                option = {
                    backgroundColor: 'transparent',
                    tooltip: {
                        trigger: 'axis',
                        axisPointer: { type: 'shadow' },
                        formatter: (params) => {
                            const p = params[0];
                            if (!p || !p.data) return '';
                            const item = p.data.raw;
                            return `<div style="font-weight:600;margin-bottom:4px;">${escapeHtml(item.schoolName)} (${escapeHtml(item.schoolId)})</div>
                                    <div>去重活跃人数：<strong style="color:#06b6d4;">${item.activeUsers}</strong> 人</div>
                                    <div>累计活跃人次：${item.checkins} 次</div>`;
                        }
                    },
                    grid: { top: 36, left: 50, right: 24, bottom: needZoom ? 88 : (schools.length > 8 ? 60 : 32) },
                    dataZoom: needZoom ? [
                        {
                            type: 'slider',
                            show: true,
                            xAxisIndex: 0,
                            start: 0,
                            end: 100,
                            height: 18,
                            bottom: 6,
                            borderColor: isDark ? '#334155' : '#cbd5e1',
                            fillerColor: 'rgba(6, 182, 212, 0.22)'
                        },
                        { type: 'inside', xAxisIndex: 0 }
                    ] : undefined,
                    xAxis: {
                        type: 'category',
                        data: schools.map(s => s.schoolName),
                        axisLabel: {
                            color: colors.textColor || '#94a3b8',
                            interval: 0,
                            rotate: schools.length > 8 ? 28 : 0,
                            fontSize: 11
                        }
                    },
                    yAxis: {
                        type: 'value',
                        minInterval: 1,
                        splitLine: { lineStyle: { color: colors.gridColor || 'rgba(148,163,184,0.15)' } },
                        axisLabel: { color: colors.textColor || '#94a3b8', fontSize: 11 }
                    },
                    series: [{
                        name: '去重活跃人数',
                        type: 'bar',
                        barMaxWidth: 40,
                        label: {
                            show: true,
                            position: 'top',
                            formatter: '{c} 人',
                            color: isDark ? '#38bdf8' : '#0284c7',
                            fontWeight: 'bold',
                            fontSize: 11
                        },
                        data: schools.map(s => {
                            const isSelected = selectedSchool !== 'all' && (s.schoolId === selectedSchool || s.schoolName === selectedSchool);
                            return {
                                value: s.activeUsers,
                                raw: s,
                                itemStyle: {
                                    color: isSelected
                                        ? new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                                            { offset: 0, color: '#f59e0b' },
                                            { offset: 1, color: '#fbbf24' }
                                        ])
                                        : new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                                            { offset: 0, color: '#06b6d4' },
                                            { offset: 1, color: '#2563eb' }
                                        ]),
                                    borderRadius: [5, 5, 0, 0]
                                }
                            };
                        })
                    }]
                };

                mainChart.on('click', (params) => {
                    const item = params && params.data && params.data.raw;
                    if (!item) return;
                    schoolSelect.value = (schoolSelect.value === item.schoolId) ? 'all' : item.schoolId;
                    currentPage = 1;
                    loadLocalDashboard();
                });
            } else if (currentChartTab === 'timeline') {
                const rawSlots = data.timelineBreakdown || [];
                const counts = new Array(48).fill(0);
                rawSlots.forEach(item => {
                    if (item.timeSlot >= 0 && item.timeSlot < 48) {
                        counts[item.timeSlot] = Number(item.activeUsers || 0);
                    }
                });

                let peakSlot = 0;
                let peakCount = 0;
                counts.forEach((cnt, idx) => {
                    if (cnt > peakCount) {
                        peakCount = cnt;
                        peakSlot = idx;
                    }
                });

                const slotLabels = Array.from({ length: 48 }, (_, i) => {
                    const h = Math.floor(i / 2);
                    const m = (i % 2) * 30;
                    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
                });

                const peakInfo = peakCount > 0 ? `峰值时段 ${formatTimeSlotRange(peakSlot)} (${peakCount} 人)` : '暂无活跃数据';
                const slotFilterHint = selectedTimeSlot !== null ? ` · 已筛选时段 ${formatTimeSlotRange(selectedTimeSlot)}` : ' · 点击数据点可筛选时段';
                chartSubtitle.textContent = `${currentRange.title} · 24h 分时段活跃趋势 (${peakInfo}${slotFilterHint})`;

                option = {
                    backgroundColor: 'transparent',
                    tooltip: {
                        trigger: 'axis',
                        formatter: (params) => {
                            const p = params && params[0];
                            if (!p) return '';
                            const slot = p.dataIndex;
                            return `<strong>${formatTimeSlotRange(slot)}</strong><br/>去重活跃人数：<b>${p.value}</b> 人`;
                        }
                    },
                    grid: { top: 40, left: 48, right: 24, bottom: 32 },
                    xAxis: {
                        type: 'category',
                        boundaryGap: false,
                        data: slotLabels,
                        axisLabel: {
                            color: colors.textColor || '#94a3b8',
                            interval: 1,
                            rotate: 35,
                            fontSize: 11
                        }
                    },
                    yAxis: {
                        type: 'value',
                        minInterval: 1,
                        splitLine: { lineStyle: { color: colors.gridColor || 'rgba(148,163,184,0.15)' } },
                        axisLabel: { color: colors.textColor || '#94a3b8', fontSize: 11 }
                    },
                    series: [{
                        name: '时段活跃人数',
                        type: 'line',
                        smooth: 0.3,
                        symbol: 'circle',
                        symbolSize: (val, params) => (selectedTimeSlot === params.dataIndex ? 10 : (val > 0 ? 6 : 3)),
                        lineStyle: { width: 2.5, color: '#8b5cf6' },
                        areaStyle: {
                            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                                { offset: 0, color: 'rgba(139, 92, 246, 0.35)' },
                                { offset: 1, color: 'rgba(139, 92, 246, 0.02)' }
                            ])
                        },
                        label: {
                            show: true,
                            position: 'top',
                            formatter: (p) => (p.value > 0 ? `${p.value}` : ''),
                            color: isDark ? '#c4b5fd' : '#7c3aed',
                            fontSize: 10.5
                        },
                        markPoint: peakCount > 0 ? {
                            symbolSize: 42,
                            itemStyle: { color: '#f59e0b' },
                            label: { color: '#ffffff', fontSize: 11, fontWeight: 'bold' },
                            data: [{ name: '峰值', coord: [peakSlot, peakCount], value: peakCount }]
                        } : undefined,
                        data: counts.map((cnt, slot) => ({
                            value: cnt,
                            slot,
                            itemStyle: selectedTimeSlot === slot
                                ? { color: '#f59e0b', borderColor: '#ffffff', borderWidth: 2 }
                                : { color: '#8b5cf6' }
                        }))
                    }]
                };

                mainChart.on('click', (params) => {
                    const slot = (params && params.data && params.data.slot !== undefined)
                        ? params.data.slot
                        : (typeof params.dataIndex === 'number' ? params.dataIndex : null);
                    if (slot === null || slot < 0 || slot >= 48) return;
                    selectedTimeSlot = (selectedTimeSlot === slot) ? null : slot;
                    currentPage = 1;
                    resetFilterBtn.style.display = hasActiveDimFilter() ? 'inline-flex' : 'none';
                    renderChart(data);
                    loadLocalUsers();
                });
            } else {
                const freq = data.frequencyBreakdown || [];
                chartSubtitle.textContent = `${currentRange.title} · 统计每个用户在本周期内分别活跃了多少天（衡量用户黏性）`;
                option = {
                    backgroundColor: 'transparent',
                    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
                    grid: { top: 36, left: 50, right: 24, bottom: 32 },
                    xAxis: {
                        type: 'category',
                        data: freq.map(f => f.bucket),
                        axisLabel: { color: colors.textColor || '#94a3b8', fontSize: 12 }
                    },
                    yAxis: {
                        type: 'value',
                        minInterval: 1,
                        splitLine: { lineStyle: { color: colors.gridColor || 'rgba(148,163,184,0.15)' } },
                        axisLabel: { color: colors.textColor || '#94a3b8', fontSize: 11 }
                    },
                    series: [{
                        name: '用户数',
                        type: 'bar',
                        barMaxWidth: 56,
                        itemStyle: {
                            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                                { offset: 0, color: '#a855f7' },
                                { offset: 1, color: '#6366f1' }
                            ]),
                            borderRadius: [6, 6, 0, 0]
                        },
                        label: {
                            show: true,
                            position: 'top',
                            formatter: '{c} 人',
                            color: isDark ? '#c084fc' : '#7c3aed',
                            fontWeight: 'bold',
                            fontSize: 12
                        },
                        data: freq.map(f => f.userCount)
                    }]
                };
            }

            if (!isSameData && option) {
                mainChart.setOption(option, { notMerge: true });
            }
        }

        async function loadLocalUsers() {
            if (!isLocalMode) return;
            const offset = (currentPage - 1) * pageSize;

            const params = new URLSearchParams({
                startDate: currentRange.startDate,
                endDate: currentRange.endDate,
                schoolId: schoolSelect.value || 'all',
                version: versionSelect.value || 'all',
                serviceName: cardSelect.value || 'all',
                search: (searchInput.value || '').trim(),
                sortBy,
                sortDir,
                limit: String(pageSize),
                offset: String(offset)
            });
            if (selectedTimeSlot !== null) {
                params.set('timeSlot', String(selectedTimeSlot));
            }

            const resp = await fetch(`/api/metrics/users?${params.toString()}`, { cache: 'no-store' });
            const json = await resp.json();
            if (!json.ok) return;

            const { total, items } = json.data;
            lastTotalUsers = total;
            lastLoadedUsers = items || [];
            const totalPages = Math.max(1, Math.ceil(total / pageSize));
            if (currentPage > totalPages) currentPage = totalPages;

            const slotTag = selectedTimeSlot !== null ? ` · 时段 ${formatTimeSlotRange(selectedTimeSlot)}` : '';
            tableSummary.textContent = `${currentRange.title}${slotTag} · 共 ${total} 位去重活跃用户（第 ${currentPage} / ${totalPages} 页）`;
            pageInfo.textContent = `${currentPage} / ${totalPages}`;
            prevPageBtn.disabled = currentPage <= 1;
            nextPageBtn.disabled = currentPage >= totalPages;

            if (!items || items.length === 0) {
                tableBody.innerHTML = `<tr><td colspan="14" style="text-align:center;padding:36px;color:#94a3b8;">当前周期及筛选条件下暂无活跃用户记录</td></tr>`;
                return;
            }

            tableBody.innerHTML = items.map((u, idx) => {
                const rowNum = offset + idx + 1;
                const highClass = u.activeDays >= 4 ? 'high' : '';
                const daysText = currentPeriodMode === 'dau'
                    ? '1 天'
                    : `${u.activeDays} / ${currentRange.daysCount} 天`;
                const gradeText = formatGradeLocal(u.grade);
                const verStr = (u.appVersion || '-').trim() || '-';
                const verBadgeCls = getLocalVersionBadgeClass(verStr);
                const hasLocation = u.latitude !== null && u.latitude !== undefined && u.longitude !== null && u.longitude !== undefined && !isNaN(Number(u.latitude)) && !isNaN(Number(u.longitude));
                const deviceTitle = (u.deviceName || '-') + (u.deviceId && u.deviceId !== '-' ? `\n设备ID: ${u.deviceId}` : '');

                return `
                    <tr data-local-idx="${idx}" style="cursor: pointer;">
                        <td style="text-align:center;">${rowNum}</td>
                        <td><code>${escapeHtml(u.loginName)}</code></td>
                        <td><strong>${escapeHtml(u.nickName)}</strong></td>
                        <td>${escapeHtml(u.schoolName)}</td>
                        <td>${escapeHtml(u.teacherName)}</td>
                        <td style="text-align:center;">${escapeHtml(gradeText)}</td>
                        <td style="text-align:center;">${escapeHtml(u.serviceName)}</td>
                        <td style="text-align:center;">
                            <span class="dau-version-badge ${verBadgeCls}" data-version="${escapeHtml(verStr)}" title="版本号: ${escapeHtml(verStr)} (点击快捷筛选)">${escapeHtml(verStr)}</span>
                        </td>
                        <td class="dau-device-cell" title="${escapeHtml(deviceTitle)}">${escapeHtml(u.deviceName || '-')}</td>
                        <td style="text-align:center;"><span class="dau-os-badge">${escapeHtml(u.phonePlatform || '-')}</span></td>
                        <td style="text-align:center;" title="首次活跃日：${escapeHtml(u.firstActiveDate || '-')}">
                            <span class="active-days-pill ${highClass}">${daysText}</span>
                        </td>
                        <td style="text-align:center;"><span class="dau-time-badge">${escapeHtml(formatDateTime(u.lastActiveAt))}</span></td>
                        <td style="text-align:center;">
                            ${hasLocation ? `
                                <button type="button" class="dau-loc-tag-btn" data-local-action="locateMap" data-local-idx="${idx}" title="点击在地图上查看位置：${Number(u.latitude).toFixed(6)}, ${Number(u.longitude).toFixed(6)}">
                                    <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
                                        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
                                    </svg>
                                    <span>定位</span>
                                </button>
                            ` : '<span style="color: #94a3b8; font-size: 13px;">-</span>'}
                        </td>
                        <td style="text-align:center;">
                            <div class="dau-actions-cell">
                                <button type="button" class="dau-detail-btn" data-local-action="viewDetail" data-local-idx="${idx}" title="点击查看用户详细档案">详情</button>
                                <button type="button" class="dau-action-btn local-investigate-btn" data-local-action="investigate" data-account="${escapeHtml(u.loginName)}" data-date="${escapeHtml(u.rangeLastDate || currentRange.endDate)}" title="前往排查单用户日志">排查 →</button>
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');

            tableBody.querySelectorAll('.dau-version-badge').forEach(badge => {
                badge.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const ver = badge.getAttribute('data-version');
                    if (!ver) return;
                    versionSelect.value = (versionSelect.value === ver) ? 'all' : ver;
                    currentPage = 1;
                    loadLocalDashboard();
                });
            });

            tableBody.querySelectorAll('button[data-local-action="locateMap"]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const idx = Number(btn.getAttribute('data-local-idx'));
                    const u = lastLoadedUsers[idx];
                    if (u && u.latitude != null && u.longitude != null && window.MapHelper) {
                        window.MapHelper.openSingleStudentMap({
                            studentName: u.nickName || u.loginName || '学生',
                            loginName: u.loginName || '-',
                            schoolName: u.schoolName || '-',
                            latitude: Number(u.latitude),
                            longitude: Number(u.longitude),
                            updateTime: u.lastActiveAt || '-'
                        });
                    }
                });
            });

            tableBody.querySelectorAll('button[data-local-action="viewDetail"]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const idx = Number(btn.getAttribute('data-local-idx'));
                    const u = lastLoadedUsers[idx];
                    if (u && typeof window.openDauUserInfoModal === 'function') {
                        window.openDauUserInfoModal(toModalUserItem(u));
                    }
                });
            });

            tableBody.querySelectorAll('.local-investigate-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const acc = btn.getAttribute('data-account');
                    const dt = btn.getAttribute('data-date');
                    if (dt && legacyDateInput) legacyDateInput.value = dt;
                    if (typeof window.navigateToSingleQueryFromDau === 'function') {
                        window.navigateToSingleQueryFromDau(acc);
                    }
                });
            });

            tableBody.querySelectorAll('tr[data-local-idx]').forEach(tr => {
                tr.addEventListener('click', () => {
                    const idx = Number(tr.getAttribute('data-local-idx'));
                    const u = lastLoadedUsers[idx];
                    if (u && typeof window.openDauUserInfoModal === 'function') {
                        window.openDauUserInfoModal(toModalUserItem(u));
                    }
                });
            });
        }

        // ==========================================
        // Sync & Cloud Backup / Restore
        // ==========================================
        async function triggerSync(startDate, endDate, force = false, options = {}) {
            const silent = Boolean(options.silent);
            const source = options.source || 'manual';
            const ossConfig = getOssConfig();
            if (!ossConfig) {
                if (!silent) showToast('请先前往「OSS 工具」配置 OSS 凭证');
                return false;
            }
            try {
                const resp = await fetch('/api/sync', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ossConfig, startDate, endDate, force, source })
                });
                const json = await resp.json();
                if (!json.ok) {
                    if (!silent) showToast(json.error || '启动同步失败');
                    return false;
                }
                currentSyncSilent = silent;
                if (!silent) {
                    showToast(json.alreadyRunning ? '当前已有同步任务在运行中...' : `开始同步 ${startDate} ~ ${endDate}...`);
                }
                startPollingSyncStatus();
                return true;
            } catch (err) {
                if (!silent) showToast('同步请求失败：' + err.message);
                return false;
            }
        }

        function triggerAutoIncrementalSync(summary, currentJob) {
            if (!isLocalMode) return;
            if (currentJob && currentJob.running) return;
            if (!getOssConfig()) return;
            // 全新空库保留空状态引导，不强行自动拉取
            if (!summary || !summary.totalRecords) return;

            const today = getTodayStr();
            let startDate = today;
            // 若距上次同步有断档（如周末未打开），自动从 maxDate 补齐到今天（最多自动回溯 14 天）
            if (summary.maxDate && summary.maxDate < today) {
                const minAutoStart = shiftDate(today, -13);
                startDate = summary.maxDate > minAutoStart ? summary.maxDate : minAutoStart;
            }
            triggerSync(startDate, today, false, { silent: true, source: 'auto-enter' });
        }

        function startAutoSyncSchedule() {
            if (autoSyncTimer) clearInterval(autoSyncTimer);
            autoSyncTimer = setInterval(async () => {
                if (!isLocalMode) return;
                if (!getOssConfig()) return;
                const status = await refreshSyncStatus();
                if (status && status.job && status.job.running) return;
                const today = getTodayStr();
                triggerSync(today, today, false, { silent: true, source: 'auto-10m' });
            }, AUTO_SYNC_INTERVAL_MS);
        }

        function renderSyncProgress(job) {
            if (!job) return;
            if (job.running) {
                syncProgressWrap.style.display = 'flex';
                const pct = job.totalDays > 0 ? Math.min(100, Math.round((job.completedDays / job.totalDays) * 100)) : 0;
                syncProgressFill.style.width = `${pct}%`;
                const dayPart = job.currentDate ? `正在同步 ${job.currentDate} (${job.currentDayDone}/${job.currentDayTotal})` : '准备中...';
                syncProgressText.textContent = `${dayPart} · 天数 ${job.completedDays}/${job.totalDays} · 新增/更新 ${job.upsertedRecords} 条 · 跳过未变更 ${job.skippedFiles} 条`;
                syncTodayBtn.disabled = true;
                syncHistoryBtn.disabled = true;
                if (localRefreshBtn) localRefreshBtn.disabled = true;
            } else {
                syncProgressWrap.style.display = 'none';
                syncTodayBtn.disabled = false;
                syncHistoryBtn.disabled = false;
                if (localRefreshBtn) localRefreshBtn.disabled = false;
            }
        }

        async function refreshSyncStatus() {
            try {
                const resp = await fetch('/api/sync/status', { cache: 'no-store' });
                const json = await resp.json();
                if (!json.ok) return null;
                updateDbMeta(json.dbSummary);
                renderSyncProgress(json.job);
                if (json.job && json.job.running && !syncPollTimer) startPollingSyncStatus();
                return json;
            } catch (_) {
                return null;
            }
        }

        function startPollingSyncStatus() {
            if (syncPollTimer) clearInterval(syncPollTimer);
            syncPollTimer = setInterval(async () => {
                const status = await refreshSyncStatus();
                if (!status || !status.job) return;
                if (!status.job.running) {
                    clearInterval(syncPollTimer);
                    syncPollTimer = null;
                    const wasSilent = currentSyncSilent;
                    currentSyncSilent = false;
                    if (status.job.error) {
                        showToast(`同步失败：${status.job.error}`);
                    } else if (!wasSilent) {
                        showToast(`同步完成：更新 ${status.job.upsertedRecords} 条，跳过未变更 ${status.job.skippedFiles} 条`);
                    } else if (status.job.upsertedRecords > 0) {
                        showToast(`已自动增量同步 ${status.job.upsertedRecords} 条最新数据`);
                    }
                    // 静默自动同步且无任何新增/变更数据时，不重复重绘图表，避免页面闪动刷新两次
                    if (!wasSilent || (status.job.upsertedRecords || 0) > 0) {
                        await loadLocalDashboard();
                    }
                }
            }, 800);
        }

        async function handleCloudBackup() {
            const ossConfig = getOssConfig();
            if (!ossConfig) {
                showToast('请先前往「OSS 工具」配置 OSS 凭证');
                return;
            }
            showToast('正在备份本地数据库到 OSS...');
            try {
                const resp = await fetch('/api/db/backup', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ossConfig })
                });
                const json = await resp.json();
                if (!json.ok) {
                    showToast(json.error || '备份失败');
                    return;
                }
                showToast(`备份成功！已上传 ${formatBytes(json.sizeBytes)} 到 OSS`);
            } catch (err) {
                showToast('备份失败：' + err.message);
            }
        }

        async function handleCloudRestore() {
            const ossConfig = getOssConfig();
            if (!ossConfig) {
                showToast('请先前往「OSS 工具」配置 OSS 凭证');
                return;
            }
            showToast('正在从 OSS 恢复本地数据库...');
            try {
                const resp = await fetch('/api/db/restore', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ossConfig })
                });
                const json = await resp.json();
                if (!json.ok) {
                    showToast(json.error || '恢复失败（请确认之前已备份过）');
                    return;
                }
                showToast(`恢复成功！已加载 ${json.dbSummary.uniqueUsers} 位用户数据`);
                currentPage = 1;
                await loadLocalDashboard();
            } catch (err) {
                showToast('恢复失败：' + err.message);
            }
        }

        // ==========================================
        // Event Bindings
        // ==========================================
        toggleEl.addEventListener('change', () => {
            if (toggleEl.checked) enterLocalMode(false);
            else exitLocalMode();
        });

        // Local Server Guide Modal Events
        if (guideCloseX) guideCloseX.addEventListener('click', closeServerGuideModal);
        if (guideCloseBtn) guideCloseBtn.addEventListener('click', closeServerGuideModal);
        if (guideModal) {
            guideModal.addEventListener('click', (e) => {
                if (e.target === guideModal) closeServerGuideModal();
            });
            guideModal.querySelectorAll('.local-guide-copy-btn').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const targetId = btn.getAttribute('data-copy-target');
                    const el = targetId ? document.getElementById(targetId) : null;
                    const text = el ? el.textContent.trim() : '';
                    const ok = await copyTextSafe(text);
                    showToast(ok ? '已复制到剪贴板' : '复制失败，请手动选中复制');
                });
            });
        }
        if (guideCopyAllBtn) {
            guideCopyAllBtn.addEventListener('click', async () => {
                const lines = [
                    `状态说明：${guideReasonEl ? guideReasonEl.textContent.trim() : ''}`,
                    `一键启动命令：${guideFullCmdEl ? guideFullCmdEl.textContent.trim() : 'cd /Users/zt/zt/web/train-report-web && npm run dev'}`,
                    `项目目录启动：${guideShortCmdEl ? guideShortCmdEl.textContent.trim() : 'npm run dev'}`,
                    `本地访问地址：${guideUrlEl ? guideUrlEl.textContent.trim() : 'http://localhost:3000'}`
                ];
                const ok = await copyTextSafe(lines.join('\n'));
                showToast(ok ? '已复制全部启动信息' : '复制失败，请手动选中复制');
            });
        }
        if (guideRetryBtn) {
            guideRetryBtn.addEventListener('click', () => {
                enterLocalMode(false);
            });
        }
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && guideModal && guideModal.style.display === 'flex') {
                closeServerGuideModal();
            }
        });

        periodTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                switchPeriodMode(tab.getAttribute('data-mode') || 'dau');
            });
        });

        singleDateInput.addEventListener('change', () => {
            if (!singleDateInput.value) return;
            setDauDay(singleDateInput.value);
            currentPage = 1;
            loadLocalDashboard();
        });

        monthInput.addEventListener('change', () => {
            if (!monthInput.value) return;
            setMauByPreset('pickMonth', monthInput.value);
            currentPage = 1;
            loadLocalDashboard();
        });

        prevPeriodBtn.addEventListener('click', () => {
            if (currentPeriodMode === 'dau') {
                setDauDay(shiftDate(currentRange.startDate, -1));
            } else if (currentPeriodMode === 'wau') {
                if (currentSubPreset === 'rolling7') {
                    setWauByPreset('rolling7', shiftDate(currentRange.endDate, -7));
                } else {
                    setWauByPreset('pickWeek', shiftDate(currentRange.startDate, -7));
                }
            } else if (currentPeriodMode === 'mau') {
                const curYm = monthInput.value || currentRange.startDate.slice(0, 7);
                setMauByPreset('pickMonth', shiftMonth(curYm, -1));
            }
            currentPage = 1;
            loadLocalDashboard();
        });

        nextPeriodBtn.addEventListener('click', () => {
            if (currentPeriodMode === 'dau') {
                setDauDay(shiftDate(currentRange.startDate, 1));
            } else if (currentPeriodMode === 'wau') {
                if (currentSubPreset === 'rolling7') {
                    setWauByPreset('rolling7', shiftDate(currentRange.endDate, 7));
                } else {
                    setWauByPreset('pickWeek', shiftDate(currentRange.startDate, 7));
                }
            } else if (currentPeriodMode === 'mau') {
                const curYm = monthInput.value || currentRange.startDate.slice(0, 7);
                setMauByPreset('pickMonth', shiftMonth(curYm, 1));
            }
            currentPage = 1;
            loadLocalDashboard();
        });

        queryBtn.addEventListener('click', () => {
            setCustomRange(startDateInput.value, endDateInput.value);
            currentPage = 1;
            loadLocalDashboard();
        });

        if (localRefreshBtn) {
            localRefreshBtn.addEventListener('click', async () => {
                const today = getTodayStr();
                const started = await triggerSync(today, today, false, { silent: false, source: 'refresh-btn' });
                if (!started) {
                    await loadLocalDashboard();
                }
            });
        }

        syncTodayBtn.addEventListener('click', () => {
            const today = getTodayStr();
            triggerSync(today, today, false, { silent: false, source: 'manual' });
        });

        function closeAllDropdowns() {
            if (syncHistoryMenu) syncHistoryMenu.style.display = 'none';
            if (cloudMenu) cloudMenu.style.display = 'none';
        }

        syncHistoryBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = syncHistoryMenu.style.display === 'flex';
            closeAllDropdowns();
            syncHistoryMenu.style.display = isOpen ? 'none' : 'flex';
        });

        cloudBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = cloudMenu.style.display === 'flex';
            closeAllDropdowns();
            cloudMenu.style.display = isOpen ? 'none' : 'flex';
        });

        document.addEventListener('click', closeAllDropdowns);

        syncHistoryMenu.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', () => {
                closeAllDropdowns();
                const days = btn.getAttribute('data-sync-days');
                const rangeMode = btn.getAttribute('data-sync-range');
                const forceMode = btn.getAttribute('data-sync-force');
                const today = getTodayStr();

                if (days) {
                    const n = Number(days);
                    triggerSync(shiftDate(today, -(n - 1)), today, false);
                } else if (rangeMode === 'current') {
                    triggerSync(currentRange.startDate || today, currentRange.endDate || today, false);
                } else if (forceMode === 'today') {
                    triggerSync(today, today, true);
                }
            });
        });

        backupBtn.addEventListener('click', () => { closeAllDropdowns(); handleCloudBackup(); });
        restoreBtn.addEventListener('click', () => { closeAllDropdowns(); handleCloudRestore(); });
        emptySync7Btn.addEventListener('click', () => { const t = getTodayStr(); triggerSync(shiftDate(t, -6), t, false); });
        emptySync30Btn.addEventListener('click', () => { const t = getTodayStr(); triggerSync(shiftDate(t, -29), t, false); });
        emptyRestoreBtn.addEventListener('click', handleCloudRestore);

        chartTabs.forEach(tab => {
            tab.addEventListener('click', () => {
                chartTabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                currentChartTab = tab.getAttribute('data-local-chart') || 'school';
                if (lastOverviewData) renderChart(lastOverviewData);
            });
        });

        if (localOpenSchoolMapBtn) {
            localOpenSchoolMapBtn.addEventListener('click', async () => {
                if (!window.MapHelper) return;
                try {
                    const params = new URLSearchParams({
                        startDate: currentRange.startDate,
                        endDate: currentRange.endDate,
                        schoolId: schoolSelect.value || 'all',
                        version: versionSelect.value || 'all',
                        serviceName: cardSelect.value || 'all',
                        search: (searchInput.value || '').trim(),
                        limit: '2000',
                        offset: '0'
                    });
                    if (selectedTimeSlot !== null) {
                        params.set('timeSlot', String(selectedTimeSlot));
                    }
                    const resp = await fetch(`/api/metrics/users?${params.toString()}`, { cache: 'no-store' });
                    const json = await resp.json();
                    const mapItems = (json && json.ok && json.data && json.data.items ? json.data.items : lastLoadedUsers).map(toModalUserItem);
                    window.MapHelper.openSchoolDauMap(mapItems, {
                        dateStr: currentRange.title || currentRange.endDate || '当前周期'
                    });
                } catch (err) {
                    showToast('加载学校门店地图数据失败：' + err.message);
                }
            });
        }

        resetFilterBtn.addEventListener('click', () => {
            schoolSelect.value = 'all';
            versionSelect.value = 'all';
            cardSelect.value = 'all';
            selectedTimeSlot = null;
            searchInput.value = '';
            currentPage = 1;
            loadLocalDashboard();
        });

        [schoolSelect, versionSelect, cardSelect].forEach(sel => {
            sel.addEventListener('change', () => {
                currentPage = 1;
                loadLocalDashboard();
            });
        });

        searchInput.addEventListener('input', () => {
            if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
            searchDebounceTimer = setTimeout(() => {
                currentPage = 1;
                resetFilterBtn.style.display = hasActiveDimFilter() ? 'inline-flex' : 'none';
                loadLocalUsers();
            }, 220);
        });

        sortBtn.addEventListener('click', () => {
            if (sortBy === 'lastActive') {
                sortBy = 'activeDays';
                sortDir = 'desc';
                sortText.textContent = '按区间活跃天数 ↓';
            } else {
                sortBy = 'lastActive';
                sortDir = 'desc';
                sortText.textContent = '按最后活跃时间 ↓';
            }
            currentPage = 1;
            loadLocalUsers();
        });

        prevPageBtn.addEventListener('click', () => {
            if (currentPage > 1) {
                currentPage--;
                loadLocalUsers();
            }
        });

        nextPageBtn.addEventListener('click', () => {
            const totalPages = Math.max(1, Math.ceil(lastTotalUsers / pageSize));
            if (currentPage < totalPages) {
                currentPage++;
                loadLocalUsers();
            }
        });

        window.addEventListener('resize', () => {
            if (isLocalMode && mainChart && !mainChart.isDisposed()) mainChart.resize();
        });

        window.addEventListener('themeChanged', () => {
            if (isLocalMode && lastOverviewData) renderChart(lastOverviewData);
        });

        let savedEnabled = false;
        try {
            savedEnabled = localStorage.getItem(STORAGE_MODE_KEY) === 'true';
        } catch (_) { }
        if (savedEnabled) {
            enterLocalMode(true);
        }
    });
})();
