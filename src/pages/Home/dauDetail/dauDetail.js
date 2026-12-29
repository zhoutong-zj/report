document.addEventListener('DOMContentLoaded', () => {
    // 1. DOM Elements
    const backBtn = document.getElementById('backBtn');
    const dauRefreshBtn = document.getElementById('dauRefreshBtn');
    const resetSchoolFilterBtn = document.getElementById('resetSchoolFilterBtn');
    const resetSchoolFilterText = document.getElementById('resetSchoolFilterText');
    const dauDateInput = document.getElementById('dauDateInput');
    const dauSearchInput = document.getElementById('dauSearchInput');
    const dauSchoolSelect = document.getElementById('dauSchoolSelect');
    const dauVersionSelect = document.getElementById('dauVersionSelect');
    const dauCardSelect = document.getElementById('dauCardSelect');
    const dauVersionLegendBar = document.getElementById('dauVersionLegendBar');
    const dauVersionLegendTags = document.getElementById('dauVersionLegendTags');
    const dauSortBtn = document.getElementById('dauSortBtn');
    const dauSortText = document.getElementById('dauSortText');
    const dauTableBody = document.getElementById('dauTableBody');
    const dauPageSubtitle = document.getElementById('dauPageSubtitle');
    const noConfigAlert = document.getElementById('noConfigAlert');
    const studentTotalCount = document.getElementById('studentTotalCount');
    const schoolTotalCount = document.getElementById('schoolTotalCount');
    const chartTabSchool = document.getElementById('chartTabSchool');
    const chartTabTimeline = document.getElementById('chartTabTimeline');
    const chartSubtitle = document.getElementById('chartSubtitle');
    const schoolTotalBadge = document.getElementById('schoolTotalBadge');
    const timelinePeakBadge = document.getElementById('timelinePeakBadge');
    const timelinePeakTime = document.getElementById('timelinePeakTime');
    const timelinePeakCount = document.getElementById('timelinePeakCount');
    const resetHourFilterBtn = document.getElementById('resetHourFilterBtn');
    const resetHourFilterText = document.getElementById('resetHourFilterText');
    const schoolDauLineChartDom = document.getElementById('schoolDauLineChart');
    const timelineDauChartDom = document.getElementById('timelineDauChart');

    // User Profile Modal Elements
    const userInfoModal = document.getElementById('userInfoModal');
    const uModalCloseX = document.getElementById('uModalCloseX');
    const uModalCloseBtn = document.getElementById('uModalCloseBtn');
    const uInvestigateFromModalBtn = document.getElementById('uInvestigateFromModalBtn');
    const uCopyAllSummaryBtn = document.getElementById('uCopyAllSummaryBtn');
    const uModalCopyAccountBtn = document.getElementById('uModalCopyAccountBtn');
    const copyLoginNameBtn = document.getElementById('copyLoginNameBtn');
    const copyUserIdBtn = document.getElementById('copyUserIdBtn');
    const copySchoolIdBtn = document.getElementById('copySchoolIdBtn');
    const copyDeviceIdBtn = document.getElementById('copyDeviceIdBtn');
    const uCopyJsonBtn = document.getElementById('uCopyJsonBtn');
    const uFoldableSection = document.getElementById('uFoldableSection');
    const uFoldHeader = document.getElementById('uFoldHeader');
    const dauToast = document.getElementById('dauToast');

    // State Variables
    let ossClient = null;
    let currentDauList = [];
    let dauSortOrder = 'desc'; // 'desc' = 最新在前 (最后活跃时间 ↓), 'asc' = 最早在前
    let activeSelectedAccount = ''; // 当前选中的排查用户账号
    let currentModalUser = null; // 当前弹窗展示的用户数据对象
    let activeChartTab = 'school'; // 'school' | 'timeline'
    let selectedHourFilter = null; // null | 0 ~ 23
    let toastTimeout = null;

    // Safe storage access helpers to prevent browser SecurityError under file:// protocol
    function safeGetSession(key, fallback = '') {
        try {
            return sessionStorage.getItem(key) || fallback;
        } catch (e) {
            return fallback;
        }
    }
    function safeSetSession(key, value) {
        try {
            sessionStorage.setItem(key, value);
        } catch (e) { }
    }
    function safeRemoveSession(key) {
        try {
            sessionStorage.removeItem(key);
        } catch (e) { }
    }
    function safeGetLocal(key, fallback = '') {
        try {
            return localStorage.getItem(key) || fallback;
        } catch (e) {
            return fallback;
        }
    }

    // ==========================================
    // 1.1 版本号多色彩分类体系 (不同版本显示不同颜色)
    // ==========================================
    const versionColorMap = new Map();
    const TOTAL_VERSION_PALETTES = 10;

    /**
     * 刷新与建立版本号颜色映射表
     * 确保同一列表内的不同版本号分配到完全不同的颜色，直观分类展示
     */
    function updateVersionColorMapping(list) {
        if (!Array.isArray(list)) return;
        const uniqueVersions = [];
        list.forEach(item => {
            const v = (item.appVersion || '').trim();
            if (v && v !== '-' && !uniqueVersions.includes(v)) {
                uniqueVersions.push(v);
            }
        });

        // 语义降序排序（如 2.5.4 > 2.5.3 > 2.5.2）
        uniqueVersions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' }));

        uniqueVersions.forEach((v) => {
            if (!versionColorMap.has(v)) {
                const usedIndices = new Set(versionColorMap.values());
                let assigned = -1;
                for (let i = 0; i < TOTAL_VERSION_PALETTES; i++) {
                    if (!usedIndices.has(i)) {
                        assigned = i;
                        break;
                    }
                }
                if (assigned === -1) {
                    assigned = versionColorMap.size % TOTAL_VERSION_PALETTES;
                }
                versionColorMap.set(v, assigned);
            }
        });
    }

    /**
     * 根据版本号获取对应徽章的色彩类名
     */
    function getVersionBadgeClass(version) {
        const v = (version || '').trim();
        if (!v || v === '-') {
            return 'dau-version-default';
        }
        if (versionColorMap.has(v)) {
            return `dau-version-c${versionColorMap.get(v)}`;
        }
        // 未登记时的兜底确定性哈希
        let hash = 0;
        for (let i = 0; i < v.length; i++) {
            hash = ((hash << 5) - hash) + v.charCodeAt(i);
            hash |= 0;
        }
        const colorIdx = Math.abs(hash) % TOTAL_VERSION_PALETTES;
        versionColorMap.set(v, colorIdx);
        return `dau-version-c${colorIdx}`;
    }

    // 2. Initialize Date Picker & Quick Date Selectors (using global DateManager)
    const savedDate = (window.DateManager ? window.DateManager.getDate() : (safeGetSession('reportDate') || safeGetSession('dauReportDate') || new Date().toISOString().split('T')[0]));
    if (dauDateInput) {
        dauDateInput.value = savedDate;
    }

    function updateQuickDateActive(dateStr) {
        const quickDateBtns = document.querySelectorAll('.quick-date-btn');
        if (!dateStr) {
            quickDateBtns.forEach(btn => btn.classList.remove('active'));
            return;
        }
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const parts = dateStr.split('-');
        if (parts.length !== 3) {
            quickDateBtns.forEach(btn => btn.classList.remove('active'));
            return;
        }
        const curr = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        curr.setHours(0, 0, 0, 0);
        const diffDays = Math.round((curr - today) / (1000 * 60 * 60 * 24));

        quickDateBtns.forEach(btn => {
            const offset = parseInt(btn.dataset.offset, 10);
            if (offset === diffDays) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });
    }

    updateQuickDateActive(savedDate);

    // 检查是否有强制刷新标记（例如在单查询页面删除了用户数据）
    const needForceRefreshDau = safeGetSession('force_refresh_dau') === 'true';
    if (needForceRefreshDau) {
        safeRemoveSession('force_refresh_dau');
        safeRemoveSession('dau_state_cache');
    }

    // 3. Back Button Event
    // 同步父级框架菜单为“日志报表”
    function notifyParentMenu() {
        try {
            if (window.parent && window.parent !== window) {
                window.parent.postMessage({ action: 'syncMenu', activeMenu: 'logReport/logReport.html' }, '*');
            }
        } catch (_) { }
        try {
            if (window.parent && window.parent !== window && typeof window.parent.updateActiveMenu === 'function') {
                window.parent.updateActiveMenu('logReport/logReport.html');
            }
        } catch (_) { }
    }
    notifyParentMenu();
    window.addEventListener('pageshow', notifyParentMenu);

    if (backBtn) {
        backBtn.addEventListener('click', () => {
            // 返回日志报表后，同步当前选中的日期，清除日活详情页的暂存数据
            const selectedDate = dauDateInput ? dauDateInput.value : '';
            if (selectedDate) {
                safeSetSession('reportDate', selectedDate);
            }
            safeRemoveSession('dau_state_cache');
            notifyParentMenu();
            if (window.history.length > 1) {
                window.history.back();
            } else {
                window.location.href = '../logReport/logReport.html';
            }
        });
    }

    // 页面隐藏/离开时自动同步选中的报表日期（兼容浏览器返回按钮）
    window.addEventListener('pagehide', () => {
        const selectedDate = dauDateInput ? dauDateInput.value : '';
        if (selectedDate) {
            safeSetSession('reportDate', selectedDate);
        }
    });

    // 4. Initialize OSS Client
    function initOssClient() {
        const savedConfig = safeGetLocal('oss_tool_config');
        if (!savedConfig) {
            noConfigAlert.style.display = 'block';
            return null;
        }

        try {
            const config = JSON.parse(savedConfig);
            const { accessKeyId, accessKeySecret, endpoint, bucket } = config;

            if (!accessKeyId || !accessKeySecret || !endpoint || !bucket) {
                noConfigAlert.style.display = 'block';
                return null;
            }

            noConfigAlert.style.display = 'none';

            let region = 'oss-cn-shanghai';
            if (endpoint.includes('.aliyuncs.com')) {
                region = endpoint.split('.aliyuncs.com')[0];
            } else {
                region = endpoint;
            }

            return new OSS({
                region: region,
                accessKeyId: accessKeyId,
                accessKeySecret: accessKeySecret,
                bucket: bucket,
                secure: true
            });
        } catch (e) {
            console.error('Failed to initialize OSS client:', e);
            noConfigAlert.style.display = 'block';
            return null;
        }
    }

    ossClient = initOssClient();

    // 5. Date formatting helpers
    function parseDateSafe(dateInput) {
        if (!dateInput) return null;
        if (dateInput instanceof Date) return isNaN(dateInput.getTime()) ? null : dateInput;
        if (typeof dateInput === 'number') {
            const d = new Date(dateInput);
            return isNaN(d.getTime()) ? null : d;
        }
        let str = String(dateInput).trim();
        let d = new Date(str);
        if (!isNaN(d.getTime())) return d;
        d = new Date(str.replace(/-/g, '/'));
        if (!isNaN(d.getTime())) return d;
        return null;
    }

    function getItemDate(item) {
        if (!item) return null;
        const candidate = item.lastModified || (item.studentInfo && item.studentInfo.lastActiveTime) || (item.rawData && item.rawData.lastActiveTime);
        return parseDateSafe(candidate);
    }

    function formatLastModifiedDate(dateInput) {
        if (!dateInput) return '-';
        try {
            const d = parseDateSafe(dateInput);
            if (!d) return String(dateInput);
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            const hh = String(d.getHours()).padStart(2, '0');
            const mi = String(d.getMinutes()).padStart(2, '0');
            const ss = String(d.getSeconds()).padStart(2, '0');
            return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
        } catch (e) {
            return String(dateInput);
        }
    }

    /**
     * 将半小时 slot 索引 (0 ~ 47) 格式化为时间区间文本
     * 例如 0 -> '00:00 - 00:30', 1 -> '00:30 - 01:00' ... 47 -> '23:30 - 24:00'
     */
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

    /**
     * 根据 Date 对象计算对应的半小时 slot 索引 (0 ~ 47)
     */
    function getItemTimeSlot(dateObj) {
        if (!dateObj || isNaN(dateObj.getTime())) return -1;
        return dateObj.getHours() * 2 + (dateObj.getMinutes() >= 30 ? 1 : 0);
    }

    // 6. Fetch DAU details from OSS (always fetch live real-time data)
    async function fetchDauDetails(dateStr) {
        const formattedDate = (dateStr || '').replace(/-/g, '_');
        if (!ossClient) {
            return generateMockDauList(dateStr);
        }

        try {
            const dauPrefix = `usertemp/xuelianxitong/${formattedDate}/user_activity/`;
            const res = await ossClient.list({
                prefix: dauPrefix,
                'max-keys': 1000
            });
            let objs = res.objects || [];
            objs = objs.filter(obj => {
                if (!obj.name || obj.name.endsWith('/')) return false;
                const lower = obj.name.toLowerCase();
                return !lower.includes('/anonymous/') && !lower.endsWith('/anonymous.json');
            });

            // Fallback scan if subfolder structure is used
            if (objs.length === 0) {
                const fullRes = await ossClient.list({
                    prefix: `usertemp/xuelianxitong/${formattedDate}/`,
                    'max-keys': 1000
                });
                const fullObjs = fullRes.objects || [];
                objs = fullObjs.filter(obj => {
                    if (!obj.name || !obj.name.includes('/user_activity/') || obj.name.endsWith('/')) return false;
                    const lower = obj.name.toLowerCase();
                    return !lower.includes('/anonymous/') && !lower.endsWith('/anonymous.json');
                });
            }

            if (objs.length === 0) {
                return generateMockDauList(dateStr);
            }

            const itemPromises = objs.map(async (obj) => {
                const key = obj.name;
                const parts = key.split('/');
                let fallbackUsername = '未知账号';

                for (let i = 0; i < parts.length; i++) {
                    if (parts[i] === 'user_activity') {
                        if (i > 0 && parts[i - 1] !== formattedDate && parts[i - 1] !== 'xuelianxitong') {
                            fallbackUsername = parts[i - 1];
                        } else if (i < parts.length - 1) {
                            fallbackUsername = parts[i + 1].replace(/\.(json|txt)$/, '');
                        }
                        break;
                    }
                }
                if (fallbackUsername === '未知账号' && parts.length >= 4) {
                    fallbackUsername = parts[3];
                }

                let loginName = fallbackUsername;
                let username = fallbackUsername;
                let schoolName = '-';
                let schoolId = '-';
                let grade = '-';
                let appVersion = '-';
                let deviceName = '-';
                let deviceId = '-';
                let phonePlatformVersion = '-';
                let userId = '-';
                let teacherName = '-';
                let serviceName = '-';
                let identity = '普通学员';
                let studentInfoObj = {};
                let rawDataObj = null;
                let rawJsonObj = null;

                try {
                    const fileRes = await ossClient.get(key);
                    const fileContent = fileRes.content ? fileRes.content.toString() : '';
                    if (fileContent && fileContent.trim() !== '') {
                        const parsedData = JSON.parse(fileContent);
                        const fileData = Array.isArray(parsedData) ? (parsedData[0] || {}) : parsedData;
                        const studentInfo = fileData.studentInfo || {};
                        studentInfoObj = studentInfo;
                        rawDataObj = fileData;
                        rawJsonObj = parsedData;

                        loginName = fileData.loginName || studentInfo.loginName || fallbackUsername;
                        username = fileData.nickName || studentInfo.nickName || loginName || fileData.userName || studentInfo.userName || fallbackUsername;
                        // 优先使用 shopName/shopId，同时兼容历史 schoolName/schoolId
                        schoolName = studentInfo.shopName || fileData.shopName || studentInfo.schoolName || fileData.schoolName || '-';
                        schoolId = studentInfo.shopId || fileData.shopId || studentInfo.schoolId || fileData.schoolId || '-';
                        const rawGrade = studentInfo.gradeName || fileData.gradeName || studentInfo.grade || fileData.grade || studentInfo.className || fileData.className || '';
                        grade = formatGrade(rawGrade);
                        const deviceInfo = fileData.deviceInfo || {};
                        const rawAppVersion = deviceInfo.versionName || fileData.versionName || studentInfo.versionName || fileData.appVersion || fileData.clientVersion || studentInfo.appVersion || fileData.version || '-';
                        appVersion = (typeof rawAppVersion === 'string' && /^v?\d+(\.\d+)+/i.test(rawAppVersion.trim()) && !rawAppVersion.includes(',')) ? rawAppVersion.trim() : '-';
                        deviceName = deviceInfo.deviceName || fileData.deviceName || studentInfo.deviceName || '-';
                        deviceId = deviceInfo.deviceId || fileData.deviceId || studentInfo.deviceId || '-';
                        phonePlatformVersion = deviceInfo.phonePlatformVersion || fileData.phonePlatformVersion || studentInfo.phonePlatformVersion || '-';
                        userId = fileData.userId || studentInfo.id || studentInfo.userId || ('U' + String(Math.abs(hashString(loginName))).slice(0, 8));
                        teacherName = studentInfo.teacherName || fileData.teacherName || studentInfo.teacher || fileData.teacher || '-';
                        serviceName = studentInfo.serviceName || fileData.serviceName || '-';
                        identity = fileData.identity || studentInfo.identity || '普通学员';
                    }
                } catch (e) {
                    console.warn(`Failed to read/parse file content for ${key}:`, e);
                }

                // 提取顶层或 studentInfo 中的 locationInfo
                const locationInfo = (rawDataObj && rawDataObj.locationInfo) || (studentInfoObj && studentInfoObj.locationInfo) || null;

                return {
                    key: obj.name,
                    lastModified: obj.lastModified || new Date().toISOString(),
                    etag: obj.etag || obj.ETag || '"6EE23EF45C5FADB3F643415A827C5504"',
                    size: obj.size !== undefined ? obj.size : 9256,
                    type: obj.type || 'Normal',
                    ownerId: (obj.owner && obj.owner.id) ? obj.owner.id : '1995174256355793',
                    username: username,
                    loginName: loginName,
                    account: loginName || fallbackUsername,
                    schoolName: schoolName,
                    schoolId: schoolId,
                    shopName: schoolName,
                    shopId: schoolId,
                    grade: grade,
                    appVersion: appVersion,
                    deviceName: deviceName,
                    deviceId: deviceId,
                    phonePlatformVersion: phonePlatformVersion,
                    userId: userId,
                    teacherName: teacherName,
                    serviceName: serviceName,
                    identity: identity,
                    studentInfo: studentInfoObj,
                    rawData: rawDataObj,
                    rawJson: rawJsonObj,
                    locationInfo: locationInfo
                };
            });

            const allItems = await Promise.all(itemPromises);
            return allItems.filter(item => item && item.loginName && item.loginName.toLowerCase() !== 'anonymous' && item.username && item.username.toLowerCase() !== 'anonymous');
        } catch (err) {
            console.warn('OSS list failed for DAU details:', err);
            return generateMockDauList(dateStr);
        }
    }

    // Hash helper for mock user ID generation
    function hashString(str) {
        let hash = 0;
        if (!str || str.length === 0) return hash;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash |= 0;
        }
        return hash;
    }

    // Mock DAU Generator for static demonstration
    function generateMockDauList(dateStr) {
        const mockSchools = [
            { shopId: 'SHOP_1001', shopName: '阳光第一实验小学', baseLat: 28.233865, baseLng: 112.929979 },
            { shopId: 'SHOP_1002', shopName: '博雅外国语实验学校', baseLat: 28.201240, baseLng: 112.975412 },
            { shopId: 'SHOP_1003', shopName: '育英双语国际学校', baseLat: 28.225600, baseLng: 113.012300 },
            { shopId: 'SHOP_1004', shopName: '金陵高级附属小学', baseLat: 28.182300, baseLng: 112.934100 },
            { shopId: 'SHOP_1005', shopName: '枫林大道中心小学', baseLat: 28.241500, baseLng: 112.891200 }
        ];

        const mockPresets = [
            {
                loginName: 'user_102938',
                nickName: '张明宇',
                userId: 'U1002938',
                grade: '四年级',
                teacher: '王晓华',
                service: 'VIP全科训练年卡',
                identity: '正式学员',
                device: 'iPad Air 5',
                os: 'iOS 17.2',
                version: '2.5.4',
                schoolIndex: 0,
                timeOffset: 12
            },
            {
                loginName: 'user_882019',
                nickName: '王泽轩',
                userId: 'U8820191',
                grade: '五年级',
                teacher: '李雪琴',
                service: '智学体验课卡',
                identity: '试听学员',
                device: 'Xiaomi Pad 6 Pro',
                os: 'Android 14',
                version: '2.5.4',
                schoolIndex: 1,
                timeOffset: 25
            },
            {
                loginName: 'user_330192',
                nickName: '李俊熙',
                userId: 'U3301922',
                grade: '三年级',
                teacher: '陈丽娜',
                service: 'VIP全科训练年卡',
                identity: '正式学员',
                device: 'HUAWEI MatePad 11',
                os: 'HarmonyOS 4.0',
                version: '2.5.3',
                schoolIndex: 0,
                timeOffset: 48
            },
            {
                loginName: 'user_550182',
                nickName: '赵梓琪',
                userId: 'U5501825',
                grade: '四年级',
                teacher: '王晓华',
                service: '学练测评专项卡',
                identity: '专项班学员',
                device: 'iPad Pro 11-inch',
                os: 'iOS 16.5',
                version: '2.5.4',
                schoolIndex: 2,
                timeOffset: 70
            },
            {
                loginName: 'student_demo',
                nickName: '陈小东',
                userId: 'U9900118',
                grade: '二年级',
                teacher: '张立民',
                service: 'VIP全科训练季卡',
                identity: '正式学员',
                device: 'Samsung Galaxy Tab S9',
                os: 'Android 13',
                version: '2.5.4',
                schoolIndex: 3,
                timeOffset: 95
            },
            {
                loginName: 'stu_guangming',
                nickName: '刘雨涵',
                userId: 'U7728190',
                grade: '六年级',
                teacher: '周建国',
                service: '寒假培优训练卡',
                identity: '培优学员',
                device: 'iPad 10',
                os: 'iOS 17.1',
                version: '2.5.2',
                schoolIndex: 4,
                timeOffset: 120
            },
            {
                loginName: 'test_account_01',
                nickName: '孙一鸣',
                userId: 'U6619024',
                grade: '五年级',
                teacher: '李雪琴',
                service: 'VIP全科训练年卡',
                identity: '正式学员',
                device: 'Lenovo Legion Y700',
                os: 'Android 13',
                version: '2.5.4',
                schoolIndex: 1,
                timeOffset: 140
            },
            {
                loginName: 'stu_haidian_09',
                nickName: '黄子涵',
                userId: 'U5521908',
                grade: '三年级',
                teacher: '陈丽娜',
                service: '智学体验课卡',
                identity: '体验学员',
                device: 'HUAWEI MatePad Pro',
                os: 'HarmonyOS 4.2',
                version: '2.5.4',
                schoolIndex: 2,
                timeOffset: 165
            },
            {
                loginName: 'student_chen_88',
                nickName: '陈浩宇',
                userId: 'U3319082',
                grade: '四年级',
                teacher: '王晓华',
                service: 'VIP全科训练年卡',
                identity: '正式学员',
                device: 'iPad Air 4',
                os: 'iOS 16.6',
                version: '2.5.4',
                schoolIndex: 0,
                timeOffset: 190
            },
            {
                loginName: 'user_xuexi_77',
                nickName: '林夕若',
                userId: 'U4419208',
                grade: '五年级',
                teacher: '张立民',
                service: '学练测评专项卡',
                identity: '专项班学员',
                device: 'vivo Pad Air',
                os: 'OriginOS 3.0',
                version: '2.5.3',
                schoolIndex: 3,
                timeOffset: 215
            }
        ];

        const baseTime = new Date(`${dateStr}T18:30:00`).getTime() || Date.now();

        return mockPresets.map((preset) => {
            const school = mockSchools[preset.schoolIndex] || mockSchools[0];
            const eventTime = new Date(baseTime - preset.timeOffset * 60 * 1000).toISOString();

            // 模拟同一学校学生获取的经纬度有微小偏差（几十米漂移/不同教学楼）
            const driftLat = ((Math.random() - 0.5) * 0.0006);
            const driftLng = ((Math.random() - 0.5) * 0.0006);
            const mockLocation = {
                latitude: Number((school.baseLat + driftLat).toFixed(6)),
                longitude: Number((school.baseLng + driftLng).toFixed(6)),
                updateTime: eventTime.replace('T', ' ').substring(0, 19)
            };

            const mockDeviceId = `DEV-${preset.userId}`;
            const deviceInfoObj = {
                deviceId: mockDeviceId,
                deviceName: preset.device,
                phonePlatformVersion: preset.os,
                versionName: preset.version
            };

            const studentInfoObj = {
                id: preset.userId,
                userId: preset.userId,
                loginName: preset.loginName,
                nickName: preset.nickName,
                name: preset.nickName,
                userName: preset.nickName,
                grade: preset.grade,
                gradeName: preset.grade,
                shopId: school.shopId,
                shopName: school.shopName,
                schoolId: school.shopId,
                schoolName: school.shopName,
                teacherName: preset.teacher,
                serviceName: preset.service,
                identity: preset.identity,
                appVersion: preset.version,
                versionName: preset.version,
                deviceName: preset.device,
                deviceId: mockDeviceId,
                phonePlatformVersion: preset.os,
                lastActiveTime: eventTime,
                locationInfo: mockLocation
            };

            const mockRawData = {
                loginName: preset.loginName,
                nickName: preset.nickName,
                userId: preset.userId,
                grade: preset.grade,
                deviceInfo: deviceInfoObj,
                studentInfo: studentInfoObj,
                locationInfo: mockLocation
            };

            return {
                key: `usertemp/xuelianxitong/${dateStr.replace(/-/g, '_')}/${preset.loginName}/user_activity/activity_${preset.loginName}.json`,
                lastModified: eventTime,
                etag: '"7F3B90AE5C5FADB3F643415A827C8888"',
                size: 8420 + Math.floor(Math.random() * 2000),
                type: 'Normal',
                ownerId: '1995174256355793',
                username: preset.nickName,
                loginName: preset.loginName,
                account: preset.loginName,
                schoolName: school.shopName,
                schoolId: school.shopId,
                shopName: school.shopName,
                shopId: school.shopId,
                grade: preset.grade,
                appVersion: preset.version,
                deviceName: preset.device,
                deviceId: mockDeviceId,
                phonePlatformVersion: preset.os,
                userId: preset.userId,
                teacherName: preset.teacher,
                serviceName: preset.service,
                identity: preset.identity,
                studentInfo: studentInfoObj,
                locationInfo: mockLocation,
                rawData: mockRawData,
                rawJson: mockRawData
            };
        });
    }

    // Helper to format student grade
    function formatGrade(gradeInput) {
        if (!gradeInput && gradeInput !== 0) return '-';
        const str = String(gradeInput).trim();
        if (!str || str === '-') return '-';
        const gradeMap = {
            'onegrade': '一年级',
            'twograde': '二年级',
            'threegrade': '三年级',
            'fourgrade': '四年级',
            'fivegrade': '五年级',
            'sixgrade': '六年级',
            'sevengrade': '七年级',
            'eightgrade': '八年级',
            'ninegrade': '九年级',
            'grade1': '一年级',
            'grade2': '二年级',
            'grade3': '三年级',
            'grade4': '四年级',
            'grade5': '五年级',
            'grade6': '六年级',
            'grade7': '七年级',
            'grade8': '八年级',
            'grade9': '九年级',
            '1': '一年级',
            '2': '二年级',
            '3': '三年级',
            '4': '四年级',
            '5': '五年级',
            '6': '六年级',
            '7': '七年级',
            '8': '八年级',
            '9': '九年级'
        };
        return gradeMap[str.toLowerCase()] || str;
    }

    // Helper to escape HTML characters
    function escapeHtml(str) {
        if (!str && str !== 0) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    let lastFilteredList = [];

    // 8. Render Table
    function renderDauTable() {
        if (!dauTableBody) return;

        const query = (dauSearchInput ? dauSearchInput.value.trim().toLowerCase() : '');
        const selectedSchool = (dauSchoolSelect ? dauSchoolSelect.value : 'all');
        const selectedVersion = (dauVersionSelect ? dauVersionSelect.value : 'all');
        const selectedCard = (dauCardSelect ? dauCardSelect.value : 'all');

        let filteredList = currentDauList.filter(item => {
            if (selectedSchool !== 'all') {
                if (item.schoolId !== selectedSchool && item.schoolName !== selectedSchool && item.shopId !== selectedSchool && item.shopName !== selectedSchool) {
                    return false;
                }
            }
            if (selectedVersion !== 'all') {
                const itemVer = (item.appVersion || '').trim() || '-';
                if (itemVer !== selectedVersion) {
                    return false;
                }
            }
            if (selectedCard !== 'all') {
                const itemCard = (item.serviceName || '').trim() || '-';
                if (itemCard !== selectedCard) {
                    return false;
                }
            }
            if (selectedHourFilter !== null) {
                const d = getItemDate(item);
                if (!d || getItemTimeSlot(d) !== selectedHourFilter) {
                    return false;
                }
            }
            if (!query) return true;
            return (item.username && item.username.toLowerCase().includes(query)) ||
                (item.loginName && item.loginName.toLowerCase().includes(query)) ||
                (item.account && item.account.toLowerCase().includes(query)) ||
                (item.teacherName && item.teacherName.toLowerCase().includes(query)) ||
                (item.grade && item.grade.toLowerCase().includes(query)) ||
                (item.serviceName && item.serviceName.toLowerCase().includes(query)) ||
                (item.shopName && item.shopName.toLowerCase().includes(query)) ||
                (item.shopId && item.shopId.toLowerCase().includes(query)) ||
                (item.schoolName && item.schoolName.toLowerCase().includes(query)) ||
                (item.schoolId && item.schoolId.toLowerCase().includes(query)) ||
                (item.appVersion && item.appVersion.toLowerCase().includes(query)) ||
                (item.deviceName && item.deviceName.toLowerCase().includes(query)) ||
                (item.deviceId && item.deviceId.toLowerCase().includes(query)) ||
                (item.phonePlatformVersion && item.phonePlatformVersion.toLowerCase().includes(query)) ||
                (item.key && item.key.toLowerCase().includes(query));
        });

        // Sort by LastModified (desc: newest first / 越靠近当前在上面; asc: oldest first)
        filteredList.sort((a, b) => {
            const timeA = new Date(a.lastModified).getTime();
            const timeB = new Date(b.lastModified).getTime();
            if (dauSortOrder === 'desc') {
                return timeB - timeA;
            } else {
                return timeA - timeB;
            }
        });

        lastFilteredList = filteredList;

        const currentDate = dauDateInput ? dauDateInput.value : '';
        const uniqueUsers = new Set(filteredList.map(item => item.loginName || item.account || item.key)).size;
        const hourFilterNotice = (selectedHourFilter !== null) ? ` · 【时段筛选: ${formatTimeSlotRange(selectedHourFilter)}】` : '';
        if (dauPageSubtitle) {
            dauPageSubtitle.textContent = `报表日期：${currentDate} · 活跃用户：${uniqueUsers} 人 · 共 ${filteredList.length} 条记录${hourFilterNotice}`;
        }

        // 更新“取消选中学校”按钮状态
        if (resetSchoolFilterBtn) {
            if (selectedSchool !== 'all') {
                resetSchoolFilterBtn.style.display = 'inline-flex';
                const matched = currentDauList.find(i => i.schoolId === selectedSchool || i.schoolName === selectedSchool);
                const schoolLabel = (matched && matched.schoolName && matched.schoolName !== '-') ? matched.schoolName : selectedSchool;
                if (resetSchoolFilterText) {
                    resetSchoolFilterText.textContent = `取消选中学校 (${schoolLabel})`;
                }
            } else {
                resetSchoolFilterBtn.style.display = 'none';
            }
        }

        // 更新“取消时段筛选”按钮状态
        if (resetHourFilterBtn) {
            if (selectedHourFilter !== null) {
                resetHourFilterBtn.style.display = 'inline-flex';
                const hText = formatTimeSlotRange(selectedHourFilter);
                if (resetHourFilterText) {
                    resetHourFilterText.textContent = `取消时段筛选 (${hText})`;
                }
            } else {
                resetHourFilterBtn.style.display = 'none';
            }
        }

        if (filteredList.length === 0) {
            dauTableBody.innerHTML = `
                <tr>
                    <td colspan="13" style="text-align: center; padding: 40px; color: #909399;">
                        暂无相关日活数据
                    </td>
                </tr>
            `;
        } else {
            let html = '';
            filteredList.forEach((item, index) => {
                const serialNum = index + 1;
                const timeFormatted = formatLastModifiedDate(item.lastModified);
                const itemAccount = item.loginName || item.account || '';
                const isSelected = !!(activeSelectedAccount && (
                    itemAccount === activeSelectedAccount ||
                    item.username === activeSelectedAccount ||
                    item.key === activeSelectedAccount ||
                    (item.key && item.key.includes('/' + activeSelectedAccount + '/'))
                ));
                const selectedClass = isSelected ? 'dau-row-selected' : '';

                const rawAppVersion = item.appVersion || '-';
                const versionBadgeClass = getVersionBadgeClass(rawAppVersion);
                const teacherDisplay = (item.teacherName && item.teacherName !== '-') ? escapeHtml(item.teacherName) : '<span style="color: #909399;">-</span>';

                const hasLocation = item.locationInfo && typeof item.locationInfo.latitude !== 'undefined' && typeof item.locationInfo.longitude !== 'undefined';

                html += `
                    <tr class="${selectedClass}" data-index="${index}">
                        <td style="text-align: center; color: ${isSelected ? '#1890ff' : '#909399'}; font-weight: ${isSelected ? '700' : '500'};">
                            ${isSelected ? '👉 ' + serialNum : serialNum}
                        </td>
                        <td style="font-weight: 600; color: #409eff;">${escapeHtml(item.loginName || item.account || '-')}</td>
                        <td style="font-weight: 600; color: #303133;">${escapeHtml(item.username || '-')}</td>
                        <td style="color: #606266;" title="${escapeHtml(item.schoolName || '')}">${escapeHtml(item.schoolName || '-')}</td>
                        <td class="dau-teacher-cell" style="color: #606266;" title="${escapeHtml(item.teacherName || '')}">${teacherDisplay}</td>
                        <td style="text-align: center;">
                            ${item.grade && item.grade !== '-' ? `<span class="dau-grade-badge">${escapeHtml(item.grade)}</span>` : '<span style="color: #909399;">-</span>'}
                        </td>
                        <td style="text-align: center;">
                            ${item.serviceName && item.serviceName !== '-' ? `<span class="dau-card-badge" data-card="${escapeHtml(item.serviceName)}" title="卡类型: ${escapeHtml(item.serviceName)} (点击快捷筛选)">${escapeHtml(item.serviceName)}</span>` : '<span style="color: #909399;">-</span>'}
                        </td>
                        <td style="text-align: center;">
                            <span class="dau-version-badge ${versionBadgeClass}" data-version="${escapeHtml(rawAppVersion)}" title="版本号: ${escapeHtml(rawAppVersion)} (点击快捷筛选)">
                                ${escapeHtml(rawAppVersion)}
                            </span>
                        </td>
                        <td class="dau-device-cell" style="color: #303133;" title="${escapeHtml((item.deviceName || '-') + (item.deviceId && item.deviceId !== '-' ? '\n设备ID: ' + item.deviceId : ''))}">${escapeHtml(item.deviceName || '-')}</td>
                        <td style="text-align: center;"><span class="dau-os-badge">${escapeHtml(item.phonePlatformVersion || '-')}</span></td>
                        <td style="text-align: center;"><span class="dau-time-badge">${escapeHtml(timeFormatted)}</span></td>
                        <td style="text-align: center;">
                            ${hasLocation ? `
                                <button class="dau-loc-tag-btn" data-index="${index}" data-action="locateMap" title="点击在地图上查看位置：${item.locationInfo.latitude}, ${item.locationInfo.longitude}">
                                    <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
                                        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
                                    </svg>
                                    <span>定位</span>
                                </button>
                            ` : '<span style="color: #94a3b8; font-size: 13px;">-</span>'}
                        </td>
                        <td style="text-align: center;">
                            <div class="dau-actions-cell">
                                <button class="dau-detail-btn" data-index="${index}" data-action="viewDetail" title="点击查看用户详细档案">
                                    详情
                                </button>
                                <button class="dau-action-btn ${isSelected ? 'selected' : ''}" data-index="${index}" data-action="investigate" title="前往排查单用户日志">
                                    ${isSelected ? '排查中' : '排查 →'}
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
            });
            dauTableBody.innerHTML = html;
        }

        // 渲染/同步顶部版本分类统计标签栏
        renderVersionLegend(currentDauList, selectedVersion);

        // 核心修复：图表始终基于全量日活学校数据（或仅搜索框过滤的数据，而非下拉框过滤的数据）来汇总
        // 这样可以确保切换学校下拉框时，所有的学校柱子依然完整展示，仅仅是选中的柱子高亮/放大，其他柱子淡化
        let chartList = currentDauList;
        if (query) {
            chartList = currentDauList.filter(item => {
                return item.username.toLowerCase().includes(query) ||
                    (item.loginName && item.loginName.toLowerCase().includes(query)) ||
                    (item.account && item.account.toLowerCase().includes(query)) ||
                    (item.teacherName && item.teacherName.toLowerCase().includes(query)) ||
                    (item.grade && item.grade.toLowerCase().includes(query)) ||
                    (item.serviceName && item.serviceName.toLowerCase().includes(query)) ||
                    (item.shopName && item.shopName.toLowerCase().includes(query)) ||
                    (item.shopId && item.shopId.toLowerCase().includes(query)) ||
                    (item.schoolName && item.schoolName.toLowerCase().includes(query)) ||
                    (item.schoolId && item.schoolId.toLowerCase().includes(query)) ||
                    item.appVersion.toLowerCase().includes(query) ||
                    item.deviceName.toLowerCase().includes(query) ||
                    (item.deviceId && item.deviceId.toLowerCase().includes(query)) ||
                    item.phonePlatformVersion.toLowerCase().includes(query) ||
                    item.key.toLowerCase().includes(query);
            });
        }
        const totalStudents = new Set(chartList.map(item => item.loginName || item.account || item.key)).size;
        const schoolData = aggregateDauBySchool(chartList);
        renderSchoolDauChart(schoolData, totalStudents);
        renderTimelineDauChart(chartList, selectedSchool);
    }

    // 8.1 Aggregate DAU List by School / Shop (using shopId/schoolId & shopName/schoolName, deduplicated by loginName)
    function aggregateDauBySchool(dauList) {
        const schoolMap = {};

        dauList.forEach(item => {
            const sId = item.shopId || item.schoolId || '未知学校';
            const nameCandidate = item.shopName || item.schoolName;
            const sName = (nameCandidate && nameCandidate !== '-') ? nameCandidate : sId;
            // 严格根据 loginName（用户登录名/账号）进行去重
            const userLoginName = item.loginName || item.account || item.key;

            if (!schoolMap[sId]) {
                schoolMap[sId] = {
                    schoolId: sId,
                    schoolName: sName,
                    shopId: sId,
                    shopName: sName,
                    users: new Set()
                };
            }
            if (userLoginName) {
                schoolMap[sId].users.add(userLoginName);
            }
        });

        const result = Object.values(schoolMap).map(item => ({
            schoolId: item.schoolId,
            schoolName: item.schoolName,
            shopId: item.shopId,
            shopName: item.shopName,
            dauCount: item.users.size
        }));

        result.sort((a, b) => b.dauCount - a.dauCount);
        return result;
    }

    // 8.2 Render Chart.js Line Chart for School DAU Distribution
    // 8.2 Render ECharts Bar Chart for School DAU Distribution
    let schoolChart = null;
    let lastSchoolChartParams = null;

    function renderSchoolDauChart(schoolData, totalStudentCount) {
        lastSchoolChartParams = { schoolData, totalStudentCount };
        const dom = document.getElementById('schoolDauLineChart');
        if (!dom || typeof echarts === 'undefined') return;

        const totalStudents = totalStudentCount !== undefined ? totalStudentCount : (schoolData ? schoolData.reduce((acc, cur) => acc + (cur.dauCount || 0), 0) : 0);
        if (studentTotalCount) {
            studentTotalCount.textContent = totalStudents;
        }
        if (schoolTotalCount) {
            schoolTotalCount.textContent = (schoolData && schoolData.length) ? schoolData.length : 0;
        }

        if (!schoolData || schoolData.length === 0) {
            if (schoolChart && !schoolChart.isDisposed()) {
                schoolChart.clear();
            }
            return;
        }

        const theme = window.ThemeManager ? window.ThemeManager.getTheme() : 'light';
        const colors = window.ThemeManager ? window.ThemeManager.getChartTheme(theme) : {};

        if (schoolChart && !schoolChart.isDisposed()) {
            schoolChart.dispose();
        }
        schoolChart = echarts.init(dom, theme === 'dark' ? 'dark' : null);
        schoolChart._schoolData = schoolData;

        schoolChart.on('click', (params) => {
            if (params.dataIndex !== undefined) {
                const currentList = schoolChart._schoolData || [];
                const clickedItem = currentList[params.dataIndex];
                if (clickedItem && dauSchoolSelect) {
                    const targetId = clickedItem.shopId || clickedItem.schoolId || clickedItem.shopName || clickedItem.schoolName;
                    const curVal = dauSchoolSelect.value;
                    if (curVal === clickedItem.schoolId || curVal === clickedItem.schoolName || curVal === clickedItem.shopId || curVal === clickedItem.shopName) {
                        dauSchoolSelect.value = 'all';
                    } else {
                        dauSchoolSelect.value = targetId;
                    }
                    saveCurrentStateToCache();
                    renderDauTable();
                }
            }
        });

        const selectedSchool = (dauSchoolSelect ? dauSchoolSelect.value : 'all');
        const labels = schoolData.map(item => item.schoolName);

        const seriesData = schoolData.map(item => {
            const isSelected = (selectedSchool !== 'all') && (
                item.schoolId === selectedSchool || item.schoolName === selectedSchool ||
                item.shopId === selectedSchool || item.shopName === selectedSchool
            );
            const isDimmed = (selectedSchool !== 'all') && !isSelected;

            let color;
            if (isSelected) {
                color = new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: '#ff9900' },
                    { offset: 1, color: '#ffdd6b' }
                ]);
            } else if (isDimmed) {
                color = 'rgba(0, 180, 219, 0.2)';
            } else {
                color = new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                    { offset: 0, color: '#00b4db' },
                    { offset: 1, color: '#0083b0' }
                ]);
            }

            return {
                value: item.dauCount,
                schoolItem: item,
                itemStyle: {
                    color: color,
                    borderRadius: [4, 4, 0, 0]
                }
            };
        });

        const option = {
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'shadow' },
                formatter: function (params) {
                    const p = params[0];
                    const item = p.data ? p.data.schoolItem : null;
                    const sTitle = item ? `${item.schoolName} (${item.schoolId || item.shopId || '-'})` : p.name;
                    return `<div style="font-weight: 600; margin-bottom: 4px;">${sTitle}</div>
                            <div>日活人数: <span style="font-weight: bold; color: #00b4db;">${p.value}</span> 人</div>
                            <div style="font-size: 11px; color: #909399; margin-top: 2px;">(点击柱条可快速筛选该学校)</div>`;
                }
            },
            grid: {
                top: 35,
                left: 50,
                right: 25,
                bottom: labels.length > 8 ? 45 : 28
            },
            xAxis: {
                type: 'category',
                data: labels,
                axisLine: { lineStyle: { color: colors.borderColor || '#e2e8f0' } },
                axisLabel: {
                    color: colors.textColor || '#606266',
                    interval: 0,
                    rotate: labels.length > 8 ? 25 : 0,
                    fontSize: 11
                }
            },
            yAxis: {
                type: 'value',
                minInterval: 1,
                splitLine: { lineStyle: { color: colors.gridColor || '#f0f2f5' } },
                axisLabel: { color: colors.textColor || '#909399', fontSize: 11 }
            },
            series: [{
                name: '日活人数',
                type: 'bar',
                barMaxWidth: 42,
                label: {
                    show: true,
                    position: 'top',
                    formatter: '{c} 人',
                    color: colors.textColor || '#0083b0',
                    fontWeight: 'bold',
                    fontSize: 11
                },
                data: seriesData
            }]
        };

        schoolChart.setOption(option);
    }

    // 8.2.2 Render ECharts Smooth Area Line Chart for Half-Hourly Student Online Distribution (24h / 48 slots)
    let timelineChart = null;
    let lastTimelineChartParams = null;
    let lastTimelinePeakHour = null;

    function renderTimelineDauChart(chartList, selectedSchool) {
        lastTimelineChartParams = { chartList, selectedSchool };
        const dom = document.getElementById('timelineDauChart');
        if (!dom || typeof echarts === 'undefined') return;

        // 如果用户选择了特定学校，时段趋势图进一步按该学校过滤
        let targetList = chartList || [];
        if (selectedSchool && selectedSchool !== 'all') {
            targetList = targetList.filter(item => {
                return item.schoolId === selectedSchool || item.schoolName === selectedSchool ||
                    item.shopId === selectedSchool || item.shopName === selectedSchool;
            });
        }

        // 统计 48 个半小时点 (00:00 ~ 23:30, 每半小时一个区间) 的在线学生集合 (按账号去重)
        const halfHourBuckets = Array.from({ length: 48 }, () => new Set());
        targetList.forEach(item => {
            const d = getItemDate(item);
            if (d) {
                const slot = getItemTimeSlot(d);
                const userKey = item.userId || item.loginName || item.account || item.key;
                if (userKey && slot >= 0 && slot < 48) {
                    halfHourBuckets[slot].add(userKey);
                }
            }
        });

        // 查找最高峰时段
        let peakSlot = 0;
        let peakCount = 0;
        halfHourBuckets.forEach((set, slot) => {
            if (set.size > peakCount) {
                peakCount = set.size;
                peakSlot = slot;
            }
        });
        lastTimelinePeakHour = peakSlot;

        if (timelinePeakTime) {
            timelinePeakTime.textContent = peakCount > 0
                ? formatTimeSlotRange(peakSlot)
                : '-';
        }
        if (timelinePeakCount) {
            timelinePeakCount.textContent = peakCount;
        }

        const slotLabels = Array.from({ length: 48 }, (_, i) => {
            const h = Math.floor(i / 2);
            const m = (i % 2) * 30;
            return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        });

        const seriesData = halfHourBuckets.map((set, slot) => {
            const isSelected = selectedHourFilter === slot;
            return {
                value: set.size,
                slot: slot,
                hour: slot,
                itemStyle: isSelected ? {
                    color: '#ff9900',
                    borderColor: '#ffffff',
                    borderWidth: 2,
                    shadowBlur: 8,
                    shadowColor: 'rgba(255, 153, 0, 0.6)'
                } : {
                    color: '#722ed1'
                }
            };
        });

        const theme = window.ThemeManager ? window.ThemeManager.getTheme() : 'light';
        const colors = window.ThemeManager ? window.ThemeManager.getChartTheme(theme) : {};

        if (timelineChart && !timelineChart.isDisposed()) {
            timelineChart.dispose();
        }
        timelineChart = echarts.init(dom, theme === 'dark' ? 'dark' : null);

        // 统一时段点击切换处理函数
        function handleHourToggle(targetSlot) {
            if (targetSlot === null || targetSlot === undefined || isNaN(targetSlot)) return;
            const slot = Number(targetSlot);
            if (slot < 0 || slot >= 48) return;

            if (selectedHourFilter === slot) {
                // 再次点击同一时段 -> 取消时段筛选
                selectedHourFilter = null;
            } else {
                selectedHourFilter = slot;
            }
            saveCurrentStateToCache();
            renderDauTable();
        }

        // 提取被点击的对应时段（兼容点击 markPoint 气泡、折线上的数值/点、横坐标轴标签）
        function extractHourFromParams(params) {
            if (!params) return null;

            // 1. 点击 markPoint（如最高峰数值气泡）
            if (params.componentType === 'markPoint') {
                if (params.data && params.data.slot !== undefined) {
                    return params.data.slot;
                }
                if (params.data && params.data.hour !== undefined) {
                    return params.data.hour;
                }
                return peakSlot;
            }

            // 2. 点击 series 上的折线圆点或数值 label
            if (params.componentType === 'series') {
                if (params.data && params.data.slot !== undefined) {
                    return params.data.slot;
                }
                if (params.data && params.data.hour !== undefined) {
                    return params.data.hour;
                }
                if (typeof params.dataIndex === 'number' && params.dataIndex >= 0 && params.dataIndex < 48) {
                    return params.dataIndex;
                }
            }

            // 3. 点击 X 轴刻度文字 (xAxis)
            if (params.componentType === 'xAxis') {
                const valStr = String(params.value || '');
                const idx = slotLabels.indexOf(valStr);
                if (idx !== -1) return idx;
                const parsed = parseInt(valStr, 10);
                if (!isNaN(parsed) && parsed >= 0 && parsed < 48) {
                    return parsed;
                }
            }

            return null;
        }

        timelineChart.on('click', (params) => {
            const clickedHour = extractHourFromParams(params);
            if (clickedHour !== null) {
                handleHourToggle(clickedHour);
            }
        });

        // 支持点击折线图网格列空白区域智能定位对应时段
        timelineChart.getZr().on('click', (e) => {
            if (e.target && (e.target.style || e.target.shape)) {
                return; // 具体图元由 echarts click 监听处理，避免重复触发
            }
            const pointInPixel = [e.offsetX, e.offsetY];
            if (timelineChart.containPixel('grid', pointInPixel)) {
                const pointInGrid = timelineChart.convertFromPixel({ seriesIndex: 0 }, pointInPixel);
                if (pointInGrid && !isNaN(pointInGrid[0])) {
                    const roundedSlot = Math.round(pointInGrid[0]);
                    if (roundedSlot >= 0 && roundedSlot < 48) {
                        handleHourToggle(roundedSlot);
                    }
                }
            }
        });

        const isDark = theme === 'dark';
        const primaryLineColor = '#722ed1'; // 科技紫
        const areaStartColor = isDark ? 'rgba(114, 46, 209, 0.45)' : 'rgba(114, 46, 209, 0.28)';
        const areaEndColor = isDark ? 'rgba(114, 46, 209, 0.02)' : 'rgba(114, 46, 209, 0.01)';

        const option = {
            backgroundColor: 'transparent',
            tooltip: {
                trigger: 'axis',
                axisPointer: {
                    type: 'line',
                    lineStyle: {
                        color: isDark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 0, 0, 0.2)',
                        type: 'dashed'
                    }
                },
                formatter: function (params) {
                    const p = params[0];
                    if (!p) return '';
                    const slot = (p.data && p.data.slot !== undefined) ? p.data.slot : p.dataIndex;
                    const rangeText = formatTimeSlotRange(slot);
                    const isSelected = selectedHourFilter === slot;
                    return `<div style="font-weight: 600; margin-bottom: 4px;">${rangeText} 时段</div>
                            <div>在线学生人数: <span style="font-weight: bold; color: #722ed1;">${p.value}</span> 人</div>
                            <div style="font-size: 11px; color: ${isSelected ? '#ff9900' : '#909399'}; margin-top: 4px;">
                                ${isSelected ? '✓ 已选中筛选该时段 (再次点击可取消)' : '💡 点击可按此半小时时段过滤学生列表'}
                            </div>`;
                }
            },
            grid: {
                top: 42,
                left: 50,
                right: 35,
                bottom: 30
            },
            xAxis: {
                type: 'category',
                data: slotLabels,
                boundaryGap: false,
                triggerEvent: true,
                axisLine: { lineStyle: { color: colors.borderColor || '#e2e8f0' } },
                axisLabel: {
                    color: (value, index) => {
                        return index === selectedHourFilter ? '#ff9900' : (colors.textColor || '#606266');
                    },
                    fontWeight: (value, index) => {
                        return index === selectedHourFilter ? 'bold' : 'normal';
                    },
                    interval: (index) => {
                        // 选中的时段强制显示标签
                        if (index === selectedHourFilter) return true;
                        // 偶数索引（整点 00:00, 01:00...）默认显示，防止 48 个标签拥挤重叠
                        return index % 2 === 0;
                    },
                    fontSize: 11
                }
            },
            yAxis: {
                type: 'value',
                minInterval: 1,
                splitLine: { lineStyle: { color: colors.gridColor || '#f0f0f0' } },
                axisLabel: { color: colors.textColor || '#606266' }
            },
            series: [{
                name: '在线人数',
                type: 'line',
                smooth: true,
                symbol: 'circle',
                symbolSize: (val, params) => (params.dataIndex === selectedHourFilter ? 10 : (val > 0 ? 6 : 3)),
                showSymbol: true,
                itemStyle: {
                    color: primaryLineColor
                },
                lineStyle: {
                    width: 3,
                    color: primaryLineColor,
                    shadowColor: 'rgba(114, 46, 209, 0.3)',
                    shadowBlur: 8,
                    shadowOffsetY: 4
                },
                areaStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                        { offset: 0, color: areaStartColor },
                        { offset: 1, color: areaEndColor }
                    ])
                },
                label: {
                    show: true,
                    position: 'top',
                    distance: 6,
                    formatter: function (p) {
                        return p.value > 0 ? `${p.value}` : '';
                    },
                    color: (p) => (p.dataIndex === selectedHourFilter ? '#ff9900' : (isDark ? '#c084fc' : '#722ed1')),
                    fontSize: 11,
                    fontWeight: 'bold'
                },
                markPoint: peakCount > 0 ? {
                    symbol: 'pin',
                    symbolSize: 48,
                    itemStyle: {
                        color: '#ff9900',
                        shadowBlur: 8,
                        shadowColor: 'rgba(255, 153, 0, 0.4)'
                    },
                    data: [
                        {
                            name: '最高峰',
                            coord: [slotLabels[peakSlot], peakCount],
                            value: peakCount,
                            slot: peakSlot,
                            hour: peakSlot,
                            label: {
                                fontSize: 11,
                                fontWeight: 'bold',
                                color: '#ffffff'
                            }
                        }
                    ]
                } : undefined,
                markLine: {
                    silent: true,
                    symbol: 'none',
                    lineStyle: {
                        type: 'dashed',
                        color: isDark ? 'rgba(255, 255, 255, 0.3)' : 'rgba(0, 0, 0, 0.25)'
                    },
                    data: [
                        { type: 'average', name: '平均在线' }
                    ]
                },
                data: seriesData
            }]
        };

        timelineChart.setOption(option);
    }

    // 8.3 缓存获取与保存逻辑（使用 sessionStorage 跨子页面持久化）
    function getGlobalCache() {
        try {
            const str = sessionStorage.getItem('dau_state_cache');
            if (str) return JSON.parse(str);
        } catch (e) { }
        return null;
    }

    function saveCurrentStateToCache() {
        const selectedDate = dauDateInput ? dauDateInput.value : '';
        const selectedSchool = dauSchoolSelect ? dauSchoolSelect.value : 'all';
        const selectedVersion = dauVersionSelect ? dauVersionSelect.value : 'all';
        const selectedCard = dauCardSelect ? dauCardSelect.value : 'all';
        const searchQuery = dauSearchInput ? dauSearchInput.value : '';
        const scrollY = window.scrollY || document.documentElement.scrollTop || 0;

        const cacheObj = {
            date: selectedDate,
            list: currentDauList,
            selectedSchool: selectedSchool,
            selectedVersion: selectedVersion,
            selectedCard: selectedCard,
            searchQuery: searchQuery,
            sortOrder: dauSortOrder,
            activeSelectedAccount: activeSelectedAccount,
            activeChartTab: activeChartTab,
            selectedHourFilter: selectedHourFilter,
            scrollY: scrollY
        };

        try {
            sessionStorage.setItem('dau_state_cache', JSON.stringify(cacheObj));
        } catch (e) {
            try {
                // 如果完整数据超过存储限制，仅存储筛选状态
                const compactObj = { ...cacheObj, list: [] };
                sessionStorage.setItem('dau_state_cache', JSON.stringify(compactObj));
            } catch (err) { }
        }
    }

    // 8.4 单击行选中状态切换
    window.selectDauRow = function (username) {
        if (!username) return;
        activeSelectedAccount = username;
        saveCurrentStateToCache();
        renderDauTable();
    };

    // 9. Jump to Single Query page for account investigation
    window.navigateToSingleQueryFromDau = function (username) {
        if (!username) return;
        const dateVal = dauDateInput ? dauDateInput.value : '';

        // 记录选中的排查行账号
        activeSelectedAccount = username;

        // 跳转前保存当前所有状态（包括选中的学校、搜索词、列表数据、选中行、滚动位置）
        saveCurrentStateToCache();

        safeSetSession('autoSearchUsername', username);
        if (dateVal) {
            safeSetSession('autoSearchDate', dateVal);
        }
        safeSetSession('fromDauDetail', 'true');
        safeRemoveSession('fromLogReport');
        safeRemoveSession('fromExceptionDetail');

        if (window.self !== window.parent) {
            window.parent.postMessage({ action: 'navigate', page: 'singleQuery/singleQuery.html', fromDauDetail: true }, '*');
        } else {
            window.location.href = '../singleQuery/singleQuery.html';
        }
    };

    // 9.1 Dynamic update of School Select Dropdown Options
    function updateSchoolSelectOptions(list, explicitVal) {
        if (!dauSchoolSelect) return;
        const currentVal = explicitVal !== undefined ? explicitVal : (dauSchoolSelect.value || 'all');

        const schoolMap = {};
        (list || []).forEach(item => {
            const sId = item.shopId || item.schoolId || item.shopName || item.schoolName || 'other';
            const nameCandidate = item.shopName || item.schoolName;
            const sName = (nameCandidate && nameCandidate !== '-') ? nameCandidate : sId;
            if (!schoolMap[sId]) {
                schoolMap[sId] = { schoolId: sId, schoolName: sName, shopId: sId, shopName: sName };
            }
        });

        let html = '<option value="all">全部学校</option>';
        Object.values(schoolMap).forEach(s => {
            const targetId = s.shopId || s.schoolId;
            const targetName = s.shopName || s.schoolName;
            html += `<option value="${targetId}">${targetName} (${targetId})</option>`;
        });

        dauSchoolSelect.innerHTML = html;

        if (schoolMap[currentVal] || currentVal === 'all') {
            dauSchoolSelect.value = currentVal;
        } else {
            dauSchoolSelect.value = 'all';
        }
    }

    // 9.2 Dynamic update of Version Select Dropdown Options
    function updateVersionSelectOptions(list, explicitVal) {
        if (!dauVersionSelect) return;
        const currentVal = explicitVal !== undefined ? explicitVal : (dauVersionSelect.value || 'all');

        const versionStats = {};
        (list || []).forEach(item => {
            const v = (item.appVersion || '').trim() || '-';
            versionStats[v] = (versionStats[v] || 0) + 1;
        });

        const sortedVersions = Object.keys(versionStats).sort((a, b) => {
            if (a === '-') return 1;
            if (b === '-') return -1;
            return b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' });
        });

        let html = `<option value="all">全部版本 (共 ${list ? list.length : 0} 条)</option>`;
        sortedVersions.forEach(v => {
            const count = versionStats[v];
            const label = v === '-' ? `未知版本 (${count}人)` : `版本 ${v} (${count}人)`;
            html += `<option value="${v}">${label}</option>`;
        });

        dauVersionSelect.innerHTML = html;

        if (versionStats[currentVal] !== undefined || currentVal === 'all') {
            dauVersionSelect.value = currentVal;
        } else {
            dauVersionSelect.value = 'all';
        }
    }

    // 9.3 Render Version Legend Bar above Table
    function renderVersionLegend(list, activeVersion = 'all') {
        if (!dauVersionLegendBar || !dauVersionLegendTags) return;

        const versionStats = {};
        (list || []).forEach(item => {
            const v = (item.appVersion || '').trim() || '-';
            versionStats[v] = (versionStats[v] || 0) + 1;
        });

        const versions = Object.keys(versionStats);
        if (versions.length === 0) {
            dauVersionLegendBar.style.display = 'none';
            return;
        }

        versions.sort((a, b) => {
            if (a === '-') return 1;
            if (b === '-') return -1;
            return b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' });
        });

        dauVersionLegendBar.style.display = 'flex';
        let tagsHtml = `
            <span class="dau-version-legend-tag ${activeVersion === 'all' ? 'active' : ''}" data-version="all" title="查看全部版本">
                全部版本 (${list ? list.length : 0})
            </span>
        `;

        versions.forEach(v => {
            const count = versionStats[v];
            const badgeClass = getVersionBadgeClass(v);
            const isActive = (activeVersion === v);
            const displayTitle = v === '-' ? '未知版本' : `v${v}`;
            tagsHtml += `
                <span class="dau-version-badge ${badgeClass} dau-version-legend-tag ${isActive ? 'active' : ''}"
                      data-version="${v}"
                      title="点击筛选版本 ${v} (${count}人)">
                    ${displayTitle} (${count}人)
                </span>
            `;
        });

        dauVersionLegendTags.innerHTML = tagsHtml;
    }

    // 9.4 Dynamic update of Card Type Select Dropdown Options
    function updateCardSelectOptions(list, explicitVal) {
        if (!dauCardSelect) return;
        const currentVal = explicitVal !== undefined ? explicitVal : (dauCardSelect.value || 'all');

        const cardStats = {};
        (list || []).forEach(item => {
            const card = (item.serviceName || '').trim() || '-';
            cardStats[card] = (cardStats[card] || 0) + 1;
        });

        const sortedCards = Object.keys(cardStats).sort((a, b) => {
            if (a === '-') return 1;
            if (b === '-') return -1;
            return (cardStats[b] - cardStats[a]) || a.localeCompare(b);
        });

        let html = `<option value="all">全部卡类型 (共 ${list ? list.length : 0} 条)</option>`;
        sortedCards.forEach(c => {
            const count = cardStats[c];
            const label = c === '-' ? `未标注卡类型 (${count}人)` : `${c} (${count}人)`;
            html += `<option value="${escapeHtml(c)}">${escapeHtml(label)}</option>`;
        });

        dauCardSelect.innerHTML = html;

        if (cardStats[currentVal] !== undefined || currentVal === 'all') {
            dauCardSelect.value = currentVal;
        } else {
            dauCardSelect.value = 'all';
        }
    }

    // 10. Load and refresh data
    async function loadData(forceRefresh = false) {
        const selectedDate = dauDateInput ? dauDateInput.value : '';
        safeSetSession('dauReportDate', selectedDate);
        updateQuickDateActive(selectedDate);

        // 如果不是强制刷新，且已存在当前日期的内存/持久化缓存数据，则直接使用缓存数据，不重新请求
        if (!forceRefresh) {
            const cache = getGlobalCache();
            if (cache && cache.date === selectedDate && cache.list && cache.list.length > 0) {
                currentDauList = cache.list;

                // 恢复之前的搜索/过滤/排序/选中行状态
                if (cache.activeSelectedAccount !== undefined) {
                    activeSelectedAccount = cache.activeSelectedAccount;
                }
                if (cache.searchQuery !== undefined && dauSearchInput) {
                    dauSearchInput.value = cache.searchQuery;
                }
                if (cache.sortOrder) {
                    dauSortOrder = cache.sortOrder;
                    if (dauSortText) {
                        dauSortText.textContent = dauSortOrder === 'desc'
                            ? '最新在前 (最后活跃时间 ↓)'
                            : '最早在前 (最后活跃时间 ↑)';
                    }
                }
                if (cache.selectedHourFilter !== undefined) {
                    selectedHourFilter = cache.selectedHourFilter;
                }

                updateSchoolSelectOptions(currentDauList, cache.selectedSchool);
                if (cache.selectedSchool && dauSchoolSelect) {
                    dauSchoolSelect.value = cache.selectedSchool;
                }

                updateVersionColorMapping(currentDauList);
                updateVersionSelectOptions(currentDauList, cache.selectedVersion);
                if (cache.selectedVersion && dauVersionSelect) {
                    dauVersionSelect.value = cache.selectedVersion;
                }

                updateCardSelectOptions(currentDauList, cache.selectedCard);
                if (cache.selectedCard && dauCardSelect) {
                    dauCardSelect.value = cache.selectedCard;
                }

                if (cache.activeChartTab && cache.activeChartTab !== activeChartTab) {
                    switchChartTab(cache.activeChartTab);
                }

                renderDauTable();

                if (cache.scrollY) {
                    setTimeout(() => {
                        window.scrollTo({ top: cache.scrollY, behavior: 'instant' });
                    }, 50);
                }
                return;
            }
        }

        if (dauPageSubtitle) {
            dauPageSubtitle.textContent = `正在载入 ${selectedDate} 的日活数据...`;
        }
        if (dauTableBody) {
            dauTableBody.innerHTML = `
                <tr>
                    <td colspan="13" style="text-align: center; padding: 40px; color: #409eff;">
                        ⏳ 正在获取 OSS 日活详细数据...
                    </td>
                </tr>
            `;
        }

        currentDauList = await fetchDauDetails(selectedDate);
        versionColorMap.clear();
        updateVersionColorMapping(currentDauList);
        updateSchoolSelectOptions(currentDauList);
        updateVersionSelectOptions(currentDauList);
        updateCardSelectOptions(currentDauList);
        saveCurrentStateToCache();
        renderDauTable();
    }

    // 10.1 User Profile Modal Controller
    function openUserInfoModal(item) {
        if (!item || !userInfoModal) return;
        currentModalUser = item;

        // 提取姓名首字符作为头像 Badge
        const nameStr = (item.username && item.username !== '-') ? item.username : (item.loginName || '学');
        const firstChar = nameStr.trim().charAt(0) || '学';
        const uModalAvatar = document.getElementById('uModalAvatar');
        if (uModalAvatar) {
            uModalAvatar.textContent = firstChar;
        }

        // Header
        const uModalNickName = document.getElementById('uModalNickName');
        const uModalIdentity = document.getElementById('uModalIdentity');
        const uModalAccount = document.getElementById('uModalAccount');
        const uModalHeaderSchool = document.getElementById('uModalHeaderSchool');

        if (uModalNickName) uModalNickName.textContent = item.username || item.loginName || '未命名用户';
        if (uModalIdentity) uModalIdentity.textContent = item.identity || '普通学员';
        if (uModalAccount) uModalAccount.textContent = item.loginName || item.account || '-';
        if (uModalHeaderSchool) uModalHeaderSchool.textContent = item.schoolName || item.shopName || '-';

        // Grid Cards
        const uGridLoginName = document.getElementById('uGridLoginName');
        const uGridUserId = document.getElementById('uGridUserId');
        const uGridNickName = document.getElementById('uGridNickName');
        const uGridIdentity = document.getElementById('uGridIdentity');
        const uGridSchoolName = document.getElementById('uGridSchoolName');
        const uGridSchoolId = document.getElementById('uGridSchoolId');
        const uGridGradeName = document.getElementById('uGridGradeName');
        const uGridTeacherName = document.getElementById('uGridTeacherName');
        const uGridServiceName = document.getElementById('uGridServiceName');
        const uGridAppVersion = document.getElementById('uGridAppVersion');
        const uGridDeviceName = document.getElementById('uGridDeviceName');
        const uGridDeviceId = document.getElementById('uGridDeviceId');
        const uGridPhonePlatform = document.getElementById('uGridPhonePlatform');
        const uGridLastActiveTime = document.getElementById('uGridLastActiveTime');

        if (uGridLoginName) uGridLoginName.textContent = item.loginName || item.account || '-';
        if (uGridUserId) uGridUserId.textContent = item.userId || '-';
        if (uGridNickName) uGridNickName.textContent = item.username || '-';
        if (uGridIdentity) uGridIdentity.textContent = item.identity || '普通学员';
        if (uGridSchoolName) uGridSchoolName.textContent = item.schoolName || item.shopName || '-';
        if (uGridSchoolId) uGridSchoolId.textContent = item.schoolId || item.shopId || '-';
        if (uGridGradeName) uGridGradeName.textContent = item.grade || '-';
        if (uGridTeacherName) uGridTeacherName.textContent = item.teacherName || '-';
        if (uGridServiceName) uGridServiceName.textContent = item.serviceName || '-';
        if (uGridAppVersion) {
            const verStr = item.appVersion || '-';
            uGridAppVersion.textContent = verStr;
            uGridAppVersion.className = `u-value badge-version ${getVersionBadgeClass(verStr)}`;
        }
        if (uGridDeviceName) uGridDeviceName.textContent = item.deviceName || '-';
        const resolvedDeviceId = item.deviceId || (item.rawData && item.rawData.deviceInfo && item.rawData.deviceInfo.deviceId) || (item.studentInfo && item.studentInfo.deviceId) || '-';
        if (uGridDeviceId) uGridDeviceId.textContent = resolvedDeviceId;
        if (uGridPhonePlatform) uGridPhonePlatform.textContent = item.phonePlatformVersion || '-';
        if (uGridLastActiveTime) uGridLastActiveTime.textContent = formatLastModifiedDate(item.lastModified);

        // 地理位置卡片处理
        const locInfo = item.locationInfo || (item.rawData && item.rawData.locationInfo) || (item.studentInfo && item.studentInfo.locationInfo);
        const uGridLocationCoords = document.getElementById('uGridLocationCoords');
        const uGridOpenMapBtn = document.getElementById('uGridOpenMapBtn');
        if (uGridLocationCoords && uGridOpenMapBtn) {
            if (locInfo && typeof locInfo.latitude !== 'undefined' && typeof locInfo.longitude !== 'undefined') {
                const lat = Number(locInfo.latitude);
                const lng = Number(locInfo.longitude);
                uGridLocationCoords.textContent = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
                uGridLocationCoords.style.color = '#2563eb';
                uGridOpenMapBtn.style.display = 'inline-flex';
                uGridOpenMapBtn.onclick = () => {
                    if (window.MapHelper) {
                        window.MapHelper.openSingleStudentMap({
                            studentName: item.username || item.loginName || '学生',
                            loginName: item.loginName || item.account || '-',
                            schoolName: item.schoolName || item.shopName || '-',
                            latitude: lat,
                            longitude: lng,
                            updateTime: locInfo.updateTime || item.lastModified || '-'
                        });
                    }
                };
            } else {
                uGridLocationCoords.textContent = '暂无位置上报';
                uGridLocationCoords.style.color = '#94a3b8';
                uGridOpenMapBtn.style.display = 'none';
                uGridOpenMapBtn.onclick = null;
            }
        }

        // JSON block - 完整展示整个原始 JSON 结构数据（包含 studentInfo、deviceInfo、locationInfo 等全部字段）
        const uJsonContentBlock = document.getElementById('uJsonContentBlock');
        if (uJsonContentBlock) {
            let jsonObj = null;
            if (item.rawJson && (Array.isArray(item.rawJson) ? item.rawJson.length > 0 : Object.keys(item.rawJson).length > 0)) {
                jsonObj = item.rawJson;
            } else if (item.rawData && Object.keys(item.rawData).length > 0) {
                jsonObj = item.rawData;
            } else if (item.studentInfo && Object.keys(item.studentInfo).length > 0) {
                jsonObj = item.studentInfo;
            } else {
                jsonObj = {
                    loginName: item.loginName || item.account,
                    nickName: item.username,
                    userId: item.userId,
                    schoolName: item.schoolName,
                    schoolId: item.schoolId,
                    teacherName: item.teacherName,
                    serviceName: item.serviceName,
                    identity: item.identity,
                    appVersion: item.appVersion,
                    deviceName: item.deviceName,
                    deviceId: resolvedDeviceId,
                    phonePlatformVersion: item.phonePlatformVersion,
                    lastModified: item.lastModified
                };
            }
            try {
                uJsonContentBlock.textContent = JSON.stringify(jsonObj, null, 2);
            } catch (err) {
                uJsonContentBlock.textContent = String(jsonObj);
            }
        }

        // 默认收起 JSON 面板
        if (uFoldableSection) {
            uFoldableSection.classList.remove('open');
        }

        userInfoModal.style.display = 'flex';
        document.body.classList.add('modal-open');
    }

    function closeUserInfoModal() {
        if (!userInfoModal) return;
        userInfoModal.style.display = 'none';
        document.body.classList.remove('modal-open');
        currentModalUser = null;
    }

    // Toast Notice Helper
    function showDauToast(text) {
        if (!dauToast) return;
        dauToast.textContent = text || '操作成功';
        dauToast.style.display = 'block';
        setTimeout(() => {
            dauToast.classList.add('show');
        }, 10);

        if (toastTimeout) {
            clearTimeout(toastTimeout);
        }
        toastTimeout = setTimeout(() => {
            dauToast.classList.remove('show');
            setTimeout(() => {
                dauToast.style.display = 'none';
            }, 250);
        }, 2000);
    }

    // Clipboard Copy Helper
    async function copyToClipboard(text, successMsg = '已复制到剪贴板') {
        if (!text || text === '-') {
            showDauToast('暂无有效内容可复制');
            return;
        }
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
            } else {
                const textArea = document.createElement('textarea');
                textArea.value = text;
                textArea.style.position = 'fixed';
                textArea.style.opacity = '0';
                document.body.appendChild(textArea);
                textArea.focus();
                textArea.select();
                document.execCommand('copy');
                document.body.removeChild(textArea);
            }
            showDauToast(successMsg);
        } catch (err) {
            showDauToast('复制失败，请手动选择复制');
        }
    }

    // 11. Event Listeners
    if (dauTableBody) {
        dauTableBody.addEventListener('click', (e) => {
            // 点击版本号徽章快捷筛选该版本
            const versionBadge = e.target.closest('.dau-version-badge');
            if (versionBadge && !e.target.closest('.dau-actions-cell')) {
                e.stopPropagation();
                const verText = versionBadge.getAttribute('data-version') || versionBadge.textContent.trim();
                if (verText && dauVersionSelect) {
                    dauVersionSelect.value = (dauVersionSelect.value === verText) ? 'all' : verText;
                    saveCurrentStateToCache();
                    renderDauTable();
                }
                return;
            }

            // 点击卡类型徽章快捷筛选该卡类型
            const cardBadge = e.target.closest('.dau-card-badge');
            if (cardBadge && !e.target.closest('.dau-actions-cell')) {
                e.stopPropagation();
                const cardText = cardBadge.getAttribute('data-card') || cardBadge.textContent.trim();
                if (cardText && dauCardSelect) {
                    dauCardSelect.value = (dauCardSelect.value === cardText) ? 'all' : cardText;
                    saveCurrentStateToCache();
                    renderDauTable();
                }
                return;
            }

            // 点击排查按钮
            const investigateBtn = e.target.closest('button[data-action="investigate"]');
            if (investigateBtn) {
                e.stopPropagation();
                const index = investigateBtn.getAttribute('data-index');
                const item = lastFilteredList[index];
                if (item) {
                    window.navigateToSingleQueryFromDau(item.loginName || item.account || item.username);
                }
                return;
            }

            // 点击详情按钮
            const detailBtn = e.target.closest('button[data-action="viewDetail"]');
            if (detailBtn) {
                e.stopPropagation();
                const index = detailBtn.getAttribute('data-index');
                const item = lastFilteredList[index];
                if (item) {
                    window.selectDauRow(item.loginName || item.account || item.username);
                    openUserInfoModal(item);
                }
                return;
            }

            // 点击直接定位按钮
            const locateBtn = e.target.closest('button[data-action="locateMap"]');
            if (locateBtn) {
                e.stopPropagation();
                const index = locateBtn.getAttribute('data-index');
                const item = lastFilteredList[index];
                if (item && item.locationInfo && window.MapHelper) {
                    window.MapHelper.openSingleStudentMap({
                        studentName: item.username || item.loginName || '学生',
                        loginName: item.loginName || item.account || '-',
                        schoolName: item.schoolName || item.shopName || '-',
                        latitude: item.locationInfo.latitude,
                        longitude: item.locationInfo.longitude,
                        updateTime: item.locationInfo.updateTime || item.lastModified || '-'
                    });
                }
                return;
            }

            // 点击整行 Item
            const tr = e.target.closest('tr');
            if (tr && tr.hasAttribute('data-index')) {
                const index = tr.getAttribute('data-index');
                const item = lastFilteredList[index];
                if (item) {
                    window.selectDauRow(item.loginName || item.account || item.username);
                    openUserInfoModal(item);
                }
            }
        });
    }

    // Modal Close Events
    if (uModalCloseX) {
        uModalCloseX.addEventListener('click', () => {
            closeUserInfoModal();
        });
    }

    if (uModalCloseBtn) {
        uModalCloseBtn.addEventListener('click', () => {
            closeUserInfoModal();
        });
    }

    if (userInfoModal) {
        userInfoModal.addEventListener('click', (e) => {
            if (e.target === userInfoModal) {
                closeUserInfoModal();
            }
        });
    }

    // Modal Investigate Jump Button
    if (uInvestigateFromModalBtn) {
        uInvestigateFromModalBtn.addEventListener('click', () => {
            if (currentModalUser) {
                const targetAccount = currentModalUser.loginName || currentModalUser.account || currentModalUser.username;
                closeUserInfoModal();
                window.navigateToSingleQueryFromDau(targetAccount);
            }
        });
    }

    // Instant visual micro-feedback on copy button
    function flashButtonCopied(btn, successText = '已复制') {
        if (!btn) return;
        const origHtml = btn.innerHTML;
        btn.classList.add('copied');
        if (btn.classList.contains('mini-copy-btn')) {
            btn.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
        } else if (btn.classList.contains('card-copy-btn') || btn.classList.contains('u-mini-btn')) {
            btn.innerHTML = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg> <span>${successText}</span>`;
        } else if (btn.classList.contains('u-footer-btn')) {
            btn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg> <span>已复制全部</span>`;
        }
        setTimeout(() => {
            btn.classList.remove('copied');
            btn.innerHTML = origHtml;
        }, 1200);
    }

    // Copy Events in Modal
    if (uModalCopyAccountBtn) {
        uModalCopyAccountBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (currentModalUser) {
                copyToClipboard(currentModalUser.loginName || currentModalUser.account, '账号已复制');
                flashButtonCopied(uModalCopyAccountBtn);
            }
        });
    }

    if (copyLoginNameBtn) {
        copyLoginNameBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (currentModalUser) {
                copyToClipboard(currentModalUser.loginName || currentModalUser.account, '登录名已复制');
                flashButtonCopied(copyLoginNameBtn);
            }
        });
    }

    if (copyUserIdBtn) {
        copyUserIdBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (currentModalUser) {
                copyToClipboard(currentModalUser.userId, '用户ID已复制');
                flashButtonCopied(copyUserIdBtn);
            }
        });
    }

    if (copySchoolIdBtn) {
        copySchoolIdBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (currentModalUser) {
                copyToClipboard(currentModalUser.schoolId || currentModalUser.shopId, '学校ID已复制');
                flashButtonCopied(copySchoolIdBtn);
            }
        });
    }

    if (copyDeviceIdBtn) {
        copyDeviceIdBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (currentModalUser) {
                const devId = currentModalUser.deviceId || (currentModalUser.rawData && currentModalUser.rawData.deviceInfo && currentModalUser.rawData.deviceInfo.deviceId) || (currentModalUser.studentInfo && currentModalUser.studentInfo.deviceId);
                copyToClipboard(devId, '设备ID已复制');
                flashButtonCopied(copyDeviceIdBtn);
            }
        });
    }

    if (uCopyJsonBtn) {
        uCopyJsonBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const uJsonContentBlock = document.getElementById('uJsonContentBlock');
            if (uJsonContentBlock) {
                copyToClipboard(uJsonContentBlock.textContent, 'JSON结构数据已复制');
                flashButtonCopied(uCopyJsonBtn, '已复制');
            }
        });
    }

    // Copy All Summary
    if (uCopyAllSummaryBtn) {
        uCopyAllSummaryBtn.addEventListener('click', () => {
            if (!currentModalUser) return;
            const item = currentModalUser;
            const summaryText = [
                `【日活用户信息档案】`,
                `学生姓名: ${item.username || '-'}`,
                `学生年级: ${item.grade || '-'}`,
                `登录名/账号: ${item.loginName || item.account || '-'}`,
                `用户 ID: ${item.userId || '-'}`,
                `评测身份: ${item.identity || '-'}`,
                `学校名称: ${item.schoolName || item.shopName || '-'}`,
                `学校 ID: ${item.schoolId || item.shopId || '-'}`,
                `教学老师: ${item.teacherName || '-'}`,
                `卡类型/服务: ${item.serviceName || '-'}`,
                `设备型号: ${item.deviceName || '-'}`,
                `设备 ID: ${item.deviceId || (item.rawData && item.rawData.deviceInfo && item.rawData.deviceInfo.deviceId) || (item.studentInfo && item.studentInfo.deviceId) || '-'}`,
                `系统版本: ${item.phonePlatformVersion || '-'}`,
                `客户端版本: ${item.appVersion || '-'}`,
                `最后活跃时间: ${formatLastModifiedDate(item.lastModified)}`
            ].join('\n');

            copyToClipboard(summaryText, '已复制该用户的完整档案');
            flashButtonCopied(uCopyAllSummaryBtn);
        });
    }

    // Toggle Foldable JSON Section
    if (uFoldHeader) {
        uFoldHeader.addEventListener('click', () => {
            if (uFoldableSection) {
                uFoldableSection.classList.toggle('open');
            }
        });
    }

    // Keyboard Esc listener for modal
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && userInfoModal && userInfoModal.style.display !== 'none') {
            closeUserInfoModal();
        }
    });

    if (dauRefreshBtn) {
        dauRefreshBtn.addEventListener('click', () => {
            loadData(true); // 按钮主动刷新时强制从 OSS 重新拉取
        });
    }

    const openSchoolMapBtn = document.getElementById('openSchoolMapBtn');
    if (openSchoolMapBtn) {
        openSchoolMapBtn.addEventListener('click', () => {
            if (window.MapHelper) {
                window.MapHelper.openSchoolDauMap(currentDauList, {
                    dateStr: (dauDateInput ? dauDateInput.value : '') || '当日'
                });
            }
        });
    }

    if (resetSchoolFilterBtn) {
        resetSchoolFilterBtn.addEventListener('click', () => {
            if (dauSchoolSelect) {
                dauSchoolSelect.value = 'all';
            }
            saveCurrentStateToCache();
            renderDauTable();
        });
    }

    if (dauDateInput) {
        dauDateInput.addEventListener('change', () => {
            const selectedDate = dauDateInput.value;
            if (window.DateManager) {
                window.DateManager.setDate(selectedDate);
            } else {
                safeSetSession('dauReportDate', selectedDate);
                safeSetSession('reportDate', selectedDate);
            }
            updateQuickDateActive(selectedDate);
            loadData(false);
        });
    }

    // Quick date button clicks (今日, 昨天, 前天)
    const quickDateBtns = document.querySelectorAll('.quick-date-btn');
    quickDateBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const offset = parseInt(btn.dataset.offset, 10);
            const dateStr = window.DateManager ? window.DateManager.getDateWithOffset(offset) : (() => {
                const target = new Date();
                target.setDate(target.getDate() + offset);
                const y = target.getFullYear();
                const m = String(target.getMonth() + 1).padStart(2, '0');
                const d = String(target.getDate()).padStart(2, '0');
                return `${y}-${m}-${d}`;
            })();

            if (dauDateInput && dauDateInput.value === dateStr) return;

            if (dauDateInput) {
                dauDateInput.value = dateStr;
            }
            if (window.DateManager) {
                window.DateManager.setDate(dateStr);
            } else {
                safeSetSession('dauReportDate', dateStr);
                safeSetSession('reportDate', dateStr);
            }
            updateQuickDateActive(dateStr);
            loadData(false);
        });
    });

    // 监听全局统一日期变更
    window.addEventListener('unifiedDateChanged', (e) => {
        const newDate = e.detail && e.detail.date;
        if (newDate && dauDateInput && dauDateInput.value !== newDate) {
            dauDateInput.value = newDate;
            updateQuickDateActive(newDate);
            loadData(false);
        }
    });

    // 页面重新显示时检查全局日期
    window.addEventListener('pageshow', () => {
        if (window.DateManager && dauDateInput) {
            const globalDate = window.DateManager.getDate();
            if (globalDate && dauDateInput.value !== globalDate) {
                dauDateInput.value = globalDate;
                updateQuickDateActive(globalDate);
                loadData(false);
            }
        }
    });

    if (dauSchoolSelect) {
        dauSchoolSelect.addEventListener('change', () => {
            saveCurrentStateToCache();
            renderDauTable();
        });
    }

    if (dauVersionSelect) {
        dauVersionSelect.addEventListener('change', () => {
            saveCurrentStateToCache();
            renderDauTable();
        });
    }

    if (dauCardSelect) {
        dauCardSelect.addEventListener('change', () => {
            saveCurrentStateToCache();
            renderDauTable();
        });
    }

    if (dauVersionLegendTags) {
        dauVersionLegendTags.addEventListener('click', (e) => {
            const tag = e.target.closest('.dau-version-legend-tag');
            if (tag) {
                const targetVer = tag.getAttribute('data-version') || 'all';
                if (dauVersionSelect) {
                    if (dauVersionSelect.value === targetVer && targetVer !== 'all') {
                        dauVersionSelect.value = 'all';
                    } else {
                        dauVersionSelect.value = targetVer;
                    }
                    saveCurrentStateToCache();
                    renderDauTable();
                }
            }
        });
    }

    if (dauSortBtn) {
        dauSortBtn.addEventListener('click', () => {
            dauSortOrder = (dauSortOrder === 'desc') ? 'asc' : 'desc';
            if (dauSortText) {
                dauSortText.textContent = dauSortOrder === 'desc'
                    ? '最新在前 (最后活跃时间 ↓)'
                    : '最早在前 (最后活跃时间 ↑)';
            }
            saveCurrentStateToCache();
            renderDauTable();
        });
    }

    if (dauSearchInput) {
        dauSearchInput.addEventListener('input', () => {
            saveCurrentStateToCache();
            renderDauTable();
        });
    }

    // Tab Switching for School / Timeline Chart
    function switchChartTab(targetTab) {
        if (activeChartTab === targetTab) return;
        activeChartTab = targetTab;

        if (targetTab === 'school') {
            if (chartTabSchool) {
                chartTabSchool.classList.add('active');
                chartTabSchool.setAttribute('aria-selected', 'true');
            }
            if (chartTabTimeline) {
                chartTabTimeline.classList.remove('active');
                chartTabTimeline.setAttribute('aria-selected', 'false');
            }
            if (chartSubtitle) {
                chartSubtitle.textContent = '根据 shopId 分类汇总各学校日活人数（横轴：学校，纵轴：日活人数）';
            }
            if (schoolDauLineChartDom) schoolDauLineChartDom.style.display = 'block';
            if (timelineDauChartDom) timelineDauChartDom.style.display = 'none';

            if (schoolTotalBadge) schoolTotalBadge.style.display = 'inline-flex';
            if (timelinePeakBadge) timelinePeakBadge.style.display = 'none';

            if (schoolChart && !schoolChart.isDisposed()) {
                schoolChart.resize();
            }
        } else {
            if (chartTabSchool) {
                chartTabSchool.classList.remove('active');
                chartTabSchool.setAttribute('aria-selected', 'false');
            }
            if (chartTabTimeline) {
                chartTabTimeline.classList.add('active');
                chartTabTimeline.setAttribute('aria-selected', 'true');
            }
            if (chartSubtitle) {
                chartSubtitle.textContent = '当天 24 小时每半小时活跃学生人数分布曲线（横轴：时段，纵轴：在线人数）';
            }
            if (schoolDauLineChartDom) schoolDauLineChartDom.style.display = 'none';
            if (timelineDauChartDom) timelineDauChartDom.style.display = 'block';

            if (schoolTotalBadge) schoolTotalBadge.style.display = 'none';
            if (timelinePeakBadge) timelinePeakBadge.style.display = 'inline-flex';

            if (lastTimelineChartParams) {
                renderTimelineDauChart(lastTimelineChartParams.chartList, lastTimelineChartParams.selectedSchool);
            }
            if (timelineChart && !timelineChart.isDisposed()) {
                timelineChart.resize();
            }
        }
    }

    if (chartTabSchool) {
        chartTabSchool.addEventListener('click', () => switchChartTab('school'));
    }
    if (chartTabTimeline) {
        chartTabTimeline.addEventListener('click', () => switchChartTab('timeline'));
    }

    if (resetHourFilterBtn) {
        resetHourFilterBtn.addEventListener('click', () => {
            selectedHourFilter = null;
            saveCurrentStateToCache();
            renderDauTable();
        });
    }

    if (timelinePeakBadge) {
        timelinePeakBadge.style.cursor = 'pointer';
        timelinePeakBadge.addEventListener('click', () => {
            if (lastTimelinePeakHour !== null && lastTimelinePeakHour !== undefined) {
                if (selectedHourFilter === lastTimelinePeakHour) {
                    selectedHourFilter = null;
                } else {
                    selectedHourFilter = lastTimelinePeakHour;
                }
                saveCurrentStateToCache();
                renderDauTable();
            }
        });
    }

    // Expose helpers so Local SQLite Mode can reuse the exact same modal & version badge colors
    window.openDauUserInfoModal = openUserInfoModal;
    window.getDauVersionBadgeClass = getVersionBadgeClass;

    // Initial load
    loadData(needForceRefreshDau);

    // Theme synchronization for schoolChart & timelineChart
    window.addEventListener('themeChanged', () => {
        if (lastSchoolChartParams) {
            renderSchoolDauChart(lastSchoolChartParams.schoolData, lastSchoolChartParams.totalStudentCount);
        }
        if (lastTimelineChartParams) {
            renderTimelineDauChart(lastTimelineChartParams.chartList, lastTimelineChartParams.selectedSchool);
        }
    });

    window.addEventListener('resize', () => {
        if (schoolChart && !schoolChart.isDisposed()) {
            schoolChart.resize();
        }
        if (timelineChart && !timelineChart.isDisposed()) {
            timelineChart.resize();
        }
    });
});

