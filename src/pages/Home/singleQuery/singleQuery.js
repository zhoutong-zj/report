/**
 * 异常类型与OSS存储目录名称的映射关系
 */
const exceptionTypeMapping = {
    'dataException': 'data_error',       // 数据异常
    'platformException': 'platform_error', // 平台异常
    'otherException': 'other_error',       // 其他异常
    'evaluationException': 'evaluation_error', // 评测异常
    'evaluationZeroScore': 'evaluation_zero_score', // 评测0分
    'audioVideoException': 'audio_video_error', // 音视频异常
    'audioVideoTest': 'audio_video_test',  // 音视频测试
    'networkException': 'network_error'    // 网络异常
};

/**
 * 异常类型对应的中文显示名称
 */
const exceptionTypeNames = {
    'dataException': '数据异常',
    'platformException': '平台异常',
    'otherException': '其他异常',
    'evaluationException': '评测异常',
    'evaluationZeroScore': '评测0分',
    'audioVideoException': '音视频异常',
    'audioVideoTest': '音视频测试',
    'networkException': '网络异常'
};

/**
 * 异常类型对应的标签背景颜色
 */
const exceptionTypeColors = {
    'dataException': '#e5837a',       // 红色系
    'platformException': '#f5a623',    // 橙色系
    'otherException': '#909090',       // 灰色系
    'evaluationException': '#48e59e',   // 绿色系
    'evaluationZeroScore': '#ec4899',   // 玫红色系
    'audioVideoException': '#ab47bc',   // 紫色系
    'audioVideoTest': '#2196f3',       // 蓝色系
    'networkException': '#00bcd4'      // 青色系
};

/**
 * 报告类型数值与异常类型的映射关系
 */
const reportTypeMapping = {
    0: 'dataException',
    1: 'platformException',
    2: 'otherException',
    3: 'evaluationException',
    4: 'audioVideoException',
    5: 'audioVideoException',
    6: 'audioVideoTest',
    7: 'networkException',
    8: 'evaluationZeroScore'
};

/**
 * 所有合法的异常类型数组
 */
const allExceptionTypes = ['dataException', 'platformException', 'otherException', 'evaluationException', 'evaluationZeroScore', 'audioVideoException', 'audioVideoTest', 'networkException'];

// HTML 转义工具方法
function escapeHtml(str) {
    if (!str && str !== 0) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

/**
 * 用户列表应用主类，负责页面交互、数据请求、过滤及渲染
 */
class UserListApp {
    constructor() {
        // 当前筛选条件默认值
        this.currentFilters = {
            username: '18800000009', // 默认用户账号
            date: '',                // 默认日期为空，将在init中设置为今天
            exceptionType: 'all'     // 默认过滤类型为“全部”
        };
        this.allData = []; // 存储所有从OSS拉取下来的原始数据
        this.selectedItemKey = sessionStorage.getItem('singleQuery_selectedItemKey') || null; // 当前点击选中的Item唯一标识
        this.hoverTimer = null;      // 鼠标悬停停顿计时器
        this.popoverHideTimer = null;// 弹框延时关闭计时器
        this.currentPopoverItem = null; // 当前弹框展示的Item数据
        this.init();
    }

    /**
     * 初始化应用入口
     */
    init() {
        this.bindEvents();          // 绑定页面元素事件
        this.initErrorPopover();    // 初始化错误数据浮层弹框事件
        this.setDefaultDate();      // 设置默认查询日期为当天
        this.setDefaultUsername();  // 设置默认查询账号
        this.loadUsernameHistory(); // 加载并渲染历史查询账号
        this.restoreData();         // 从sessionStorage恢复上次查询的数据及条件
        this.updateAudioVideoExportBtnVisibility(); // 根据当前异常类型控制音视频评测导出按钮显隐
        this.checkBackBtnVisibility(); // 检查是否需要显示返回日活详情按钮

        // 同步父级框架中的左侧导航高亮为“单个查询”
        if (window.parent && window.parent !== window) {
            window.parent.postMessage({ action: 'navigate', activeMenu: 'singleQuery/singleQuery.html' }, '*');
        }

        // 检查是否有来自仪表盘的快捷搜索请求
        const autoSearchUser = sessionStorage.getItem('autoSearchUsername');
        const autoSearchDate = sessionStorage.getItem('autoSearchDate');
        if (autoSearchUser) {
            sessionStorage.removeItem('autoSearchUsername');
            this.currentFilters.username = autoSearchUser;
            document.getElementById('username').value = autoSearchUser;

            // 重置异常类型为“全部”，避免沿用之前筛选的单个类型导致查询不全
            this.currentFilters.exceptionType = 'all';
            document.getElementById('exceptionType').value = 'all';
            this.updateAudioVideoExportBtnVisibility();

            if (autoSearchDate) {
                sessionStorage.removeItem('autoSearchDate');
                this.currentFilters.date = autoSearchDate;
                document.getElementById('date').value = autoSearchDate;
                this.updateQuickDateActive(autoSearchDate);
            }

            this.handleSearch();
        }

        // 清理来自学生信息详情页面的标记
        sessionStorage.removeItem('fromHomeDetail');
    }

    /**
     * 初始化悬停错误数据弹框相关的事件与DOM引用
     */
    initErrorPopover() {
        const popover = document.getElementById('errorDataPopover');
        const closeBtn = document.getElementById('popoverCloseBtn');
        const copyBtn = document.getElementById('popoverCopyBtn');

        if (!popover) return;

        // 鼠标移入弹框本身时，取消关闭计时器，保持显示以便复制或查看
        popover.addEventListener('mouseenter', () => {
            if (this.popoverHideTimer) {
                clearTimeout(this.popoverHideTimer);
                this.popoverHideTimer = null;
            }
        });

        // 鼠标离开弹框时，延时关闭
        popover.addEventListener('mouseleave', () => {
            this.scheduleHidePopover();
        });

        // 页面滚动时隐藏弹框
        window.addEventListener('scroll', () => {
            this.hideErrorPopover();
        }, { passive: true });

        // 关闭按钮
        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                this.hideErrorPopover();
            });
        }

        // 复制按钮
        if (copyBtn) {
            copyBtn.addEventListener('click', () => {
                const codeEl = document.getElementById('popoverContent');
                if (codeEl && codeEl.textContent) {
                    navigator.clipboard.writeText(codeEl.textContent).then(() => {
                        const originalText = copyBtn.textContent;
                        copyBtn.textContent = '已复制！';
                        copyBtn.style.backgroundColor = '#67c23a';
                        copyBtn.style.color = '#fff';
                        setTimeout(() => {
                            copyBtn.textContent = originalText;
                            copyBtn.style.backgroundColor = '';
                            copyBtn.style.color = '';
                        }, 1500);
                    }).catch(err => {
                        console.error('复制失败:', err);
                    });
                }
            });
        }
    }

    /**
     * 格式化文件大小 (B, KB, MB)
     * @param {number|string} bytes - 字节数
     * @returns {string} 格式化后的文件大小
     */
    formatFileSize(bytes) {
        if (bytes === undefined || bytes === null || bytes === '' || isNaN(bytes)) {
            return '-';
        }
        const num = Number(bytes);
        if (num <= 0) return '0 B';
        if (num < 1024) return `${num} B`;
        if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
        return `${(num / (1024 * 1024)).toFixed(2)} MB`;
    }

    /**
     * 从 localStorage 加载历史查询用户名并渲染到 datalist 自动完成列表中
     */
    loadUsernameHistory() {
        const history = JSON.parse(localStorage.getItem('usernameHistory') || '[]');
        const datalist = document.getElementById('usernameList');
        datalist.innerHTML = '';
        history.forEach(username => {
            const option = document.createElement('option');
            option.value = username;
            datalist.appendChild(option);
        });
    }

    /**
     * 将本次成功查询的用户名保存到历史记录中（去重、限制最多存储10条）
     * @param {string} username - 查询的用户名
     */
    saveUsernameToHistory(username) {
        if (!username) return;
        let history = JSON.parse(localStorage.getItem('usernameHistory') || '[]');
        // 去除已存在的相同用户名，并将最新查询的置顶
        history = history.filter(item => item !== username);
        history.unshift(username);
        // 只保留最近的 10 条记录
        history = history.slice(0, 10);
        localStorage.setItem('usernameHistory', JSON.stringify(history));
        this.loadUsernameHistory();
    }

    /**
     * 恢复会话中保存的数据和过滤状态，避免刷新页面或从详情页返回后数据丢失
     */
    restoreData() {
        const savedFilters = sessionStorage.getItem('listFilters');
        const savedSelectedKey = sessionStorage.getItem('singleQuery_selectedItemKey');

        if (savedSelectedKey) {
            this.selectedItemKey = savedSelectedKey;
        }

        // 1. 优先尝试从父级全局内存恢复（最快、最完整、不丢失任何字段，永不受5MB存储配额限制）
        let restoredFromParent = false;
        try {
            if (window.parent && window.parent !== window && window.parent.__singleQueryCache) {
                const pCache = window.parent.__singleQueryCache;
                if (pCache.allData && Array.isArray(pCache.allData) && pCache.allData.length > 0) {
                    this.allData = pCache.allData;
                    if (pCache.filters) {
                        this.currentFilters = { ...pCache.filters };
                    }
                    if (pCache.selectedItemKey) {
                        this.selectedItemKey = pCache.selectedItemKey;
                    }
                    restoredFromParent = true;
                }
            }
        } catch (_) { }

        // 2. 若父级内存未命中，则从 sessionStorage 恢复
        if (!restoredFromParent) {
            const savedData = sessionStorage.getItem('listData');
            if (savedData) {
                try {
                    const parsed = JSON.parse(savedData);
                    if (Array.isArray(parsed) && parsed.length > 0) {
                        this.allData = parsed;
                    }
                } catch (error) {
                    console.error('从 sessionStorage 恢复数据列表失败:', error);
                }
            }
        }

        // 3. 恢复筛选条件输入框显示值
        if (savedFilters && !restoredFromParent) {
            try {
                const filters = JSON.parse(savedFilters);
                this.currentFilters = filters;
            } catch (_) { }
        }

        const usernameEl = document.getElementById('username');
        const dateEl = document.getElementById('date');
        const exceptionTypeEl = document.getElementById('exceptionType');

        if (usernameEl && this.currentFilters.username) usernameEl.value = this.currentFilters.username;
        if (dateEl && this.currentFilters.date) {
            dateEl.value = this.currentFilters.date;
            this.updateQuickDateActive(this.currentFilters.date);
        }
        if (exceptionTypeEl && this.currentFilters.exceptionType) exceptionTypeEl.value = this.currentFilters.exceptionType;

        // 4. 若成功恢复数据，直接渲染展示，绝不刷新或重新加载数据！
        if (this.allData && this.allData.length > 0) {
            this.applyFilter();
        }
    }

    /**
     * 清理非当前页面必需的历史大型状态缓存（例如其他页面的状态），为当前页面腾出宝贵存储配额
     */
    freeUpStorageSpace() {
        const keysToRemove = [
            'exception_state_cache',
            'dau_state_cache',
            'force_refresh_exception',
            'force_refresh_dau'
        ];
        keysToRemove.forEach(k => {
            try { sessionStorage.removeItem(k); } catch (_) { }
        });
    }

    /**
     * 将当前拉取到的数据和过滤条件保存，双层保障：父级全局内存 + sessionStorage持久化
     */
    saveData() {
        if (!this.allData || this.allData.length === 0) {
            try {
                sessionStorage.removeItem('listData');
                sessionStorage.setItem('listFilters', JSON.stringify(this.currentFilters));
            } catch (_) { }
            try {
                if (window.parent && window.parent !== window) {
                    window.parent.__singleQueryCache = null;
                }
            } catch (_) { }
            return;
        }

        // 1. 同步保存至父级全局内存（不受5MB限制，跨iframe无缝持久，返回时0延迟直接展示）
        try {
            if (window.parent && window.parent !== window) {
                window.parent.__singleQueryCache = {
                    allData: this.allData,
                    filters: { ...this.currentFilters },
                    selectedItemKey: this.selectedItemKey
                };
            }
        } catch (_) { }

        // 2. 持久化至 sessionStorage
        // 首先清理其他页面的次要缓存，腾出充足空间
        this.freeUpStorageSpace();

        // 剪裁超长无用字段，保留展示和详情需要的内容，确保单条数据仅几百字节，整批数据几十KB，永不超限
        const sanitizedList = this.allData.map(item => {
            const copy = { ...item };
            if (typeof copy.stackTrace === 'string' && copy.stackTrace.length > 800) {
                copy.stackTrace = copy.stackTrace.slice(0, 800) + '... (略)';
            }
            if (typeof copy.errorData === 'string' && copy.errorData.length > 800) {
                copy.errorData = copy.errorData.slice(0, 800) + '... (略)';
            } else if (typeof copy.errorData === 'object' && copy.errorData !== null) {
                try {
                    const s = JSON.stringify(copy.errorData);
                    if (s.length > 800) {
                        copy.errorData = s.slice(0, 800) + '...';
                    }
                } catch (_) { }
            }
            delete copy.rawLog;
            delete copy.content;
            return copy;
        });

        try {
            sessionStorage.setItem('listData', JSON.stringify(sanitizedList));
        } catch (e) {
            console.warn('sessionStorage 保存 listData 失败，尝试深度瘦身:', e);
            try {
                const minimalList = sanitizedList.map(it => {
                    const { stackTrace, errorData, ...rest } = it;
                    return rest;
                });
                sessionStorage.setItem('listData', JSON.stringify(minimalList));
            } catch (err2) {
                console.error('sessionStorage 存储超限:', err2);
            }
        }

        try {
            sessionStorage.setItem('listFilters', JSON.stringify(this.currentFilters));
        } catch (e) {
            console.warn('sessionStorage 保存 listFilters 失败:', e);
        }
    }

    /**
     * 设置账号输入框的默认值
     */
    setDefaultUsername() {
        const usernameInput = document.getElementById('username');
        usernameInput.value = '18800000009';
    }

    /**
     * 设置日期选择器的默认值为全局统一日期（格式：YYYY-MM-DD）
     */
    setDefaultDate() {
        const dateInput = document.getElementById('date');
        const defaultDate = window.DateManager ? window.DateManager.getDate() : (() => {
            const today = new Date();
            const year = today.getFullYear();
            const month = String(today.getMonth() + 1).padStart(2, '0');
            const day = String(today.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        })();
        dateInput.value = defaultDate;
        this.currentFilters.date = dateInput.value;
        this.updateQuickDateActive(dateInput.value);
    }

    /**
     * 更新快捷日期按钮的选中状态
     */
    updateQuickDateActive(dateStr) {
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

    /**
     * 绑定页面交互组件的事件监听器
     */
    bindEvents() {
        const usernameInput = document.getElementById('username');
        const dateInput = document.getElementById('date');
        const exceptionTypeSelect = document.getElementById('exceptionType');
        const searchBtn = document.getElementById('searchBtn');

        // 绑定搜索按钮点击事件
        searchBtn.addEventListener('click', () => this.handleSearch());

        // 绑定导出数据表格按钮点击事件
        const exportExcelBtn = document.getElementById('exportExcelBtn');
        if (exportExcelBtn) {
            exportExcelBtn.addEventListener('click', () => this.exportToExcel());
        }

        // 绑定音视频测试评测数据导出按钮点击事件
        const exportAudioVideoEvalBtn = document.getElementById('exportAudioVideoEvalBtn');
        if (exportAudioVideoEvalBtn) {
            exportAudioVideoEvalBtn.addEventListener('click', () => this.exportAudioVideoEvalToExcel());
        }

        // 绑定删除个人数据按钮点击事件
        const deleteUserDataBtn = document.getElementById('deleteUserDataBtn');
        if (deleteUserDataBtn) {
            deleteUserDataBtn.addEventListener('click', () => this.handleDeleteUserData());
        }

        // 监听账号输入框变动，实时更新过滤条件
        usernameInput.addEventListener('input', (e) => {
            this.currentFilters.username = e.target.value;
        });

        // 监听日期选择器变动，实时更新过滤条件与快捷按钮
        dateInput.addEventListener('change', (e) => {
            const val = e.target.value;
            this.currentFilters.date = val;
            if (window.DateManager) {
                window.DateManager.setDate(val);
            } else {
                sessionStorage.setItem('reportDate', val);
            }
            this.updateQuickDateActive(val);
        });

        // 监听快捷日期按钮点击事件
        const quickDateBtns = document.querySelectorAll('.quick-date-btn');
        quickDateBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const offset = parseInt(btn.dataset.offset, 10);
                const dateStr = window.DateManager ? window.DateManager.getDateWithOffset(offset) : (() => {
                    const target = new Date();
                    target.setDate(target.getDate() + offset);
                    const year = target.getFullYear();
                    const month = String(target.getMonth() + 1).padStart(2, '0');
                    const day = String(target.getDate()).padStart(2, '0');
                    return `${year}-${month}-${day}`;
                })();

                if (dateInput.value === dateStr) return;

                dateInput.value = dateStr;
                this.currentFilters.date = dateStr;
                if (window.DateManager) {
                    window.DateManager.setDate(dateStr);
                } else {
                    sessionStorage.setItem('reportDate', dateStr);
                }
                this.updateQuickDateActive(dateStr);

                // 如果已经输入了用户名，点击快捷日期自动触发搜索
                if (usernameInput.value.trim()) {
                    this.handleSearch();
                }
            });
        });

        // 监听全局统一日期变更
        window.addEventListener('unifiedDateChanged', (e) => {
            const newDate = e.detail && e.detail.date;
            if (newDate && dateInput.value !== newDate) {
                dateInput.value = newDate;
                this.currentFilters.date = newDate;
                this.updateQuickDateActive(newDate);
                if (usernameInput.value.trim()) {
                    this.handleSearch();
                }
            }
        });

        // 页面切回时检查全局统一日期
        window.addEventListener('pageshow', () => {
            if (window.DateManager) {
                const globalDate = window.DateManager.getDate();
                if (globalDate && dateInput.value !== globalDate) {
                    dateInput.value = globalDate;
                    this.currentFilters.date = globalDate;
                    this.updateQuickDateActive(globalDate);
                    if (usernameInput.value.trim()) {
                        this.handleSearch();
                    }
                }
            }
        });

        // 监听异常类型下拉框变动，实时更新过滤条件并立即本地应用过滤
        exceptionTypeSelect.addEventListener('change', (e) => {
            this.currentFilters.exceptionType = e.target.value;
            this.updateAudioVideoExportBtnVisibility();
            this.applyFilter();
            this.saveData();
        });

        // 绑定返回日活详情页按钮事件
        const backToDauBtn = document.getElementById('backToDauBtn');
        if (backToDauBtn) {
            backToDauBtn.addEventListener('click', () => this.handleBackToDau());
        }

        // 绑定返回日志报表按钮事件
        const backToLogReportBtn = document.getElementById('backToLogReportBtn');
        if (backToLogReportBtn) {
            backToLogReportBtn.addEventListener('click', () => this.handleBackToLogReport());
        }

        // 绑定返回异常分类详情页按钮事件
        const backToExceptionBtn = document.getElementById('backToExceptionBtn');
        if (backToExceptionBtn) {
            backToExceptionBtn.addEventListener('click', () => this.handleBackToException());
        }
    }

    /**
     * 根据是否从日活详情页、异常分类详情页或日志报表排查跳转而来，控制返回按钮的显隐（互斥展示，最多只显示一个）
     */
    checkBackBtnVisibility() {
        const backToLogReportBtn = document.getElementById('backToLogReportBtn');
        const backToDauBtn = document.getElementById('backToDauBtn');
        const backToExceptionBtn = document.getElementById('backToExceptionBtn');

        const fromLogReport = sessionStorage.getItem('fromLogReport') === 'true';
        const fromDau = sessionStorage.getItem('fromDauDetail') === 'true';
        const fromException = sessionStorage.getItem('fromExceptionDetail') === 'true';

        // 默认先隐藏所有返回按钮
        if (backToLogReportBtn) backToLogReportBtn.style.display = 'none';
        if (backToDauBtn) backToDauBtn.style.display = 'none';
        if (backToExceptionBtn) backToExceptionBtn.style.display = 'none';

        // 严格互斥展示：同一时间只允许存在一个有效来源，并自动清理其余脏标记
        if (fromException) {
            if (backToExceptionBtn) backToExceptionBtn.style.display = 'inline-flex';
            sessionStorage.removeItem('fromLogReport');
            sessionStorage.removeItem('fromDauDetail');
        } else if (fromDau) {
            if (backToDauBtn) backToDauBtn.style.display = 'inline-flex';
            sessionStorage.removeItem('fromLogReport');
            sessionStorage.removeItem('fromExceptionDetail');
        } else if (fromLogReport) {
            if (backToLogReportBtn) backToLogReportBtn.style.display = 'inline-flex';
            sessionStorage.removeItem('fromDauDetail');
            sessionStorage.removeItem('fromExceptionDetail');
        }
    }

    /**
     * 清理所有返回来源标记
     */
    clearAllFromSessionFlags() {
        sessionStorage.removeItem('fromLogReport');
        sessionStorage.removeItem('fromDauDetail');
        sessionStorage.removeItem('fromExceptionDetail');
    }

    /**
     * 返回日志报表处理逻辑
     */
    handleBackToLogReport() {
        this.clearAllFromSessionFlags();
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
        if (window.history.length > 1) {
            window.history.back();
        } else if (window.self !== window.parent) {
            window.parent.postMessage({
                action: 'navigate',
                page: 'logReport/logReport.html',
                activeMenu: 'logReport/logReport.html'
            }, '*');
        } else {
            window.location.href = '../logReport/logReport.html';
        }
    }

    /**
     * 返回日活详情页处理逻辑
     */
    handleBackToDau() {
        this.clearAllFromSessionFlags();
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
        if (window.history.length > 1) {
            window.history.back();
        } else if (window.self !== window.parent) {
            window.parent.postMessage({
                action: 'navigate',
                page: 'dauDetail/dauDetail.html',
                activeMenu: 'logReport/logReport.html'
            }, '*');
        } else {
            window.location.href = '../dauDetail/dauDetail.html';
        }
    }

    /**
     * 返回异常分类详情页处理逻辑
     */
    handleBackToException() {
        this.clearAllFromSessionFlags();
        sessionStorage.setItem('fromExceptionDetail_back', 'true');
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
        if (window.history.length > 1) {
            window.history.back();
        } else if (window.self !== window.parent) {
            window.parent.postMessage({
                action: 'navigate',
                page: 'exceptionDetail/exceptionDetail.html',
                activeMenu: 'logReport/logReport.html'
            }, '*');
        } else {
            window.location.href = '../exceptionDetail/exceptionDetail.html';
        }
    }

    /**
     * 转换日期格式，从 YYYY-MM-DD 转换为 YYYY_MM_DD 以适配OSS存储路径
     * @param {string} dateStr - 原始日期字符串 (如 '2026-07-23')
     * @returns {string} 格式化后的日期字符串 (如 '2026_07_23')
     */
    formatDateForUrl(dateStr) {
        if (!dateStr) return '';
        return dateStr.replace(/-/g, '_');
    }

    /**
     * 初始化并获取 OSS 客户端实例
     */
    getOssClient() {
        const savedConfig = localStorage.getItem('oss_tool_config');
        if (!savedConfig) {
            return null;
        }
        try {
            const config = JSON.parse(savedConfig);
            const { accessKeyId, accessKeySecret, endpoint, bucket } = config;
            if (!accessKeyId || !accessKeySecret || !endpoint || !bucket) {
                return null;
            }

            // 动态提取 region (例如 "oss-cn-shanghai.aliyuncs.com" -> "oss-cn-shanghai")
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
            console.error('初始化 OSS 客户端失败:', e);
            return null;
        }
    }

    /**
     * 执行数据搜索的主入口函数
     */
    async handleSearch() {
        const { username, date, exceptionType } = this.currentFilters;

        // 表单校验
        if (!username) {
            alert('请输入用户ID');
            return;
        }

        if (!date) {
            alert('请选择日期');
            return;
        }

        const formattedDate = this.formatDateForUrl(date);

        // 初始化/清空已有数据并展示加载状态
        this.allData = [];
        this.selectedItemKey = null;
        sessionStorage.removeItem('singleQuery_selectedItemKey');
        this.renderLoading();
        this.saveUsernameToHistory(username);

        // 始终获取该用户该日期的所有异常类型文件夹数据，保证本地数据的完整性以支持切换筛选
        const typesToFetch = Object.keys(exceptionTypeMapping);

        const client = this.getOssClient();

        // 并发发起所有类型文件夹的数据请求
        const promises = typesToFetch.map(type => {
            const folderName = exceptionTypeMapping[type];
            if (!folderName) return Promise.resolve();

            const prefix = `usertemp/xuelianxitong/${formattedDate}/${username}/${folderName}/`;

            if (client) {
                console.log(`正在使用 OSS 客户端安全请求类型: ${folderName}`);
                return this.fetchDataWithOss(client, prefix, type);
            } else {
                console.log(`未找到 OSS 凭证，降级为公共链接并发请求类型: ${folderName}`);
                return this.fetchDataWithPublicFallback(prefix, type);
            }
        });
        await Promise.all(promises);

        // 去重逻辑：如果同时存在 JSON 和 TXT，以 JSON 为准；若只有 TXT，则保留并展示
        const uniqueData = [];
        const seen = new Set();
        this.allData.forEach(item => {
            if (!item.isTxtOnly) {
                uniqueData.push(item);
                seen.add(`${item.loginName || item.userId}_${item.reportTime}`);
                seen.add(`${item.loginName || item.userId}_index_${item.index}`);
            }
        });
        this.allData.forEach(item => {
            if (item.isTxtOnly) {
                const key1 = `${item.loginName || item.userId}_${item.reportTime}`;
                const key2 = `${item.loginName || item.userId}_index_${item.index}`;
                if (!seen.has(key1) && !seen.has(key2)) {
                    uniqueData.push(item);
                    seen.add(key1);
                    seen.add(key2);
                }
            }
        });
        this.allData = uniqueData;

        console.log(`获取并去重到 ${this.allData.length} 条数据:`, this.allData);

        // 数据拉取完成后，保存并展示过滤后的结果
        this.saveData();
        this.applyFilter();
    }

    /**
     * 使用 OSS 客户端安全列出并并发读取文件，完美解决私有 Bucket 的 403 权限问题
     */
    async fetchDataWithOss(client, prefix, exceptionType) {
        try {
            let objects = [];
            let marker = null;
            do {
                const listParams = {
                    prefix: prefix,
                    'max-keys': 1000
                };
                if (marker) listParams.marker = marker;
                const result = await client.list(listParams);
                if (result.objects && result.objects.length > 0) {
                    objects = objects.concat(result.objects);
                }
                const nextMarker = result.isTruncated ? result.nextMarker : null;
                marker = (nextMarker && nextMarker !== marker) ? nextMarker : null;
            } while (marker);

            objects = objects.filter(obj => obj && obj.name && !obj.name.endsWith('/'));

            // 限制并发数获取所有对象内容并解析，避免海量文件时触发浏览器资源或 OSS 限流
            const concurrency = 20;
            let nextIndex = 0;
            const fetchWorker = async () => {
                while (nextIndex < objects.length) {
                    const obj = objects[nextIndex++];
                    try {
                        const fileName = obj.name.split('/').pop(); // 提取文件名如 "1.json" 或 "crash_1.txt"
                        const isTxtFile = fileName.endsWith('.txt');
                        const isJsonFile = fileName.endsWith('.json');
                        const fileSize = obj.size !== undefined ? obj.size : 0;

                        if (isTxtFile) {
                            const parts = obj.name.split('/');
                            const userName = parts[3] || '';

                            let index = 0;
                            let reportTime = '';
                            if (fileName.startsWith('crash_')) {
                                const timePart = fileName.replace('crash_', '').replace('.txt', '');
                                reportTime = timePart;
                                index = parseInt(timePart) || 0;
                            }

                            let errorTime = '-';
                            if (reportTime) {
                                errorTime = this.formatReportTime(reportTime);
                            }

                            this.allData.push({
                                userId: userName,
                                nickName: '-',
                                loginName: userName,
                                errorTime: errorTime,
                                reportTime: reportTime,
                                sourceExceptionType: exceptionType,
                                index: index,
                                isTxtOnly: true,
                                fileSize: fileSize,
                                size: fileSize
                            });
                            continue;
                        }

                        // 提取索引号
                        let index = 0;
                        if (isJsonFile) {
                            index = parseInt(fileName.replace('.json', '')) || 0;
                        }

                        const res = await client.get(obj.name);
                        const text = res.content ? res.content.toString() : '';

                        // 检查内容是否为空
                        if (!text || text.trim() === '') {
                            console.log('文件内容为空，跳过:', obj.name);
                            continue;
                        }

                        // .txt 和 .json 文件都使用 JSON 解析
                        const data = JSON.parse(text);
                        if (data && (Array.isArray(data) ? data.length > 0 : Object.keys(data).length > 0)) {
                            const items = Array.isArray(data) ? data : [data];
                            const pathParts = obj.name.split('/');
                            const currentUserName = pathParts[3] || this.currentFilters.username || '';
                            const currentFileName = pathParts[pathParts.length - 1] || '';
                            items.forEach(item => {
                                let itemTime = item.errorTime || item.happenTime || item.time || '';
                                if (!itemTime && item.reportTime) {
                                    itemTime = item.reportTime;
                                }
                                const formattedTime = this.formatReportTime(itemTime);
                                const studentInfo = item.studentInfo || {};
                                const resolvedLogin = item.loginName || studentInfo.loginName || item.userId || currentUserName;
                                this.allData.push({
                                    ...item,
                                    ossKey: obj.name,
                                    loginName: resolvedLogin,
                                    userId: item.userId || studentInfo.id || studentInfo.userId || currentUserName,
                                    fileName: item.fileName || currentFileName,
                                    searchUsername: currentUserName,
                                    sourceExceptionType: exceptionType,
                                    index: index,
                                    fileSize: fileSize || text.length,
                                    size: fileSize || text.length,
                                    errorTime: formattedTime || itemTime || ''
                                });
                            });
                        }
                    } catch (e) {
                        console.error('获取或解析 OSS 文件失败:', obj.name, e);
                    }
                }
            };

            const workers = [];
            const workerCount = Math.min(concurrency, objects.length);
            for (let i = 0; i < workerCount; i++) {
                workers.push(fetchWorker());
            }
            await Promise.all(workers);
        } catch (error) {
            console.error('OSS client listObjects 错误，降级回退至公共链接拉取:', error);
            await this.fetchDataWithPublicFallback(prefix, exceptionType);
        }
    }

    /**
     * 公共链接的并发拉取降级方案（直接向公共读的 Bucket 发起 prefix 列举请求，解析 XML 获得真实文件键列表）
     */
    async fetchDataWithPublicFallback(prefix, exceptionType) {
        try {
            const jsonFiles = [];
            const txtFiles = [];
            let marker = '';
            let isTruncated = false;

            do {
                let listUrl = `https://zhongtai-prod.oss-cn-shanghai.aliyuncs.com/?prefix=${encodeURIComponent(prefix)}&max-keys=1000`;
                if (marker) {
                    listUrl += `&marker=${encodeURIComponent(marker)}`;
                }
                const response = await fetch(listUrl);
                if (!response.ok) {
                    console.error(`列出公共 OSS 目录失败: ${listUrl}`);
                    break;
                }
                const text = await response.text();
                const parser = new DOMParser();
                const xmlDoc = parser.parseFromString(text, 'text/xml');
                const contents = xmlDoc.getElementsByTagName('Contents');

                let lastKey = '';
                for (let i = 0; i < contents.length; i++) {
                    const keyEl = contents[i].getElementsByTagName('Key')[0];
                    const sizeEl = contents[i].getElementsByTagName('Size')[0];
                    const sizeVal = sizeEl ? (parseInt(sizeEl.textContent) || 0) : 0;

                    if (keyEl) {
                        const key = keyEl.textContent;
                        lastKey = key;
                        if (key.endsWith('.json')) {
                            jsonFiles.push({ key, size: sizeVal });
                        } else if (key.endsWith('.txt')) {
                            txtFiles.push({ key, size: sizeVal });
                        }
                    }
                }

                const truncatedEl = xmlDoc.getElementsByTagName('IsTruncated')[0];
                const nextMarkerEl = xmlDoc.getElementsByTagName('NextMarker')[0];
                isTruncated = truncatedEl ? truncatedEl.textContent.trim().toLowerCase() === 'true' : false;
                const nextMarker = (nextMarkerEl && nextMarkerEl.textContent) ? nextMarkerEl.textContent : lastKey;
                if (isTruncated && nextMarker && nextMarker !== marker) {
                    marker = nextMarker;
                } else {
                    marker = '';
                    isTruncated = false;
                }
            } while (isTruncated);

            console.log(`公共目录列举到 ${jsonFiles.length} 个 JSON 文件, ${txtFiles.length} 个 TXT 文件`);

            // 处理独立 TXT 文件
            txtFiles.forEach(fileObj => {
                const parts = fileObj.key.split('/');
                const userName = parts[3] || '';
                const fileName = parts.pop();

                let index = 0;
                let reportTime = '';
                if (fileName.startsWith('crash_')) {
                    const timePart = fileName.replace('crash_', '').replace('.txt', '');
                    reportTime = timePart;
                    index = parseInt(timePart) || 0;
                }

                let errorTime = '-';
                if (reportTime) {
                    errorTime = this.formatReportTime(reportTime);
                }

                this.allData.push({
                    userId: userName,
                    nickName: '-',
                    loginName: userName,
                    errorTime: errorTime,
                    reportTime: reportTime,
                    sourceExceptionType: exceptionType,
                    index: index,
                    isTxtOnly: true,
                    fileSize: fileObj.size,
                    size: fileObj.size
                });
            });

            // 限制并发数处理 JSON 文件，避免海量文件时触发浏览器资源或 OSS 限流
            const concurrency = 20;
            let nextIndex = 0;
            const fetchWorker = async () => {
                while (nextIndex < jsonFiles.length) {
                    const fileObj = jsonFiles[nextIndex++];
                    const fileUrl = `https://zhongtai-prod.oss-cn-shanghai.aliyuncs.com/${fileObj.key}`;
                    const fileName = fileObj.key.split('/').pop();
                    const index = parseInt(fileName.replace('.json', '')) || 0;

                    try {
                        const fileRes = await fetch(fileUrl);
                        if (!fileRes.ok) continue;
                        const fileText = await fileRes.text();
                        if (!fileText || fileText.trim() === '') continue;

                        const data = JSON.parse(fileText);
                        const calcSize = fileObj.size || fileText.length;
                        if (data && (Array.isArray(data) ? data.length > 0 : Object.keys(data).length > 0)) {
                            const items = Array.isArray(data) ? data : [data];
                            const pathParts = fileObj.key.split('/');
                            const currentUserName = pathParts[3] || this.currentFilters.username || '';
                            const currentFileName = pathParts[pathParts.length - 1] || '';
                            items.forEach(item => {
                                let itemTime = item.errorTime || item.happenTime || item.time || '';
                                if (!itemTime && item.reportTime) {
                                    itemTime = item.reportTime;
                                }
                                const formattedTime = this.formatReportTime(itemTime);
                                const studentInfo = item.studentInfo || {};
                                const resolvedLogin = item.loginName || studentInfo.loginName || item.userId || currentUserName;
                                this.allData.push({
                                    ...item,
                                    ossKey: fileObj.key,
                                    ossUrl: fileUrl,
                                    loginName: resolvedLogin,
                                    userId: item.userId || studentInfo.id || studentInfo.userId || currentUserName,
                                    fileName: item.fileName || currentFileName,
                                    searchUsername: currentUserName,
                                    sourceExceptionType: exceptionType,
                                    index: index,
                                    fileSize: calcSize,
                                    size: calcSize,
                                    errorTime: formattedTime || itemTime || ''
                                });
                            });
                        }
                    } catch (e) {
                        console.error('获取或解析公共 OSS 文件失败:', fileObj.key, e);
                    }
                }
            };

            const workers = [];
            const workerCount = Math.min(concurrency, jsonFiles.length);
            for (let i = 0; i < workerCount; i++) {
                workers.push(fetchWorker());
            }
            await Promise.all(workers);
        } catch (error) {
            console.error('公共 OSS 目录拉取失败:', error);
        }
    }

    /**
     * 格式化年级展示（兼容 oneGrade、grade1 或直接中文）
     */
    formatGrade(gradeInput) {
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

    /**
     * 渲染列表的“加载中...”提示
     */
    renderLoading() {
        const tbody = document.getElementById('userList');
        tbody.innerHTML = '<tr><td colspan="12" class="table-feedback-cell loading" style="text-align: center; padding: 28px;">加载中...</td></tr>';
    }

    /**
     * 渲染错误或失败信息提示
     * @param {string} message - 错误信息内容
     */
    renderError(message) {
        const tbody = document.getElementById('userList');
        tbody.innerHTML = `<tr><td colspan="12" class="table-feedback-cell error" style="text-align: center; padding: 28px;">加载失败: ${message}</td></tr>`;
    }

    /**
     * 鼠标悬停停顿展示错误数据弹框
     * @param {Object} item - 行数据对象
     * @param {DOMRect} rowRect - 触发行的坐标位置
     * @param {number} mouseX - 鼠标当前X坐标
     * @param {number} mouseY - 鼠标当前Y坐标
     */
    showErrorPopover(item, rowRect, mouseX, mouseY) {
        const popover = document.getElementById('errorDataPopover');
        const typeBadge = document.getElementById('popoverTypeBadge');
        const metaEl = document.getElementById('popoverMeta');
        const contentEl = document.getElementById('popoverContent');

        if (!popover || !contentEl) return;

        this.currentPopoverItem = item;

        // 计算异常类型与标签（优先以 OSS 目录来源为准，保持与异常分类列表一致）
        const exceptionType = item.sourceExceptionType || item.exceptionType || reportTypeMapping[item.reportType] || 'otherException';
        const color = exceptionTypeColors[exceptionType] || '#909399';
        const typeName = exceptionTypeNames[exceptionType] || '未知异常';

        if (typeBadge) {
            typeBadge.textContent = typeName;
            typeBadge.className = `type-badge popover-type-badge exception-tag-${exceptionType}`;
            typeBadge.style.backgroundColor = '';
        }

        const studentInfo = item.studentInfo || {};
        const deviceInfo = item.deviceInfo || {};
        const nickNameVal = item.nickName || studentInfo.nickName || studentInfo.name || item.studentName || item.name || '-';
        const schoolVal = studentInfo.shopName || item.shopName || studentInfo.schoolName || item.schoolName || '-';
        const teacherVal = studentInfo.teacherName || item.teacherName || studentInfo.teacher || item.teacher || '-';
        const rawGrade = studentInfo.gradeName || item.gradeName || studentInfo.grade || item.grade || studentInfo.className || item.className || '';
        const gradeVal = this.formatGrade(rawGrade);
        const rawVersionVal = deviceInfo.versionName || item.versionName || studentInfo.versionName || item.appVersion || item.clientVersion || studentInfo.appVersion || item.version || '-';
        const versionVal = (typeof rawVersionVal === 'string' && /^v?\d+(\.\d+)+/i.test(rawVersionVal.trim()) && !rawVersionVal.includes(',')) ? rawVersionVal.trim() : '-';
        const deviceIdVal = deviceInfo.deviceId || item.deviceId || studentInfo.deviceId || '-';
        const timeVal = this.formatReportTime(item.errorTime || item.reportTime || '-');

        if (metaEl) {
            metaEl.innerHTML = `
                <span><strong>学生:</strong> ${escapeHtml(nickNameVal)}</span>
                <span><strong>学校:</strong> ${escapeHtml(schoolVal)}</span>
                <span><strong>老师:</strong> ${escapeHtml(teacherVal)}</span>
                <span><strong>年级:</strong> ${escapeHtml(gradeVal)}</span>
                <span><strong>版本:</strong> ${escapeHtml(versionVal)}</span>
                ${deviceIdVal && deviceIdVal !== '-' ? `<span><strong>设备ID:</strong> ${escapeHtml(deviceIdVal)}</span>` : ''}
                <span><strong>时间:</strong> ${timeVal}</span>
            `;
        }

        // 解析并格式化错误数据
        let errorDataText = '';
        if (item.errorData) {
            if (typeof item.errorData === 'object') {
                errorDataText = JSON.stringify(item.errorData, null, 2);
            } else if (typeof item.errorData === 'string') {
                try {
                    const parsed = JSON.parse(item.errorData);
                    errorDataText = JSON.stringify(parsed, null, 2);
                } catch (e) {
                    errorDataText = item.errorData;
                }
            }
        } else if (item.stackTrace) {
            errorDataText = item.stackTrace;
        } else if (item.isTxtOnly) {
            errorDataText = `【TXT崩溃日志】\n文件标识: crash_${item.reportTime || item.index}.txt\n发生时间: ${timeVal}\n可点击「查看详情」下载或查阅完整Crash日志。`;
        } else {
            // 构造简要摘要数据
            const summary = {
                loginName: item.loginName || item.userId,
                errorTime: item.errorTime,
                exceptionType: typeName,
                appVersion: deviceInfo.versionName || item.versionName || item.version || '-',
                deviceName: deviceInfo.deviceName || item.deviceName || (item.studentInfo && item.studentInfo.deviceName) || '-',
                deviceId: deviceInfo.deviceId || item.deviceId || (item.studentInfo && item.studentInfo.deviceId) || '-',
                remark: '暂无独立errorData字段，可进入详情页查看完整信息'
            };
            errorDataText = JSON.stringify(summary, null, 2);
        }

        // JSON Syntax Highlight Helper
        function syntaxHighlightJson(jsonStr) {
            const escaped = jsonStr.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            return escaped.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, function (match) {
                let cls = 'json-number';
                if (/^"/.test(match)) {
                    if (/:$/.test(match)) {
                        cls = 'json-key';
                    } else {
                        cls = 'json-string';
                    }
                } else if (/true|false/.test(match)) {
                    cls = 'json-boolean';
                } else if (/null/.test(match)) {
                    cls = 'json-null';
                }
                return '<span class="' + cls + '">' + match + '</span>';
            });
        }

        if (errorDataText) {
            try {
                const parsed = JSON.parse(errorDataText);
                contentEl.innerHTML = syntaxHighlightJson(JSON.stringify(parsed, null, 2));
            } catch (e) {
                if (/^\s*[\{\[]/.test(errorDataText)) {
                    contentEl.innerHTML = syntaxHighlightJson(errorDataText);
                } else {
                    contentEl.textContent = errorDataText;
                }
            }
        } else {
            contentEl.textContent = '-';
        }

        // 计算弹框定位（防止超出屏幕边界）
        popover.style.display = 'flex';

        const popoverWidth = 480;
        const popoverHeight = popover.offsetHeight || 320;
        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight;

        let left = (mouseX || rowRect.left + 80) + 15;
        let top = (mouseY || rowRect.top) + 10;

        // 右边界防溢出
        if (left + popoverWidth > screenWidth - 20) {
            left = Math.max(20, screenWidth - popoverWidth - 20);
        }

        // 下边界防溢出，若下方空间不足则弹出在上方
        if (top + popoverHeight > screenHeight - 20) {
            top = Math.max(20, (rowRect.top || mouseY) - popoverHeight - 10);
        }

        popover.style.left = `${left}px`;
        popover.style.top = `${top}px`;
    }

    /**
     * 延时隐藏错误数据弹框
     */
    scheduleHidePopover() {
        if (this.popoverHideTimer) {
            clearTimeout(this.popoverHideTimer);
        }
        this.popoverHideTimer = setTimeout(() => {
            this.hideErrorPopover();
        }, 200);
    }

    /**
     * 立即隐藏错误数据弹框
     */
    hideErrorPopover() {
        const popover = document.getElementById('errorDataPopover');
        if (popover) {
            popover.style.display = 'none';
        }
        if (this.hoverTimer) {
            clearTimeout(this.hoverTimer);
            this.hoverTimer = null;
        }
        if (this.popoverHideTimer) {
            clearTimeout(this.popoverHideTimer);
            this.popoverHideTimer = null;
        }
    }

    /**
     * 渲染用户列表表格数据
     * @param {Array} data - 需要渲染的数据数组
     */
    renderUserList(data) {
        const tbody = document.getElementById('userList');
        tbody.innerHTML = '';
        this.hideErrorPopover();

        // 无数据时的缺省页渲染
        if (!data || data.length === 0) {
            tbody.innerHTML = '<tr><td colspan="12" class="table-feedback-cell empty" style="text-align: center; padding: 28px;">暂无数据</td></tr>';
            return;
        }

        // 根据发生时间（errorTime）进行降序排序
        const sortedData = [...data].sort((a, b) => {
            const timeA = a.errorTime || '';
            const timeB = b.errorTime || '';
            if (!timeA) return 1;
            if (!timeB) return -1;
            return timeB.localeCompare(timeA);
        });

        if (window.updateVersionColorMapping) {
            window.updateVersionColorMapping(sortedData);
        }

        // 循环遍历渲染数据行
        const fragment = document.createDocumentFragment();
        sortedData.forEach((item, index) => {
            const tr = document.createElement('tr');
            tr.style.cursor = 'pointer';

            // 生成唯一的Item标识
            const itemKey = `${item.loginName || item.userId || ''}_${item.reportTime || item.errorTime || ''}_${item.id !== undefined ? item.id : (item.index !== undefined ? item.index : index)}`;
            tr.dataset.itemKey = itemKey;

            // 如果该项之前已被选中，恢复其高亮背景与选中状态
            const isSelected = (this.selectedItemKey === itemKey);
            if (isSelected) {
                tr.classList.add('selected-row');
            }

            // 单击行：更换背景颜色（选中当前Item，取消其他Item的选中状态）
            tr.addEventListener('click', (e) => {
                // 如果点击的是查看详情按钮或定位按钮本身，由按钮自己的事件处理
                if (e.target.closest('.view-detail-btn') || e.target.closest('button[data-action="locateMap"]')) return;

                // 移除所有已选行的选中样式与按钮高亮
                tbody.querySelectorAll('tr.selected-row').forEach(row => {
                    row.classList.remove('selected-row');
                });
                tbody.querySelectorAll('.view-detail-btn.selected').forEach(btn => {
                    btn.classList.remove('selected');
                });

                // 为当前点击的行添加选中样式与按钮高亮
                tr.classList.add('selected-row');
                const btn = tr.querySelector('.view-detail-btn');
                if (btn) btn.classList.add('selected');

                this.selectedItemKey = itemKey;
                sessionStorage.setItem('singleQuery_selectedItemKey', itemKey);
            });

            // 鼠标悬停停顿逻辑：悬停超过350ms时弹出错误数据弹框
            tr.addEventListener('mouseenter', (e) => {
                if (this.popoverHideTimer) {
                    clearTimeout(this.popoverHideTimer);
                    this.popoverHideTimer = null;
                }
                if (this.hoverTimer) {
                    clearTimeout(this.hoverTimer);
                    this.hoverTimer = null;
                }

                // 如果鼠标当前已经在“查看详情”或“定位”按钮上，不触发弹框
                const detailBtn = tr.querySelector('.view-detail-btn');
                const locateBtnEl = tr.querySelector('button[data-action="locateMap"]');
                if ((detailBtn && (detailBtn === e.target || detailBtn.contains(e.target) || detailBtn.matches(':hover'))) ||
                    (locateBtnEl && (locateBtnEl === e.target || locateBtnEl.contains(e.target) || locateBtnEl.matches(':hover')))) {
                    return;
                }

                const rect = tr.getBoundingClientRect();
                const clientX = e.clientX;
                const clientY = e.clientY;

                this.hoverTimer = setTimeout(() => {
                    const currentDetailBtn = tr.querySelector('.view-detail-btn');
                    if (currentDetailBtn && currentDetailBtn.matches(':hover')) {
                        return;
                    }
                    this.showErrorPopover(item, rect, clientX, clientY);
                }, 350);
            });

            // 鼠标离开行：取消悬停计时并延时隐藏弹框
            tr.addEventListener('mouseleave', () => {
                if (this.hoverTimer) {
                    clearTimeout(this.hoverTimer);
                    this.hoverTimer = null;
                }
                this.scheduleHidePopover();
            });

            // 计算当前行数据的异常类型（优先以 OSS 目录来源 sourceExceptionType 为准，再依次回退 exceptionType、reportType映射值，缺省为 otherException）
            const exceptionType = item.sourceExceptionType || item.exceptionType || reportTypeMapping[item.reportType] || 'otherException';
            const color = exceptionTypeColors[exceptionType] || '#909399';

            const studentInfo = item.studentInfo || {};
            const studentName = item.nickName || studentInfo.nickName || studentInfo.name || item.studentName || item.name || item.userName || studentInfo.userName || '-';
            const schoolName = studentInfo.shopName || item.shopName || studentInfo.schoolName || item.schoolName || studentInfo.shop || item.shop || '-';
            const teacherName = studentInfo.teacherName || item.teacherName || studentInfo.teacher || item.teacher || '-';

            const rawGrade = studentInfo.gradeName || item.gradeName || studentInfo.grade || item.grade || studentInfo.className || item.className || '';
            const gradeDisplay = this.formatGrade(rawGrade);

            const deviceInfo = item.deviceInfo || {};
            const rawAppVersion = deviceInfo.versionName || item.versionName || studentInfo.versionName || item.appVersion || item.clientVersion || studentInfo.appVersion || item.version || '-';
            const appVersion = (typeof rawAppVersion === 'string' && /^v?\d+(\.\d+)+/i.test(rawAppVersion.trim()) && !rawAppVersion.includes(',')) ? rawAppVersion.trim() : '-';
            const versionHtml = window.createVersionBadgeHtml
                ? window.createVersionBadgeHtml(appVersion)
                : `<span class="version-badge">${escapeHtml(appVersion)}</span>`;

            const deviceName = deviceInfo.deviceName || item.deviceName || studentInfo.deviceName || item.phoneModel || studentInfo.phoneModel || (item.meta && item.meta.phoneModel) || '-';
            const deviceId = deviceInfo.deviceId || item.deviceId || studentInfo.deviceId || '-';

            const gradeHtml = gradeDisplay !== '-'
                ? `<span class="grade-badge">${escapeHtml(gradeDisplay)}</span>`
                : `<span style="color: #909399;">-</span>`;

            const serviceName = studentInfo.serviceName || item.serviceName || '-';
            const cardTypeHtml = serviceName && serviceName !== '-'
                ? `<span class="student-card-badge" title="${escapeHtml(serviceName)}">${escapeHtml(serviceName)}</span>`
                : `<span style="color: #909399;">-</span>`;

            const exceptionName = exceptionTypeNames[exceptionType] || '-';
            const locInfo = item.locationInfo || (item.studentInfo && item.studentInfo.locationInfo) || (item.rawData && item.rawData.locationInfo);
            const hasLocation = locInfo && typeof locInfo.latitude !== 'undefined' && typeof locInfo.longitude !== 'undefined' && locInfo.latitude !== null && locInfo.longitude !== null && locInfo.latitude !== '' && locInfo.longitude !== '';

            tr.innerHTML = `
                <td class="index-cell" style="text-align: center;">${index + 1}</td>
                <td class="student-cell" title="${escapeHtml(studentName)}">
                    <span class="student-name-text">${escapeHtml(studentName)}</span>
                </td>
                <td class="school-cell" title="${escapeHtml(schoolName)}">${escapeHtml(schoolName)}</td>
                <td class="teacher-cell" title="${escapeHtml(teacherName)}">${escapeHtml(teacherName)}</td>
                <td style="text-align: center;">${gradeHtml}</td>
                <td class="card-type-cell" style="text-align: center;">${cardTypeHtml}</td>
                <td style="text-align: center;">${versionHtml}</td>
                <td class="device-cell" style="text-align: center;" title="${escapeHtml(deviceName + (deviceId && deviceId !== '-' ? '\n设备ID: ' + deviceId : ''))}">${escapeHtml(deviceName)}</td>
                <td class="time-cell" style="text-align: center;">
                    <span class="error-time-badge">${this.formatReportTime(item.errorTime || item.reportTime || '-')}</span>
                </td>
                <td style="text-align: center;">
                    <span class="type-badge exception-status-badge exception-tag-${exceptionType}">${exceptionName}</span>
                </td>
                <td class="location-cell" style="text-align: center;">
                    ${hasLocation ? `
                        <button class="dau-loc-tag-btn" data-action="locateMap" title="点击在地图上查看位置：${locInfo.latitude}, ${locInfo.longitude}">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
                                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
                            </svg>
                            <span>定位</span>
                        </button>
                    ` : '<span style="color: #94a3b8; font-size: 13px;">-</span>'}
                </td>
                <td style="text-align: center;">
                    <button class="view-detail-btn ${isSelected ? 'selected' : ''}" title="查看完整详情">
                        <span>查看详情</span>
                        <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
                            <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/>
                        </svg>
                    </button>
                </td>
            `;

            // 点击定位按钮直接在地图上定位
            const locateBtn = tr.querySelector('button[data-action="locateMap"]');
            if (locateBtn) {
                locateBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (hasLocation && window.MapHelper) {
                        window.MapHelper.openSingleStudentMap({
                            studentName: studentName !== '-' ? studentName : (item.loginName || '学生'),
                            loginName: item.loginName || item.userId || '-',
                            schoolName: schoolName !== '-' ? schoolName : '-',
                            latitude: locInfo.latitude,
                            longitude: locInfo.longitude,
                            updateTime: locInfo.updateTime || item.errorTime || item.reportTime || '-'
                        });
                    }
                });
            }

            // 双击行 或 点击“查看详情”按钮：跳转至详情页
            const navigateToDetail = (e) => {
                if (e) e.stopPropagation();
                // 保持该行选中状态与按钮高亮
                tbody.querySelectorAll('tr.selected-row').forEach(row => {
                    row.classList.remove('selected-row');
                });
                tbody.querySelectorAll('.view-detail-btn.selected').forEach(btn => {
                    btn.classList.remove('selected');
                });

                tr.classList.add('selected-row');
                const btn = tr.querySelector('.view-detail-btn');
                if (btn) btn.classList.add('selected');

                this.selectedItemKey = itemKey;
                sessionStorage.setItem('singleQuery_selectedItemKey', itemKey);
                this.hideErrorPopover();

                const studentInfo = item.studentInfo || {};
                const resolvedLoginName = item.loginName || studentInfo.loginName || item.userId || this.currentFilters.username || '';
                const resolvedUserId = item.userId || studentInfo.id || studentInfo.userId || this.currentFilters.username || '';
                const itemWithIndex = {
                    ...item,
                    loginName: resolvedLoginName,
                    userId: resolvedUserId,
                    searchUsername: this.currentFilters.username || '',
                    searchDate: this.currentFilters.date || '',
                    index: index + 1
                };
                // 标记进入详情页，确保返回时能够识别并保持列表状态
                sessionStorage.setItem('fromHomeDetail', 'true');
                try {
                    sessionStorage.setItem('detailData', JSON.stringify(itemWithIndex));
                } catch (e) {
                    console.warn('detailData 保存超出限额，清理其他页面历史缓存后重试:', e);
                    this.freeUpStorageSpace();
                    try {
                        sessionStorage.setItem('detailData', JSON.stringify(itemWithIndex));
                    } catch (err2) {
                        console.error('保存 detailData 失败:', err2);
                    }
                }
                window.location.href = `../HomeDetail/homeDetail.html`;
            };

            tr.addEventListener('dblclick', navigateToDetail);

            const detailBtn = tr.querySelector('.view-detail-btn');
            if (detailBtn) {
                detailBtn.addEventListener('click', navigateToDetail);

                // 鼠标移入“查看详情”按钮时，禁止弹框并立即关闭已展示的弹框
                detailBtn.addEventListener('mouseenter', (e) => {
                    e.stopPropagation();
                    if (this.hoverTimer) {
                        clearTimeout(this.hoverTimer);
                        this.hoverTimer = null;
                    }
                    this.hideErrorPopover();
                });

                // 鼠标离开“查看详情”按钮但仍在当前行时，恢复悬停弹框计时
                detailBtn.addEventListener('mouseleave', (e) => {
                    if (tr.matches(':hover')) {
                        const rect = tr.getBoundingClientRect();
                        const clientX = e.clientX;
                        const clientY = e.clientY;
                        this.hoverTimer = setTimeout(() => {
                            if (detailBtn.matches(':hover')) return;
                            this.showErrorPopover(item, rect, clientX, clientY);
                        }, 350);
                    }
                });
            }

            fragment.appendChild(tr);
        });
        tbody.appendChild(fragment);
    }

    /**
     * 控制“导出评测数据”按钮的显隐（仅在选择“音视频测试”类型时显示）
     */
    updateAudioVideoExportBtnVisibility() {
        const btn = document.getElementById('exportAudioVideoEvalBtn');
        if (!btn) return;
        const isAudioVideoTest = this.currentFilters.exceptionType === 'audioVideoTest';
        btn.style.display = isAudioVideoTest ? 'inline-flex' : 'none';
    }

    /**
     * 按照用户选择的异常类型对本地已拉取的数据进行过滤并调用渲染
     */
    applyFilter() {
        this.updateAudioVideoExportBtnVisibility();
        const { exceptionType } = this.currentFilters;
        if (exceptionType === 'all' || !exceptionType) {
            // 显示全部数据
            this.renderUserList(this.allData);
        } else {
            // 过滤匹配对应异常类型的数据
            const filteredData = this.allData.filter(item => {
                const itemType = item.sourceExceptionType || item.exceptionType || reportTypeMapping[item.reportType];
                return itemType === exceptionType;
            });
            this.renderUserList(filteredData);
        }
    }

    /**
     * 格式化报告时间 (例如：2026_09_17_144933 -> 2026年09月17日 14时49分33秒)
     */
    formatReportTime(dateInput) {
        if (!dateInput && dateInput !== 0) return '-';
        const str = String(dateInput).trim();
        if (!str || str === '-') return '-';

        // 1. 紧凑型: 2026_09_17_144933 或 2026_09_17_144933_999
        const matchCompactTime = str.match(/(\d{4})_(\d{2})_(\d{2})_(\d{2})(\d{2})(\d{2})/);
        if (matchCompactTime) {
            return `${matchCompactTime[1]}年${matchCompactTime[2]}月${matchCompactTime[3]}日 ${matchCompactTime[4]}时${matchCompactTime[5]}分${matchCompactTime[6]}秒`;
        }

        // 2. 下划线型: 2026_09_17_14_49_33
        const matchUnderscore = str.match(/(\d{4})_(\d{2})_(\d{2})_(\d{2})_(\d{2})_(\d{2})/);
        if (matchUnderscore) {
            return `${matchUnderscore[1]}年${matchUnderscore[2]}月${matchUnderscore[3]}日 ${matchUnderscore[4]}时${matchUnderscore[5]}分${matchUnderscore[6]}秒`;
        }

        // 3. 标准日期格式
        try {
            const dt = new Date(str.includes('-') ? str.replace(/-/g, '/') : str);
            if (!isNaN(dt.getTime())) {
                const y = dt.getFullYear();
                const m = String(dt.getMonth() + 1).padStart(2, '0');
                const d = String(dt.getDate()).padStart(2, '0');
                const hh = String(dt.getHours()).padStart(2, '0');
                const mm = String(dt.getMinutes()).padStart(2, '0');
                const ss = String(dt.getSeconds()).padStart(2, '0');
                return `${y}年${m}月${d}日 ${hh}时${mm}分${ss}秒`;
            }
        } catch (e) { }

        return str;
    }

    /**
     * 导出当前数据为 Excel 表格
     * 前五列：学生姓名、错误时间、评测类型、音视频内容、音视频地址
     * 后续列：基本信息其余字段（登录名、用户ID、学校、学校ID、教学老师、卡类型、评测内容、报告时间、版本、设备型号、系统版本）
     * 最后一列：错误数据
     */
    exportToExcel() {
        const { exceptionType, username, date } = this.currentFilters;
        let exportList = this.allData;
        if (exceptionType && exceptionType !== 'all') {
            exportList = this.allData.filter(item => {
                const itemType = item.sourceExceptionType || item.exceptionType || reportTypeMapping[item.reportType];
                return itemType === exceptionType;
            });
        }

        if (!exportList || exportList.length === 0) {
            alert('当前没有可导出的数据，请先搜索数据！');
            return;
        }

        // 表头：前五列为指定字段，其后加载基本信息其余列，最后再添加一列错误数据
        const headers = [
            '学生姓名',
            '错误时间',
            '评测类型',
            '音视频内容',
            '音视频地址',
            '登录名',
            '用户ID',
            '学校',
            '学校ID',
            '教学老师',
            '年级',
            '卡类型',
            '评测内容',
            '报告时间',
            '版本',
            '设备型号',
            '设备ID',
            '系统版本',
            '错误数据'
        ];

        const rows = exportList.map(item => {
            const studentInfo = item.studentInfo || {};

            // 1. 学生姓名
            const studentName = item.nickName || studentInfo.nickName || studentInfo.name || item.studentName || item.name || '-';

            // 2. 错误时间
            const errorTime = this.formatReportTime(item.errorTime || item.happenTime || item.reportTime || item.time || '-');

            // 3. 评测类型
            const type = item.sourceExceptionType || item.exceptionType || reportTypeMapping[item.reportType] || 'otherException';
            const typeName = exceptionTypeNames[type] || item.exceptionType || '-';

            // 4. 音视频内容
            let contentVal = item.content !== undefined && item.content !== null ? item.content : studentInfo.content;
            let contentStr = '-';
            if (contentVal !== undefined && contentVal !== null && contentVal !== '') {
                contentStr = typeof contentVal === 'object' ? JSON.stringify(contentVal) : String(contentVal);
            }

            // 5. 音视频地址
            const mediaUrl = item.mediaUrl || studentInfo.mediaUrl || '-';

            // 6. 登录名
            const loginName = item.loginName || studentInfo.loginName || item.userId || '-';

            // 7. 用户ID
            const userId = item.userId || studentInfo.id || studentInfo.userId || '-';

            // 8. 学校
            const schoolName = studentInfo.shopName || item.shopName || studentInfo.schoolName || item.schoolName || '-';

            // 9. 学校ID
            const schoolId = studentInfo.shopId || item.shopId || studentInfo.schoolId || item.schoolId || '-';

            // 10. 教学老师
            const teacherName = studentInfo.teacherName || item.teacherName || '-';

            // 11. 年级
            const rawGrade = studentInfo.gradeName || item.gradeName || studentInfo.grade || item.grade || studentInfo.className || item.className || '';
            const gradeName = this.formatGrade(rawGrade);

            // 12. 卡类型
            const serviceName = studentInfo.serviceName || item.serviceName || '-';

            // 13. 评测内容
            const identity = item.identity || studentInfo.identity || '-';

            // 14. 报告时间
            const rawReportTime = item.reportTime || item.report_time || '-';
            const reportTime = this.formatReportTime(rawReportTime);

            const deviceInfo = item.deviceInfo || {};

            // 15. 版本
            const appVersion = deviceInfo.versionName || item.versionName || item.version || item.appVersion || (studentInfo && studentInfo.versionName) || '-';

            // 16. 设备型号
            const deviceName = deviceInfo.deviceName || item.deviceName || (studentInfo && studentInfo.deviceName) || item.phoneModel || '-';

            // 16.5 设备ID
            const deviceId = deviceInfo.deviceId || item.deviceId || (studentInfo && studentInfo.deviceId) || '-';

            // 17. 系统版本
            const phonePlatformVersion = deviceInfo.phonePlatformVersion || item.phonePlatformVersion || (studentInfo && studentInfo.phonePlatformVersion) || '-';

            // 18. 错误数据
            let errorDataVal = item.errorData !== undefined && item.errorData !== null ? item.errorData : '-';
            let errorDataStr = '-';
            if (errorDataVal !== undefined && errorDataVal !== null && errorDataVal !== '') {
                errorDataStr = typeof errorDataVal === 'object' ? JSON.stringify(errorDataVal) : String(errorDataVal);
            }

            return [
                studentName,
                errorTime,
                typeName,
                contentStr,
                mediaUrl,
                loginName,
                userId,
                schoolName,
                schoolId,
                teacherName,
                gradeName,
                serviceName,
                identity,
                reportTime,
                appVersion,
                deviceName,
                deviceId,
                phonePlatformVersion,
                errorDataStr
            ];
        });

        const dateStr = date || new Date().toISOString().split('T')[0];
        const userStr = username ? `_${username}` : '';
        const filename = `异常数据报表_${dateStr}${userStr}.xlsx`;

        // 优先使用 SheetJS 导出原生 .xlsx 格式文件
        if (typeof XLSX !== 'undefined') {
            const data = [headers, ...rows];
            const ws = XLSX.utils.aoa_to_sheet(data);

            // 自定义各列列宽
            ws['!cols'] = [
                { wch: 18 }, // 学生姓名
                { wch: 22 }, // 错误时间
                { wch: 16 }, // 评测类型
                { wch: 40 }, // 音视频内容
                { wch: 50 }, // 音视频地址
                { wch: 18 }, // 登录名
                { wch: 16 }, // 用户ID
                { wch: 20 }, // 学校
                { wch: 16 }, // 学校ID
                { wch: 16 }, // 教学老师
                { wch: 14 }, // 年级
                { wch: 18 }, // 卡类型
                { wch: 30 }, // 评测内容
                { wch: 22 }, // 报告时间
                { wch: 14 }, // 版本
                { wch: 18 }, // 设备型号
                { wch: 24 }, // 设备ID
                { wch: 16 }, // 系统版本
                { wch: 45 }  // 错误数据
            ];

            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, '数据列表');
            XLSX.writeFile(wb, filename);
        } else {
            // 降级方案：导出带 UTF-8 BOM 的 CSV 文件（Excel 双击直接打开不乱码）
            this.exportToCsvFallback(headers, rows, filename.replace('.xlsx', '.csv'));
        }
    }

    /**
     * 解析音视频测试 errorData 字段中的单词及各评测引擎数据
     * 示例格式：
     * 模式: 推流评测(纯数据流), 单词: stay (ID: 7), 先声: 100分, 驰声: 100分, 讯飞: 94分, 自研: 99分 (全量收集)。音素明细: [先声] s:100分, t:100分, eɪ:100分 | [驰声] s:100分, t:100分, ey:100分 | [讯飞] s:82分, t:100分, eh:97分 | [自研] s:99分, t:100分, ey:100分
     */
    parseAudioVideoEvalErrorData(rawErrorData) {
        let text = '';
        if (rawErrorData !== undefined && rawErrorData !== null) {
            if (typeof rawErrorData === 'string') {
                text = rawErrorData.trim();
                if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith('{') && text.endsWith('}'))) {
                    try {
                        const parsed = JSON.parse(text);
                        if (typeof parsed === 'string') {
                            text = parsed.trim();
                        } else if (parsed && typeof parsed === 'object') {
                            text = String(parsed.errorData || parsed.message || parsed.msg || text).trim();
                        }
                    } catch (_) { }
                }
            } else if (typeof rawErrorData === 'object') {
                text = String(rawErrorData.errorData || rawErrorData.message || rawErrorData.msg || JSON.stringify(rawErrorData)).trim();
            } else {
                text = String(rawErrorData).trim();
            }
        }

        const result = {
            mode: '',
            word: '',
            wordId: '',
            remark: '',
            engineScores: {},
            enginePhonemes: {},
            engineOrder: [],
            rawText: text
        };

        if (!text) return result;

        const addEngine = (name) => {
            if (name && !result.engineOrder.includes(name)) {
                result.engineOrder.push(name);
            }
        };

        // 拆分为头部汇总信息和音素明细两部分
        const phonemeSplit = text.split(/(?:[。.]\s*)?音素明细\s*[:：]\s*/);
        const summaryPart = (phonemeSplit[0] || '').replace(/[。.]\s*$/, '').trim();
        const phonemePart = phonemeSplit.length > 1 ? phonemeSplit.slice(1).join('音素明细: ').trim() : '';

        // 1. 解析汇总部分：模式、单词(ID)、各评测引擎得分及备注
        if (summaryPart) {
            const segments = summaryPart.split(/[,，]\s*(?=[^,，()（）]+?[:：])/);
            segments.forEach(segment => {
                const seg = segment.trim();
                if (!seg) return;
                const colonIdx = seg.search(/[:：]/);
                if (colonIdx === -1) return;

                const key = seg.slice(0, colonIdx).trim();
                let val = seg.slice(colonIdx + 1).trim();
                if (!key) return;

                if (key === '模式') {
                    result.mode = val;
                } else if (key === '单词' || key === '句子' || key === '文本' || key === '内容') {
                    const idMatch = val.match(/^(.*?)\s*[(（]\s*ID\s*[:：]\s*([^)）]+)\s*[)）]$/i);
                    if (idMatch) {
                        result.word = idMatch[1].trim();
                        result.wordId = idMatch[2].trim();
                    } else {
                        result.word = val;
                    }
                } else {
                    // 提取尾部括号备注，例如 "(全量收集)"
                    const remarkMatch = val.match(/^(.*?)\s*[(（]([^)）]+)[)）]$/);
                    if (remarkMatch && remarkMatch[1].trim()) {
                        val = remarkMatch[1].trim();
                        const remarkText = remarkMatch[2].trim();
                        if (remarkText) {
                            result.remark = result.remark ? `${result.remark}; ${remarkText}` : remarkText;
                        }
                    }

                    const scoreMatch = val.match(/^(-?\d+(?:\.\d+)?)\s*分?$/);
                    result.engineScores[key] = scoreMatch ? Number(scoreMatch[1]) : val;
                    addEngine(key);
                }
            });
        }

        // 2. 解析音素明细部分：按 | 分隔各评测引擎的音素得分
        if (phonemePart) {
            const chunks = phonemePart.split(/\s*\|\s*/);
            chunks.forEach(chunk => {
                const trimmed = chunk.trim();
                if (!trimmed) return;
                const match = trimmed.match(/^[\[【]([^\]】]+)[\]】]\s*(.*)$/);
                if (match) {
                    const engineName = match[1].trim();
                    const detail = match[2].trim();
                    if (engineName) {
                        result.enginePhonemes[engineName] = detail;
                        addEngine(engineName);
                    }
                }
            });
        }

        return result;
    }

    /**
     * 导出音视频测试各评测引擎对比数据为 Excel 表格
     * 前面放单词及单词ID，后面放各个评测引擎获得的得分与音素明细
     */
    exportAudioVideoEvalToExcel() {
        const { username, date } = this.currentFilters;
        const exportList = (this.allData || []).filter(item => {
            const itemType = item.sourceExceptionType || item.exceptionType || reportTypeMapping[item.reportType];
            return itemType === 'audioVideoTest';
        });

        if (!exportList || exportList.length === 0) {
            alert('当前没有可导出的音视频测试数据，请先搜索数据！');
            return;
        }

        const parsedItems = exportList.map(item => ({
            item,
            parsed: this.parseAudioVideoEvalErrorData(item.errorData)
        }));

        // 固定优先展示常用四个评测引擎，并自动兼容动态新增的其他评测引擎
        const defaultEngines = ['先声', '驰声', '讯飞', '自研'];
        const engines = [...defaultEngines];
        parsedItems.forEach(({ parsed }) => {
            parsed.engineOrder.forEach(engineName => {
                if (engineName && !engines.includes(engineName)) {
                    engines.push(engineName);
                }
            });
        });

        // 表头：前面放单词，后面放各个评测引擎的得分及音素明细，再附带模式与基础信息
        const headers = [
            '单词',
            '单词ID',
            ...engines.map(e => `${e}(分)`),
            ...engines.map(e => `${e}音素明细`),
            '评测模式',
            '备注',
            '评测时间',
            '学生姓名',
            '原始errorData'
        ];

        const rows = parsedItems.map(({ item, parsed }) => {
            const studentInfo = item.studentInfo || {};
            const studentName = item.nickName || studentInfo.nickName || studentInfo.name || item.studentName || item.name || '-';
            const evalTime = this.formatReportTime(item.errorTime || item.happenTime || item.reportTime || item.time || '-');

            return [
                parsed.word || '-',
                parsed.wordId || '-',
                ...engines.map(e => (parsed.engineScores[e] !== undefined ? parsed.engineScores[e] : '-')),
                ...engines.map(e => (parsed.enginePhonemes[e] !== undefined && parsed.enginePhonemes[e] !== '' ? parsed.enginePhonemes[e] : '-')),
                parsed.mode || '-',
                parsed.remark || '-',
                evalTime,
                studentName,
                parsed.rawText || '-'
            ];
        });

        const dateStr = date || new Date().toISOString().split('T')[0];
        const userStr = username ? `_${username}` : '';
        const filename = `音视频评测数据_${dateStr}${userStr}.xlsx`;

        if (typeof XLSX !== 'undefined') {
            const data = [headers, ...rows];
            const ws = XLSX.utils.aoa_to_sheet(data);

            ws['!cols'] = [
                { wch: 18 }, // 单词
                { wch: 10 }, // 单词ID
                ...engines.map(() => ({ wch: 12 })), // 各引擎得分
                ...engines.map(() => ({ wch: 32 })), // 各引擎音素明细
                { wch: 22 }, // 评测模式
                { wch: 14 }, // 备注
                { wch: 24 }, // 评测时间
                { wch: 16 }, // 学生姓名
                { wch: 60 }  // 原始errorData
            ];

            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, '音视频评测数据');
            XLSX.writeFile(wb, filename);
        } else {
            this.exportToCsvFallback(headers, rows, filename.replace('.xlsx', '.csv'));
        }
    }

    /**
     * 降级方案：导出带 UTF-8 BOM 的 CSV 文件
     */
    exportToCsvFallback(headers, rows, filename) {
        const formatCell = (val) => {
            const str = String(val === undefined || val === null ? '' : val);
            if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
                return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
        };

        const csvContent = '\uFEFF' + [headers, ...rows].map(row => row.map(formatCell).join(',')).join('\r\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        const url = URL.createObjectURL(blob);
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    /**
     * 删除该用户的个人数据
     * 支持删除指定日期下的所有异常数据与文件，若未选日期则扫描所有日期历史文件夹
     */
    async handleDeleteUserData() {
        const usernameInput = document.getElementById('username');
        const dateInput = document.getElementById('date');
        const username = (usernameInput ? usernameInput.value : this.currentFilters.username || '').trim();
        const date = (dateInput ? dateInput.value : this.currentFilters.date || '').trim();

        if (!username) {
            alert('请先输入要删除的用户名/账号！');
            if (usernameInput) usernameInput.focus();
            return;
        }

        const client = this.getOssClient();
        if (!client) {
            alert('尚未配置 OSS 凭证，无法执行删除操作！请前往「OSS 工具」页面配置 AccessKey 凭证。');
            return;
        }

        const deleteBtn = document.getElementById('deleteUserDataBtn');
        const setBtnState = (loading, text) => {
            if (!deleteBtn) return;
            deleteBtn.disabled = loading;
            if (loading) {
                deleteBtn.innerHTML = `
                    <svg class="spin-icon" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                        <path d="M12 4V2C6.48 2 2 6.48 2 12h2c0-4.41 3.59-8 8-8z"/>
                    </svg>
                    <span>${text || '正在处理...'}</span>
                `;
            } else {
                deleteBtn.innerHTML = `
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                        <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                    </svg>
                    <span>删除个人数据</span>
                `;
            }
        };

        setBtnState(true, '正在检索数据...');

        try {
            const formattedDate = date ? this.formatDateForUrl(date) : '';
            let targetPrefixes = [];
            let scopeDesc = '';

            if (formattedDate) {
                targetPrefixes.push(`usertemp/xuelianxitong/${formattedDate}/${username}/`);
                scopeDesc = `【${date}】日期`;
            } else {
                // 如果没有日期，扫描所有日期文件夹中的该用户数据
                const dateListRes = await client.list({
                    prefix: 'usertemp/xuelianxitong/',
                    delimiter: '/'
                });
                const prefixes = dateListRes.prefixes || [];
                targetPrefixes = prefixes.map(p => `${p}${username}/`);
                scopeDesc = '所有日期历史记录';
            }

            // 递归扫描目标前缀下的所有对象 Key
            const allKeys = [];
            for (const prefix of targetPrefixes) {
                let marker = null;
                do {
                    const listParams = {
                        prefix: prefix,
                        'max-keys': 1000
                    };
                    if (marker) listParams.marker = marker;
                    const res = await client.list(listParams);
                    const objs = res.objects || [];
                    objs.forEach(obj => {
                        if (obj.name && !obj.name.endsWith('/')) {
                            allKeys.push(obj.name);
                        }
                    });
                    marker = res.isTruncated ? res.nextMarker : null;
                } while (marker);
            }

            if (allKeys.length === 0) {
                setBtnState(false);
                alert(`未检索到用户【${username}】在${scopeDesc}下的任何数据文件。`);
                return;
            }

            setBtnState(false);

            // 弹出强提醒确认框
            const confirmed = confirm(
                `⚠️ 高危操作确认：\n\n确定要永久删除用户【${username}】在${scopeDesc}的全部数据吗？\n\n共检索到 ${allKeys.length} 个文件（包括各类异常日志、音视频及 crash 文件）。\n\n此操作为物理删除且无法恢复，是否确认删除？`
            );

            if (!confirmed) {
                return;
            }

            setBtnState(true, `正在删除(${allKeys.length})...`);

            // 分批调用 deleteMulti 删除
            const batchSize = 1000;
            for (let i = 0; i < allKeys.length; i += batchSize) {
                const batch = allKeys.slice(i, i + batchSize);
                if (typeof client.deleteMulti === 'function') {
                    await client.deleteMulti(batch, { quiet: true });
                } else {
                    for (const key of batch) {
                        await client.delete(key);
                    }
                }
            }

            alert(`✅ 成功删除用户【${username}】共 ${allKeys.length} 个数据文件！`);

            // 清理当前页面数据及缓存
            this.allData = [];
            this.selectedItemKey = null;
            sessionStorage.removeItem('singleQuery_selectedItemKey');
            sessionStorage.removeItem('listData');
            this.renderUserList([]);
            this.hideErrorPopover();

            // 清理异常分类详情与日活详情页的本地状态缓存，并标记强制刷新
            sessionStorage.removeItem('exception_state_cache');
            sessionStorage.removeItem('dau_state_cache');
            sessionStorage.setItem('force_refresh_exception', 'true');
            sessionStorage.setItem('force_refresh_dau', 'true');

            // 如果访问历史列表中包含该用户，同步清理
            try {
                const clickedHistory = JSON.parse(sessionStorage.getItem('clickedAccountsHistory') || '[]');
                const updatedHistory = clickedHistory.filter(acc => acc !== username);
                sessionStorage.setItem('clickedAccountsHistory', JSON.stringify(updatedHistory));
                if (sessionStorage.getItem('lastClickedAccount') === username) {
                    sessionStorage.removeItem('lastClickedAccount');
                }
            } catch (e) { }

        } catch (err) {
            console.error('删除个人数据失败:', err);
            alert('删除个人数据失败：' + (err.message || err));
        } finally {
            setBtnState(false);
        }
    }
}

// 页面 DOM 加载完毕后，实例化用户列表应用
function notifySingleQueryMenu() {
    try {
        if (window.parent && window.parent !== window) {
            window.parent.postMessage({ action: 'syncMenu', activeMenu: 'singleQuery/singleQuery.html' }, '*');
        }
    } catch (_) { }
    try {
        if (window.parent && window.parent !== window && typeof window.parent.updateActiveMenu === 'function') {
            window.parent.updateActiveMenu('singleQuery/singleQuery.html');
        }
    } catch (_) { }
}

let singleQueryAppInstance = null;
document.addEventListener('DOMContentLoaded', () => {
    notifySingleQueryMenu();
    singleQueryAppInstance = new UserListApp();
});

window.addEventListener('pageshow', () => {
    notifySingleQueryMenu();
    if (singleQueryAppInstance) {
        singleQueryAppInstance.checkBackBtnVisibility();
    }
});

// 当用户使用浏览器返回按钮离开单查询页时，提前通知父级高亮原发起模块菜单
window.addEventListener('pagehide', () => {
    const fromLog = sessionStorage.getItem('fromLogReport') === 'true';
    const fromDau = sessionStorage.getItem('fromDauDetail') === 'true';
    const fromExp = sessionStorage.getItem('fromExceptionDetail') === 'true';

    if (fromLog || fromDau || fromExp) {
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
});