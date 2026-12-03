/**
 * mapHelper.js - 地图通用工具与弹窗组件
 * 采用 Leaflet + 高德官方免鉴权高清切片瓦片（彻底解决无Key/安全密钥报错导致的底图空白无图问题）
 * 支持全国道路、建筑物、学校中文地标完整显示，毫秒级极速渲染
 */

(function (window) {
    'use strict';

    const MapHelper = {
        _leafletLoadedPromise: null,

        /**
         * 动态异步加载 Leaflet 引擎库与样式
         */
        loadLeaflet() {
            if (window.L) {
                return Promise.resolve(window.L);
            }
            if (this._leafletLoadedPromise) {
                return this._leafletLoadedPromise;
            }

            this._leafletLoadedPromise = new Promise((resolve, reject) => {
                // 加载 CSS
                if (!document.getElementById('leaflet-css')) {
                    const link = document.createElement('link');
                    link.id = 'leaflet-css';
                    link.rel = 'stylesheet';
                    link.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
                    document.head.appendChild(link);
                }

                // 加载 JS
                const script = document.createElement('script');
                script.type = 'text/javascript';
                script.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
                script.onload = () => {
                    if (window.L) {
                        resolve(window.L);
                    } else {
                        reject(new Error('Leaflet 初始化失败'));
                    }
                };
                script.onerror = () => {
                    // 降级 CDN 尝试
                    const fallbackScript = document.createElement('script');
                    fallbackScript.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
                    fallbackScript.onload = () => {
                        if (window.L) resolve(window.L);
                        else reject(new Error('Leaflet 降级加载失败'));
                    };
                    fallbackScript.onerror = (e) => reject(e);
                    document.head.appendChild(fallbackScript);
                };
                document.head.appendChild(script);
            });

            return this._leafletLoadedPromise;
        },

        /**
         * 创建高德官方高清标准路网切片图层（免 Key、绝不白板）
         */
        createAmapTileLayer(L) {
            return L.tileLayer('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {
                subdomains: ['1', '2', '3', '4'],
                minZoom: 3,
                maxZoom: 18,
                attribution: '© 高德地图 AutoNavi'
            });
        },

        /**
         * 创建高德卫星影像 + 路网标注混合图层（免 Key、深色实景不刺眼）
         */
        createAmapSatelliteLayer(L) {
            const sat = L.tileLayer('https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}', {
                subdomains: ['1', '2', '3', '4'],
                minZoom: 3,
                maxZoom: 18,
                attribution: '© 高德地图 AutoNavi'
            });
            const road = L.tileLayer('https://webst0{s}.is.autonavi.com/appmaptile?style=8&x={x}&y={y}&z={z}', {
                subdomains: ['1', '2', '3', '4'],
                minZoom: 3,
                maxZoom: 18
            });
            return L.layerGroup([sat, road]);
        },

        /**
         * 为地图挂载底图风格切换器（标准 / 暗夜 / 卫星），默认使用标准底图
         */
        attachBaseLayerSwitcher(L, map, containerEl) {
            const roadLayer = this.createAmapTileLayer(L);
            const satLayer = this.createAmapSatelliteLayer(L);

            let currentStyle = 'standard';
            let activeLayer = null;

            const applyStyle = (style) => {
                currentStyle = style;
                if (activeLayer && map.hasLayer(activeLayer)) {
                    map.removeLayer(activeLayer);
                }

                if (style === 'satellite') {
                    activeLayer = satLayer;
                    if (containerEl) containerEl.classList.remove('map-tile-dark');
                } else {
                    activeLayer = roadLayer;
                    if (containerEl) containerEl.classList.toggle('map-tile-dark', style === 'dark');
                }

                activeLayer.addTo(map);
                if (switcherEl) {
                    switcherEl.querySelectorAll('.map-style-btn').forEach(btn => {
                        btn.classList.toggle('is-active', btn.dataset.style === style);
                    });
                }
            };

            let switcherEl = null;
            if (containerEl) {
                const oldSwitcher = containerEl.querySelector('.map-style-switcher');
                if (oldSwitcher) oldSwitcher.remove();

                switcherEl = document.createElement('div');
                switcherEl.className = 'map-style-switcher';
                switcherEl.innerHTML = `
                    <button type="button" class="map-style-btn" data-style="standard" title="高德标准路网底图">标准</button>
                    <button type="button" class="map-style-btn" data-style="dark" title="暗夜护眼路网底图">暗夜</button>
                    <button type="button" class="map-style-btn" data-style="satellite" title="高德卫星实景 + 路网标注">卫星</button>
                `;
                switcherEl.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const btn = e.target.closest('.map-style-btn');
                    if (btn && btn.dataset.style && btn.dataset.style !== currentStyle) {
                        applyStyle(btn.dataset.style);
                    }
                });
                containerEl.appendChild(switcherEl);
            }

            applyStyle(currentStyle);
        },

        /**
         * 构造高德 URI API 多点标注链接（高德官方单次最多支持 10 个点）
         */
        buildAmapMultiMarkerUrl(points = []) {
            const validPoints = (points || [])
                .filter(p => p && !isNaN(parseFloat(p.lng)) && !isNaN(parseFloat(p.lat)))
                .slice(0, 10);

            if (validPoints.length === 0) return '';

            if (validPoints.length === 1) {
                const p = validPoints[0];
                const name = String(p.name || '定位点').trim();
                return `https://uri.amap.com/marker?position=${Number(p.lng).toFixed(6)},${Number(p.lat).toFixed(6)}&name=${encodeURIComponent(name)}&src=train-report-web&callnative=0`;
            }

            const markersParam = validPoints.map(p => {
                const safeName = String(p.name || '定位点')
                    .replace(/[|,]/g, ' ')
                    .trim();
                return `${Number(p.lng).toFixed(6)},${Number(p.lat).toFixed(6)},${encodeURIComponent(safeName)}`;
            }).join('|');

            return `https://uri.amap.com/marker?markers=${markersParam}&src=train-report-web&callnative=0`;
        },

        /**
         * 计算两点间的大致球面距离（单位：米）
         */
        getDistance(lat1, lng1, lat2, lng2) {
            const radLat1 = (lat1 * Math.PI) / 180;
            const radLat2 = (lat2 * Math.PI) / 180;
            const a = radLat1 - radLat2;
            const b = ((lng1 - lng2) * Math.PI) / 180;
            const s = 2 * Math.asin(Math.sqrt(Math.pow(Math.sin(a / 2), 2) +
                Math.cos(radLat1) * Math.cos(radLat2) * Math.pow(Math.sin(b / 2), 2)));
            return s * 6378137;
        },

        /**
         * 复制文本到剪贴板，并在触发按钮上给出已复制状态反馈
         */
        copyText(text, triggerBtn) {
            const value = String(text || '').trim();
            if (!value) return Promise.resolve(false);

            const fallbackCopy = () => {
                const textarea = document.createElement('textarea');
                textarea.value = value;
                textarea.setAttribute('readonly', '');
                textarea.style.position = 'fixed';
                textarea.style.top = '-9999px';
                textarea.style.left = '-9999px';
                document.body.appendChild(textarea);
                textarea.select();
                let ok = false;
                try {
                    ok = document.execCommand('copy');
                } catch (_) {
                    ok = false;
                }
                document.body.removeChild(textarea);
                return ok;
            };

            const onCopied = () => {
                if (!triggerBtn) return;
                if (!triggerBtn.dataset.originalHtml) {
                    triggerBtn.dataset.originalHtml = triggerBtn.innerHTML;
                }
                if (triggerBtn._copyResetTimer) {
                    clearTimeout(triggerBtn._copyResetTimer);
                }
                const isInline = triggerBtn.classList.contains('map-inline-copy-btn');
                triggerBtn.classList.add('is-copied');
                triggerBtn.innerHTML = isInline
                    ? '✓ 已复制'
                    : `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg><span>已复制</span>`;
                triggerBtn._copyResetTimer = setTimeout(() => {
                    triggerBtn.classList.remove('is-copied');
                    if (triggerBtn.dataset.originalHtml) {
                        triggerBtn.innerHTML = triggerBtn.dataset.originalHtml;
                    }
                }, 1500);
            };

            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                return navigator.clipboard.writeText(value).then(() => {
                    onCopied();
                    return true;
                }).catch(() => {
                    const ok = fallbackCopy();
                    if (ok) onCopied();
                    return ok;
                });
            }

            const ok = fallbackCopy();
            if (ok) onCopied();
            return Promise.resolve(ok);
        },

        /**
         * 需求一核心算法：将同学校由于学生GPS微小漂移/不同教学楼上报的偏差经纬度合并为一个学校中心点
         */
        aggregateSchoolLocations(records) {
            const schoolMap = {};

            (records || []).forEach(item => {
                const schoolKey = (item.schoolId && item.schoolId !== '-') ? item.schoolId : (item.schoolName || item.shopName || '未知学校');
                const schoolName = (item.schoolName && item.schoolName !== '-') ? item.schoolName : (item.shopName || schoolKey);

                if (!schoolMap[schoolKey]) {
                    schoolMap[schoolKey] = {
                        schoolId: item.schoolId || schoolKey,
                        schoolName: schoolName,
                        totalStudents: new Set(),
                        validPoints: []
                    };
                }

                const studentKey = item.loginName || item.account || item.userId || item.username;
                if (studentKey) {
                    schoolMap[schoolKey].totalStudents.add(studentKey);
                }

                // 提取第一层或子层中的 locationInfo
                const loc = item.locationInfo ||
                    (item.rawData && item.rawData.locationInfo) ||
                    (item.studentInfo && item.studentInfo.locationInfo);

                if (loc && typeof loc.latitude !== 'undefined' && typeof loc.longitude !== 'undefined') {
                    const lat = parseFloat(loc.latitude);
                    const lng = parseFloat(loc.longitude);

                    // 简单合法性验证（中国范围纬度约 3~54，经度 73~136）
                    if (!isNaN(lat) && !isNaN(lng) && lat > 0 && lat < 90 && lng > 0 && lng < 180) {
                        schoolMap[schoolKey].validPoints.push({
                            lat: lat,
                            lng: lng,
                            updateTime: loc.updateTime || '',
                            studentName: item.username || item.nickName || studentKey || '学员',
                            loginName: item.loginName || item.account || studentKey || '-'
                        });
                    }
                }
            });

            const aggregatedList = [];

            Object.values(schoolMap).forEach(school => {
                const studentCount = school.totalStudents.size || school.validPoints.length;
                const pts = school.validPoints;

                if (pts.length === 0) {
                    aggregatedList.push({
                        schoolId: school.schoolId,
                        schoolName: school.schoolName,
                        studentCount: studentCount,
                        locationCount: 0,
                        hasLocation: false,
                        center: null,
                        points: []
                    });
                    return;
                }

                if (pts.length === 1) {
                    aggregatedList.push({
                        schoolId: school.schoolId,
                        schoolName: school.schoolName,
                        studentCount: studentCount,
                        locationCount: 1,
                        hasLocation: true,
                        center: { lat: pts[0].lat, lng: pts[0].lng },
                        points: pts
                    });
                    return;
                }

                // 多个坐标时先计算均值
                const meanLat = pts.reduce((sum, p) => sum + p.lat, 0) / pts.length;
                const meanLng = pts.reduce((sum, p) => sum + p.lng, 0) / pts.length;

                // 剔除远离均值3公里以上的离群噪点
                const inliers = pts.filter(p => {
                    const dist = MapHelper.getDistance(meanLat, meanLng, p.lat, p.lng);
                    return dist <= 3000;
                });

                const effectivePts = inliers.length > 0 ? inliers : pts;

                // 精准加权质心
                const finalLat = effectivePts.reduce((sum, p) => sum + p.lat, 0) / effectivePts.length;
                const finalLng = effectivePts.reduce((sum, p) => sum + p.lng, 0) / effectivePts.length;

                aggregatedList.push({
                    schoolId: school.schoolId,
                    schoolName: school.schoolName,
                    studentCount: studentCount,
                    locationCount: pts.length,
                    hasLocation: true,
                    center: {
                        lat: Number(finalLat.toFixed(6)),
                        lng: Number(finalLng.toFixed(6))
                    },
                    points: pts
                });
            });

            return aggregatedList;
        },

        /**
         * 需求二：针对单个学生传入经纬度并在地图上定位展示
         */
        openSingleStudentMap(options = {}) {
            const {
                studentName = '学生',
                loginName = '-',
                schoolName = '-',
                latitude,
                longitude,
                updateTime = '-'
            } = options;

            const lat = parseFloat(latitude);
            const lng = parseFloat(longitude);

            if (isNaN(lat) || isNaN(lng)) {
                alert('未检测到有效的经纬度信息');
                return;
            }

            const oldModal = document.getElementById('mapSingleStudentModal');
            if (oldModal) oldModal.remove();

            const coordText = `${lng.toFixed(6)}, ${lat.toFixed(6)}`;
            const externalAmapUrl = `https://uri.amap.com/marker?position=${lng},${lat}&name=${encodeURIComponent(studentName + '打卡位置')}`;

            const modalHtml = `
                <div id="mapSingleStudentModal" class="map-modal-backdrop">
                    <div class="map-modal-dialog map-modal-single">
                        <div class="map-modal-header">
                            <div class="map-header-title">
                                <div class="map-header-icon">
                                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                                        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
                                    </svg>
                                </div>
                                <div>
                                    <h3>${studentName} - 位置定位</h3>
                                </div>
                                <span class="map-header-badge">${schoolName}</span>
                            </div>
                            <div class="map-header-actions">
                                <button class="map-btn-secondary map-copy-btn" id="copySingleCoordBtn" type="button" title="复制经纬度：${coordText}">
                                    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                                        <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
                                    </svg>
                                    <span>复制经纬度</span>
                                </button>
                                <a href="${externalAmapUrl}" target="_blank" class="map-btn-secondary" title="在高德官网新标签打开查看详细街景导航">
                                    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                                        <path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/>
                                    </svg>
                                    高德查看
                                </a>
                                <button class="map-close-btn" id="closeSingleMapBtn" title="关闭 (Esc)">✕</button>
                            </div>
                        </div>
                        <div class="map-modal-body">
                            <div class="map-canvas-container">
                                <div id="singleMapCanvas" class="map-canvas"></div>
                                <div id="singleMapLoading" class="map-status-overlay">
                                    <div class="map-spinner"></div>
                                    <span>正在加载高德高清地图底图...</span>
                                </div>
                                <div class="map-floating-bar">
                                    <span class="map-coord-group"><strong>坐标：</strong>${coordText}<button type="button" class="map-inline-copy-btn" data-copy-coord="${coordText}" title="复制经纬度">复制</button></span>
                                    <span><strong>上报时间：</strong>${updateTime}</span>
                                    <span><strong>账号：</strong>${loginName}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            document.body.insertAdjacentHTML('beforeend', modalHtml);
            const modalEl = document.getElementById('mapSingleStudentModal');
            const closeBtn = document.getElementById('closeSingleMapBtn');
            const copyHeaderBtn = document.getElementById('copySingleCoordBtn');
            const loadingEl = document.getElementById('singleMapLoading');

            const closeModal = () => {
                if (modalEl) modalEl.remove();
                document.removeEventListener('keydown', handleKey);
            };

            const handleKey = (e) => {
                if (e.key === 'Escape') closeModal();
            };

            if (copyHeaderBtn) {
                copyHeaderBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.copyText(coordText, copyHeaderBtn);
                });
            }

            closeBtn.addEventListener('click', closeModal);
            modalEl.addEventListener('click', (e) => {
                const inlineCopyBtn = e.target.closest('.map-inline-copy-btn');
                if (inlineCopyBtn) {
                    e.stopPropagation();
                    this.copyText(inlineCopyBtn.dataset.copyCoord, inlineCopyBtn);
                    return;
                }
                if (e.target === modalEl) closeModal();
            });
            document.addEventListener('keydown', handleKey);

            // 加载 Leaflet 并接入高德高清官方切片底图
            this.loadLeaflet().then(L => {
                if (loadingEl) loadingEl.style.display = 'none';

                const map = L.map('singleMapCanvas', {
                    center: [lat, lng],
                    zoom: 16,
                    zoomControl: true
                });

                // 添加高德官方免Key切片图层并挂载底图切换器（暗夜 / 卫星 / 标准）
                const singleCanvasContainer = modalEl ? modalEl.querySelector('.map-canvas-container') : null;
                MapHelper.attachBaseLayerSwitcher(L, map, singleCanvasContainer);

                // 纯正“倒水滴”定位 Marker (顶部正圆饱满，底部自然顺滑收束成尖角)
                const pinHtml = `
                    <div class="teardrop-marker-wrapper single-teardrop-marker">
                        <div class="single-pin-pulse"></div>
                        <svg viewBox="0 0 36 46" width="36" height="46" class="teardrop-svg">
                            <defs>
                                <filter id="td-shadow-single" x="-20%" y="-10%" width="140%" height="140%">
                                    <feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#dc2626" flood-opacity="0.5"/>
                                </filter>
                            </defs>
                            <path d="M18 2 C9.16 2, 2 9.16, 2 18 C2 28.5, 18 44, 18 44 C18 44, 34 28.5, 34 18 C34 9.16, 26.84 2, 18 2 Z" 
                                  fill="#ef4444" stroke="#ffffff" stroke-width="2" filter="url(#td-shadow-single)"/>
                            <circle cx="18" cy="18" r="6" fill="#ffffff"/>
                            <circle cx="18" cy="18" r="3" fill="#ef4444"/>
                        </svg>
                    </div>
                `;
                const customIcon = L.divIcon({
                    html: pinHtml,
                    className: 'custom-single-marker',
                    iconSize: [0, 0]
                });

                const marker = L.marker([lat, lng], { icon: customIcon }).addTo(map);

                // Popup 信息气泡
                const popupContent = `
                    <div class="amap-info-custom" style="padding: 4px 6px;">
                        <div class="amap-info-title">📍 ${studentName} (${loginName})</div>
                        <div class="amap-info-row"><span class="amap-info-label">所属学校：</span><span class="amap-info-val">${schoolName}</span></div>
                        <div class="amap-info-row"><span class="amap-info-label">经纬度：</span><span class="amap-info-val amap-info-coord-val"><span>${coordText}</span><button type="button" class="map-inline-copy-btn" data-copy-coord="${coordText}" title="复制经纬度">复制</button></span></div>
                        <div class="amap-info-row"><span class="amap-info-label">定位时间：</span><span class="amap-info-val">${updateTime}</span></div>
                    </div>
                `;
                marker.bindPopup(popupContent).openPopup();

                // 强制刷新一次尺寸以防渲染截断
                setTimeout(() => map.invalidateSize(), 200);
            }).catch(err => {
                console.error('地图加载异常:', err);
                if (loadingEl) {
                    loadingEl.innerHTML = `
                        <div style="text-align:center; padding: 20px;">
                            <p style="font-size: 14px; color: #dc2626; font-weight: 600;">地图底图加载受限</p>
                            <p style="font-size: 12px; color: #64748b; margin-top: 6px;">经纬度：${coordText} | 时间：${updateTime}</p>
                            <div style="margin-top: 14px;">
                                <a href="${externalAmapUrl}" target="_blank" style="display:inline-block; padding: 8px 16px; background: #2563eb; color: #fff; text-decoration: none; border-radius: 6px; font-size: 13px;">在高德地图官网新标签打开查看</a>
                            </div>
                        </div>
                    `;
                }
            });
        },

        /**
         * 需求一：日活详情中查看所有门店/学校的地图位置，展示聚合后的学校中心点
         */
        openSchoolDauMap(records = [], options = {}) {
            const { dateStr = '当日' } = options;

            const aggregatedSchools = this.aggregateSchoolLocations(records);
            const schoolsWithLocation = aggregatedSchools.filter(s => s.hasLocation && s.center);

            const oldModal = document.getElementById('mapSchoolDauModal');
            if (oldModal) oldModal.remove();

            const modalHtml = `
                <div id="mapSchoolDauModal" class="map-modal-backdrop">
                    <div class="map-modal-dialog map-modal-full">
                        <div class="map-modal-header">
                            <div class="map-header-title">
                                <div class="map-header-icon">
                                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                                        <path d="M12 3L1 9l4 2.18v6L12 21l7-3.82v-6l2-1.09V17h2V9L12 3zm6.82 6L12 12.72 5.18 9 12 5.28 18.82 9zM17 15.99l-5 2.73-5-2.73v-3.72L12 15l5-2.73v3.72z"/>
                                    </svg>
                                </div>
                                <div>
                                    <h3>各门店/学校地图分布与日活聚合</h3>
                                </div>
                                <span class="map-header-badge">${dateStr} · 共 ${aggregatedSchools.length} 所学校 (${schoolsWithLocation.length} 所已定位)</span>
                            </div>
                            <div class="map-header-actions">
                                <button class="map-btn-secondary map-copy-btn" id="copySchoolCoordBtn" type="button" style="display: none;" title="复制当前选中学校的经纬度">
                                    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                                        <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
                                    </svg>
                                    <span>复制经纬度</span>
                                </button>
                                <div class="map-amap-dropdown" id="openSchoolAmapWrapper">
                                    <button class="map-btn-secondary" id="openSchoolAmapBtn" type="button" title="将已定位学校经纬度带入高德地图查看（高德单次最多支持10个点）">
                                        <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                                            <path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/>
                                        </svg>
                                        <span>高德地图打开</span>
                                    </button>
                                    <div class="map-amap-batch-menu" id="schoolAmapBatchMenu" style="display: none;"></div>
                                </div>
                                <button class="map-btn-secondary map-fullscreen-btn" id="toggleSchoolMapFullscreenBtn" type="button" title="全屏显示地图">
                                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                                        <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>
                                    </svg>
                                    <span>全屏地图</span>
                                </button>
                                <button class="map-btn-secondary map-fullscreen-btn" id="toggleBrowserFullscreenBtn" type="button" title="整个屏幕全屏显示">
                                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                                        <path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/>
                                    </svg>
                                    <span>整屏全屏</span>
                                </button>
                                <button class="map-btn-secondary map-screenshot-btn" id="captureMapScreenBtn" type="button" title="截取当前屏幕并保存为图片">
                                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                                        <path d="M9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.65 0-3 1.35-3 3s1.35 3 3 3 3-1.35 3-3-1.35-3-3-3z"/>
                                    </svg>
                                    <span>截图</span>
                                </button>
                                <button class="map-close-btn" id="closeFullMapBtn" title="关闭 (Esc)">✕</button>
                            </div>
                        </div>
                        <div class="map-modal-body">
                            <!-- 左侧学校列表面板 -->
                            <div class="map-side-panel" id="mapSidePanel">
                                <div class="map-side-search">
                                    <input type="text" id="mapSchoolSearchInput" class="map-search-input" placeholder="输入学校名称快速定位..." />
                                </div>
                                <ul class="map-school-list" id="mapSchoolUl">
                                    <!-- 动态渲染学校列表项 -->
                                </ul>
                            </div>
                            <!-- 右侧地图主体 -->
                            <div class="map-canvas-container">
                                <button type="button" id="toggleMapSidePanelBtn" class="map-side-toggle-btn" title="收起学校列表">
                                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                                        <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z"/>
                                    </svg>
                                </button>
                                <div id="fullMapCanvas" class="map-canvas"></div>
                                <div id="fullMapLoading" class="map-status-overlay">
                                    <div class="map-spinner"></div>
                                    <span>正在加载高德高清底图与各校定位数据...</span>
                                </div>
                                <div class="map-floating-bar">
                                    <span>💡 <strong>算法保障：</strong>同一学校多个学生打卡点的偏差经纬度已由系统计算加权质心合并为一个标准点位。</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            document.body.insertAdjacentHTML('beforeend', modalHtml);
            const modalEl = document.getElementById('mapSchoolDauModal');
            const dialogEl = modalEl ? modalEl.querySelector('.map-modal-dialog') : null;
            const closeBtn = document.getElementById('closeFullMapBtn');
            const copySchoolHeaderBtn = document.getElementById('copySchoolCoordBtn');
            const openSchoolAmapBtn = document.getElementById('openSchoolAmapBtn');
            const schoolAmapBatchMenu = document.getElementById('schoolAmapBatchMenu');
            const fullscreenBtn = document.getElementById('toggleSchoolMapFullscreenBtn');
            const browserFullscreenBtn = document.getElementById('toggleBrowserFullscreenBtn');
            const screenshotBtn = document.getElementById('captureMapScreenBtn');
            const sidePanelEl = document.getElementById('mapSidePanel');
            const toggleSidePanelBtn = document.getElementById('toggleMapSidePanelBtn');
            const loadingEl = document.getElementById('fullMapLoading');
            const schoolUl = document.getElementById('mapSchoolUl');
            const searchInput = document.getElementById('mapSchoolSearchInput');

            let mapInstance = null;
            let isMapFullscreen = false;
            let activeSchoolCoord = '';

            const getFilteredLocatedSchools = () => {
                const keyword = (searchInput ? searchInput.value : '').trim().toLowerCase();
                return schoolsWithLocation.filter(s => !keyword || s.schoolName.toLowerCase().includes(keyword));
            };

            const hideAmapBatchMenu = () => {
                if (schoolAmapBatchMenu) {
                    schoolAmapBatchMenu.style.display = 'none';
                }
            };

            if (openSchoolAmapBtn) {
                openSchoolAmapBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const targets = getFilteredLocatedSchools();
                    if (targets.length === 0) {
                        alert('当前没有可带入高德地图的有效学校经纬度');
                        return;
                    }

                    // 高德官方 URI API 单次最多支持 10 个点
                    if (targets.length <= 10) {
                        hideAmapBatchMenu();
                        const url = this.buildAmapMultiMarkerUrl(
                            targets.map(s => ({
                                lng: s.center.lng,
                                lat: s.center.lat,
                                name: `${s.schoolName}(${s.studentCount}人)`
                            }))
                        );
                        if (url) window.open(url, '_blank', 'noopener,noreferrer');
                        return;
                    }

                    // 超过 10 所时，展开每 10 所一组的分批打开菜单
                    if (schoolAmapBatchMenu) {
                        const isOpen = schoolAmapBatchMenu.style.display === 'block';
                        if (isOpen) {
                            hideAmapBatchMenu();
                            return;
                        }

                        const batchSize = 10;
                        const batches = [];
                        for (let i = 0; i < targets.length; i += batchSize) {
                            const chunk = targets.slice(i, i + batchSize);
                            const startIdx = i + 1;
                            const endIdx = i + chunk.length;
                            const url = this.buildAmapMultiMarkerUrl(
                                chunk.map(s => ({
                                    lng: s.center.lng,
                                    lat: s.center.lat,
                                    name: `${s.schoolName}(${s.studentCount}人)`
                                }))
                            );
                            batches.push({ startIdx, endIdx, count: chunk.length, url });
                        }

                        schoolAmapBatchMenu.innerHTML = `
                            <div class="map-amap-batch-tip">共 ${targets.length} 所已定位学校（高德单次上限 10 个点）</div>
                            ${batches.map(b => `
                                <a class="map-amap-batch-item" href="${b.url}" target="_blank" rel="noopener noreferrer">
                                    <span>打开第 ${b.startIdx} - ${b.endIdx} 所</span>
                                    <span class="map-amap-batch-count">${b.count} 个点</span>
                                </a>
                            `).join('')}
                        `;
                        schoolAmapBatchMenu.style.display = 'block';
                    }
                });
            }

            if (schoolAmapBatchMenu) {
                schoolAmapBatchMenu.addEventListener('click', (e) => {
                    if (e.target.closest('.map-amap-batch-item')) {
                        hideAmapBatchMenu();
                    } else {
                        e.stopPropagation();
                    }
                });
            }

            const setActiveSchoolForCopy = (school) => {
                if (!copySchoolHeaderBtn) return;
                if (!school || !school.center) {
                    activeSchoolCoord = '';
                    copySchoolHeaderBtn.style.display = 'none';
                    return;
                }
                activeSchoolCoord = `${school.center.lng.toFixed(6)}, ${school.center.lat.toFixed(6)}`;
                copySchoolHeaderBtn.style.display = 'inline-flex';
                copySchoolHeaderBtn.title = `复制 ${school.schoolName} 经纬度：${activeSchoolCoord}`;
            };

            if (schoolsWithLocation.length === 1) {
                setActiveSchoolForCopy(schoolsWithLocation[0]);
            }

            if (copySchoolHeaderBtn) {
                copySchoolHeaderBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (activeSchoolCoord) {
                        this.copyText(activeSchoolCoord, copySchoolHeaderBtn);
                    }
                });
            }

            const enterFullscreenSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg><span>全屏地图</span>`;
            const exitFullscreenSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg><span>退出全屏</span>`;

            const refreshMapSize = () => {
                if (mapInstance) {
                    mapInstance.invalidateSize();
                    setTimeout(() => {
                        if (mapInstance) mapInstance.invalidateSize();
                    }, 250);
                }
            };

            const notifyParentFullscreen = (active) => {
                try {
                    if (window.parent && window.parent !== window) {
                        window.parent.postMessage({ action: 'toggleContentFullscreen', fullscreen: !!active }, '*');
                    }
                } catch (_) { }
                try {
                    if (window.parent && window.parent !== window && typeof window.parent.setContentFullscreen === 'function') {
                        window.parent.setContentFullscreen(!!active);
                    }
                } catch (_) { }
            };

            const applyFullscreenUiState = (active) => {
                isMapFullscreen = !!active;
                notifyParentFullscreen(isMapFullscreen);
                if (dialogEl) {
                    dialogEl.classList.toggle('is-map-fullscreen', isMapFullscreen);
                }
                if (fullscreenBtn) {
                    fullscreenBtn.classList.toggle('is-active', isMapFullscreen);
                    fullscreenBtn.innerHTML = isMapFullscreen ? exitFullscreenSvg : enterFullscreenSvg;
                    fullscreenBtn.title = isMapFullscreen ? '退出全屏地图 (Esc)' : '全屏显示地图';
                }
                refreshMapSize();
            };

            if (fullscreenBtn) {
                fullscreenBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    applyFullscreenUiState(!isMapFullscreen);
                });
            }

            // 整个屏幕全屏（浏览器原生 Fullscreen API，兼容 iframe 未刷新场景）
            const enterBrowserFullscreenSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/></svg><span>整屏全屏</span>`;
            const exitBrowserFullscreenSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg><span>退出整屏</span>`;

            const getTopDocument = () => {
                try {
                    if (window.top && window.top !== window && window.top.document) {
                        return window.top.document;
                    }
                } catch (_) { }
                return null;
            };
            const topDoc = getTopDocument();
            let autoEnabledMapFsForBrowserFs = false;

            const getDocFullscreenEl = (doc) => (
                doc ? (
                    doc.fullscreenElement ||
                    doc.webkitFullscreenElement ||
                    doc.mozFullScreenElement ||
                    doc.msFullscreenElement ||
                    null
                ) : null
            );

            const getNativeFullscreenEl = () => (
                getDocFullscreenEl(document) || getDocFullscreenEl(topDoc)
            );

            const exitDocFullscreen = async (doc) => {
                if (!doc || !getDocFullscreenEl(doc)) return;
                if (doc.exitFullscreen) {
                    await doc.exitFullscreen();
                } else if (doc.webkitExitFullscreen) {
                    await doc.webkitExitFullscreen();
                } else if (doc.mozCancelFullScreen) {
                    await doc.mozCancelFullScreen();
                } else if (doc.msExitFullscreen) {
                    await doc.msExitFullscreen();
                }
            };

            const exitNativeFullscreen = async () => {
                try {
                    await exitDocFullscreen(document);
                    await exitDocFullscreen(topDoc);
                } catch (err) {
                    console.warn('退出整屏全屏失败:', err);
                }
            };

            const requestElFullscreen = async (el) => {
                if (!el) throw new Error('无可用全屏节点');
                const reqFs = el.requestFullscreen ||
                    el.webkitRequestFullscreen ||
                    el.mozRequestFullScreen ||
                    el.msRequestFullscreen;
                if (!reqFs) throw new Error('当前浏览器不支持原生全屏 API');
                return await reqFs.call(el);
            };

            const syncBrowserFullscreenBtn = () => {
                const isNativeFs = !!getNativeFullscreenEl();
                // 截图过程中 Chrome 会临时退出原生全屏，此时保持地图铺满不恢复外层左侧菜单栏
                if (!isNativeFs && autoEnabledMapFsForBrowserFs && !isCapturingScreen) {
                    autoEnabledMapFsForBrowserFs = false;
                    if (isMapFullscreen) {
                        applyFullscreenUiState(false);
                    }
                }
                if (browserFullscreenBtn) {
                    browserFullscreenBtn.classList.toggle('is-active', isNativeFs);
                    browserFullscreenBtn.innerHTML = isNativeFs ? exitBrowserFullscreenSvg : enterBrowserFullscreenSvg;
                    browserFullscreenBtn.title = isNativeFs ? '退出整个屏幕全屏 (Esc)' : '整个屏幕全屏显示';
                }
                refreshMapSize();
            };

            document.addEventListener('fullscreenchange', syncBrowserFullscreenBtn);
            document.addEventListener('webkitfullscreenchange', syncBrowserFullscreenBtn);
            if (topDoc) {
                topDoc.addEventListener('fullscreenchange', syncBrowserFullscreenBtn);
                topDoc.addEventListener('webkitfullscreenchange', syncBrowserFullscreenBtn);
            }

            if (browserFullscreenBtn) {
                browserFullscreenBtn.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    if (getNativeFullscreenEl()) {
                        await exitNativeFullscreen();
                        return;
                    }

                    // 进入整屏全屏前先同步铺满地图并隐藏外层左侧菜单栏，避免截图或系统弹窗退出原生全屏时露出左侧菜单栏
                    const wasMapFs = isMapFullscreen;
                    if (!wasMapFs) {
                        applyFullscreenUiState(true);
                        autoEnabledMapFsForBrowserFs = true;
                    }

                    const rollbackAutoMapFs = () => {
                        if (autoEnabledMapFsForBrowserFs) {
                            autoEnabledMapFsForBrowserFs = false;
                            applyFullscreenUiState(false);
                        }
                    };

                    const isSelfFsEnabled = !!(
                        document.fullscreenEnabled ||
                        document.webkitFullscreenEnabled ||
                        document.mozFullScreenEnabled ||
                        document.msFullscreenEnabled
                    );

                    // 关键：必须在用户点击的同步调用栈内直接选择可用目标，避免先 await 失败丢失用户手势
                    if (isSelfFsEnabled) {
                        try {
                            await requestElFullscreen(dialogEl || document.documentElement);
                            return;
                        } catch (innerErr) {
                            console.warn('当前文档进入全屏失败:', innerErr);
                        }
                    }

                    if (topDoc && topDoc.documentElement) {
                        try {
                            await requestElFullscreen(topDoc.documentElement);
                            return;
                        } catch (topErr) {
                            rollbackAutoMapFs();
                            console.error('顶层窗口进入整屏全屏失败:', topErr);
                            alert(`进入整屏全屏失败：${topErr && topErr.message ? topErr.message : '请按 Cmd+Shift+R / Ctrl+F5 强制刷新整个页面后重试'}`);
                            return;
                        }
                    }

                    // 若处于不可直接访问 topDoc 的场景（如 file://），通知父页面执行全屏
                    try {
                        if (window.parent && window.parent !== window) {
                            window.parent.postMessage({ action: 'toggleBrowserFullscreen', active: true }, '*');
                            return;
                        }
                    } catch (_) { }

                    rollbackAutoMapFs();
                    alert('进入整屏全屏失败，请按 Cmd+Shift+R / Ctrl+F5 强制刷新整个页面后重试');
                });
            }

            // 截图按钮：截取当前屏幕并自动下载 PNG（同时尝试复制到剪贴板）
            const screenshotDefaultSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.65 0-3 1.35-3 3s1.35 3 3 3 3-1.35 3-3-1.35-3-3-3z"/></svg><span>截图</span>`;
            const screenshotDoneSvg = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg><span>已截图</span>`;
            let isCapturingScreen = false;

            const requestDisplayMedia = async (constraints) => {
                // 同源 iframe 下优先通过顶层窗口调用，避免外层 iframe 未刷新缺少 display-capture 权限策略
                let topMediaDevices = null;
                try {
                    if (window.top && window.top !== window && window.top.navigator && window.top.navigator.mediaDevices) {
                        topMediaDevices = window.top.navigator.mediaDevices;
                    }
                } catch (_) { }

                if (topMediaDevices && typeof topMediaDevices.getDisplayMedia === 'function') {
                    return await topMediaDevices.getDisplayMedia(constraints);
                }
                if (navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
                    return await navigator.mediaDevices.getDisplayMedia(constraints);
                }
                throw new Error('UNSUPPORTED_DISPLAY_MEDIA');
            };

            if (screenshotBtn) {
                screenshotBtn.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    if (isCapturingScreen) return;

                    isCapturingScreen = true;
                    screenshotBtn.disabled = true;
                    screenshotBtn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"/></svg><span>截图中...</span>`;

                    let stream = null;
                    const wasNativeFsBeforeCapture = !!getNativeFullscreenEl();
                    if (wasNativeFsBeforeCapture && !isMapFullscreen) {
                        applyFullscreenUiState(true);
                        autoEnabledMapFsForBrowserFs = true;
                    }
                    try {
                        stream = await requestDisplayMedia({
                            video: { cursor: 'never' },
                            audio: false,
                            preferCurrentTab: true,
                            selfBrowserSurface: 'include'
                        });

                        // 若共享弹窗导致窗口尺寸变化，先刷新地图避免边缘留白
                        if (mapInstance) mapInstance.invalidateSize();

                        const video = document.createElement('video');
                        video.srcObject = stream;
                        video.muted = true;
                        video.playsInline = true;
                        await video.play();

                        // 等待选择弹窗淡出并确保视频帧就绪
                        await new Promise(resolve => setTimeout(resolve, 260));
                        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

                        const width = video.videoWidth || window.screen.width;
                        const height = video.videoHeight || window.screen.height;
                        const canvas = document.createElement('canvas');
                        canvas.width = width;
                        canvas.height = height;
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(video, 0, 0, width, height);

                        // 立即停止录屏流
                        stream.getTracks().forEach(track => track.stop());
                        stream = null;
                        video.srcObject = null;

                        const now = new Date();
                        const pad = (n) => String(n).padStart(2, '0');
                        const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
                        const safeDate = String(dateStr || '当日').replace(/[^\w\u4e00-\u9fa5-]/g, '');
                        const fileName = `地图分布截图_${safeDate}_${stamp}.png`;

                        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
                        if (blob) {
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = fileName;
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                            setTimeout(() => URL.revokeObjectURL(url), 5000);

                            // 尝试同步复制到系统剪贴板
                            try {
                                if (navigator.clipboard && window.ClipboardItem) {
                                    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                                }
                            } catch (_) { /* 忽略剪贴板权限限制 */ }
                        } else {
                            const dataUrl = canvas.toDataURL('image/png');
                            const a = document.createElement('a');
                            a.href = dataUrl;
                            a.download = fileName;
                            document.body.appendChild(a);
                            a.click();
                            document.body.removeChild(a);
                        }

                        screenshotBtn.classList.add('is-captured');
                        screenshotBtn.innerHTML = screenshotDoneSvg;
                        setTimeout(() => {
                            if (screenshotBtn) {
                                screenshotBtn.classList.remove('is-captured');
                                screenshotBtn.innerHTML = screenshotDefaultSvg;
                            }
                        }, 2000);
                    } catch (err) {
                        if (stream) {
                            stream.getTracks().forEach(track => track.stop());
                        }
                        const errMsg = (err && err.message) ? String(err.message) : '';
                        const isPolicyOrSystemBlocked = /policy|system|denied by system/i.test(errMsg);
                        const isUserCancelled = err && (
                            err.name === 'AbortError' ||
                            (err.name === 'NotAllowedError' && !isPolicyOrSystemBlocked)
                        );
                        if (err && err.message === 'UNSUPPORTED_DISPLAY_MEDIA') {
                            alert('当前浏览器或非 HTTPS 环境不支持屏幕截图功能，请使用 Chrome/Edge 并通过 HTTPS 或 localhost 访问');
                        } else if (!isUserCancelled) {
                            console.error('屏幕截图失败:', err);
                            alert('屏幕截图失败：' + (errMsg || '请按 Cmd+Shift+R / Ctrl+F5 强制刷新页面后重试'));
                        }
                        screenshotBtn.innerHTML = screenshotDefaultSvg;
                    } finally {
                        isCapturingScreen = false;
                        screenshotBtn.disabled = false;
                    }
                });
            }

            if (toggleSidePanelBtn && sidePanelEl) {
                toggleSidePanelBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const collapsed = sidePanelEl.classList.toggle('is-collapsed');
                    toggleSidePanelBtn.classList.toggle('is-collapsed', collapsed);
                    toggleSidePanelBtn.title = collapsed ? '展开学校列表' : '收起学校列表';
                    refreshMapSize();
                });
            }

            const closeModal = () => {
                if (getNativeFullscreenEl()) {
                    exitNativeFullscreen();
                }
                if (isMapFullscreen) {
                    notifyParentFullscreen(false);
                }
                document.removeEventListener('keydown', handleKey);
                document.removeEventListener('fullscreenchange', syncBrowserFullscreenBtn);
                document.removeEventListener('webkitfullscreenchange', syncBrowserFullscreenBtn);
                if (topDoc) {
                    topDoc.removeEventListener('fullscreenchange', syncBrowserFullscreenBtn);
                    topDoc.removeEventListener('webkitfullscreenchange', syncBrowserFullscreenBtn);
                }
                if (modalEl) modalEl.remove();
            };

            const handleKey = (e) => {
                if (e.key === 'Escape') {
                    if (getNativeFullscreenEl()) {
                        return;
                    }
                    if (isMapFullscreen) {
                        applyFullscreenUiState(false);
                    } else {
                        closeModal();
                    }
                }
            };

            closeBtn.addEventListener('click', closeModal);
            modalEl.addEventListener('click', (e) => {
                if (!e.target.closest('#openSchoolAmapWrapper')) {
                    hideAmapBatchMenu();
                }
                const inlineCopyBtn = e.target.closest('.map-inline-copy-btn');
                if (inlineCopyBtn) {
                    e.stopPropagation();
                    this.copyText(inlineCopyBtn.dataset.copyCoord, inlineCopyBtn);
                    return;
                }
                if (e.target === modalEl) closeModal();
            });
            document.addEventListener('keydown', handleKey);

            const markersMap = new Map();
            let currentSubMarkers = [];
            let expandedSchoolId = null;

            const clearSubMarkers = () => {
                if (mapInstance) {
                    currentSubMarkers.forEach(sm => mapInstance.removeLayer(sm));
                }
                currentSubMarkers = [];
                expandedSchoolId = null;
            };

            const updateScatterBtnState = (btn, school) => {
                if (!btn || !school) return;
                const isExpanded = expandedSchoolId === school.schoolId;
                btn.classList.toggle('is-expanded', isExpanded);
                btn.textContent = isExpanded
                    ? `📍 合并校内学生打卡分布 (${school.points.length}人)`
                    : `🔍 展开校内学生打卡分布 (${school.points.length}人)`;
            };

            // 渲染左侧学校列表
            const renderSchoolList = (filterText = '') => {
                const keyword = filterText.trim().toLowerCase();
                const filtered = aggregatedSchools.filter(s => !keyword || s.schoolName.toLowerCase().includes(keyword));

                if (filtered.length === 0) {
                    schoolUl.innerHTML = '<li style="padding: 20px; text-align: center; color: #94a3b8; font-size: 12px;">未匹配到相关学校</li>';
                    return;
                }

                schoolUl.innerHTML = filtered.map(s => {
                    const hasLoc = s.hasLocation && s.center;
                    return `
                        <li class="map-school-item" data-id="${s.schoolId}">
                            <div class="map-school-item-title">
                                <span>${s.schoolName}</span>
                                <span class="map-school-item-badge">${s.studentCount} 人活跃</span>
                            </div>
                            <div class="map-school-item-desc">
                                ${hasLoc
                                    ? `<span style="color:#10b981;">📍 已定位 (上报坐标: ${s.locationCount} 个已合并)</span>`
                                    : `<span style="color:#94a3b8;">⚠️ 暂无经纬度上报</span>`
                                }
                            </div>
                        </li>
                    `;
                }).join('');

                schoolUl.querySelectorAll('.map-school-item').forEach(li => {
                    li.addEventListener('click', () => {
                        const sId = li.dataset.id;
                        const target = aggregatedSchools.find(x => x.schoolId === sId);
                        if (!target || !target.center) {
                            alert('该学校今日尚未上报有效的 GPS/经纬度定位数据');
                            return;
                        }

                        schoolUl.querySelectorAll('.map-school-item').forEach(el => el.classList.remove('active'));
                        li.classList.add('active');
                        setActiveSchoolForCopy(target);

                        if (mapInstance) {
                            mapInstance.setView([target.center.lat, target.center.lng], 15);
                            const m = markersMap.get(sId);
                            if (m) m.openPopup();
                        }
                    });
                });
            };

            renderSchoolList('');
            searchInput.addEventListener('input', (e) => {
                renderSchoolList(e.target.value);
            });

            // 加载 Leaflet + 高德切片底图
            this.loadLeaflet().then(L => {
                if (loadingEl) loadingEl.style.display = 'none';

                let initCenter = [28.233865, 112.929979]; // 默认长沙
                if (schoolsWithLocation.length > 0) {
                    initCenter = [schoolsWithLocation[0].center.lat, schoolsWithLocation[0].center.lng];
                }

                mapInstance = L.map('fullMapCanvas', {
                    center: initCenter,
                    zoom: schoolsWithLocation.length > 1 ? 12 : 14,
                    zoomControl: true
                });

                // 添加高德官方切片底图并挂载底图切换器（暗夜 / 卫星 / 标准）
                const fullCanvasContainer = modalEl ? modalEl.querySelector('.map-canvas-container') : null;
                MapHelper.attachBaseLayerSwitcher(L, mapInstance, fullCanvasContainer);

                const boundsGroup = [];

                schoolsWithLocation.forEach(school => {
                    const latLng = [school.center.lat, school.center.lng];
                    boundsGroup.push(latLng);

                    const markerHtml = `
                        <div class="teardrop-marker-wrapper school-teardrop-marker">
                            <div class="school-teardrop-label">🏫 ${school.schoolName}</div>
                            <svg viewBox="0 0 42 54" width="42" height="54" class="teardrop-svg">
                                <defs>
                                    <filter id="td-shadow-school_${school.schoolId}" x="-20%" y="-10%" width="140%" height="140%">
                                        <feDropShadow dx="0" dy="4" stdDeviation="3.5" flood-color="#dc2626" flood-opacity="0.55"/>
                                    </filter>
                                </defs>
                                <path d="M21 2 C10.5 2, 2 10.5, 2 21 C2 33.5, 21 52, 21 52 C21 52, 40 33.5, 40 21 C40 10.5, 31.5 2, 21 2 Z" 
                                      fill="#ef4444" stroke="#ffffff" stroke-width="2.5" filter="url(#td-shadow-school_${school.schoolId})"/>
                                <circle cx="21" cy="21" r="10" fill="#ffffff"/>
                                <text x="21" y="25" text-anchor="middle" font-size="11" font-weight="bold" fill="#ef4444">${school.studentCount}</text>
                            </svg>
                        </div>
                    `;

                    const schoolIcon = L.divIcon({
                        html: markerHtml,
                        className: 'custom-school-marker',
                        iconSize: [0, 0]
                    });

                    const marker = L.marker(latLng, { icon: schoolIcon }).addTo(mapInstance);

                    const schoolCoordText = `${school.center.lng.toFixed(6)}, ${school.center.lat.toFixed(6)}`;
                    const schoolAmapUrl = MapHelper.buildAmapMultiMarkerUrl([{
                        lng: school.center.lng,
                        lat: school.center.lat,
                        name: school.schoolName
                    }]);

                    // 弹出气泡
                    const infoContent = `
                        <div class="amap-info-custom">
                            <div class="amap-info-title">🏫 ${school.schoolName}</div>
                            <div class="amap-info-row"><span class="amap-info-label">日活学生：</span><span class="amap-info-val">${school.studentCount} 人</span></div>
                            <div class="amap-info-row"><span class="amap-info-label">上报坐标：</span><span class="amap-info-val">${school.locationCount} 个打卡点已聚合成中心</span></div>
                            <div class="amap-info-row"><span class="amap-info-label">合并坐标：</span><span class="amap-info-val amap-info-coord-val"><span>${schoolCoordText}</span><button type="button" class="map-inline-copy-btn" data-copy-coord="${schoolCoordText}" title="复制经纬度">复制</button></span></div>
                            <div class="amap-scatter-divider amap-popup-actions">
                                <button id="toggleScatterBtn_${school.schoolId}" class="amap-scatter-btn" type="button">
                                    🔍 展开校内学生打卡分布 (${school.points.length}人)
                                </button>
                                <a href="${schoolAmapUrl}" target="_blank" rel="noopener noreferrer" class="amap-scatter-btn amap-open-link-btn">
                                    🗺️ 在高德地图查看该校
                                </a>
                            </div>
                        </div>
                    `;

                    marker.bindPopup(infoContent);

                    marker.on('popupopen', () => {
                        setActiveSchoolForCopy(school);
                        setTimeout(() => {
                            const btn = document.getElementById(`toggleScatterBtn_${school.schoolId}`);
                            if (btn) {
                                updateScatterBtnState(btn, school);
                                btn.onclick = () => {
                                    // 若当前学校已展开，再次点击则清除散点并合并回学校聚合点
                                    if (expandedSchoolId === school.schoolId) {
                                        clearSubMarkers();
                                        updateScatterBtnState(btn, school);
                                        if (mapInstance.getZoom() > 15) {
                                            mapInstance.setView([school.center.lat, school.center.lng], 15);
                                        }
                                        return;
                                    }

                                    // 清除已有散点并展开当前学校学生打卡分布
                                    clearSubMarkers();

                                    school.points.forEach((p, pIdx) => {
                                        const subHtml = `
                                            <div class="teardrop-marker-wrapper student-teardrop-marker" title="${p.studentName} (${p.loginName})\n上报时间：${p.updateTime}">
                                                <svg viewBox="0 0 28 36" width="28" height="36" class="teardrop-svg">
                                                    <defs>
                                                        <filter id="td-shadow-student_${school.schoolId}_${pIdx}" x="-20%" y="-10%" width="140%" height="140%">
                                                            <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" flood-color="#b91c1c" flood-opacity="0.45"/>
                                                        </filter>
                                                    </defs>
                                                    <path d="M14 2 C7 2, 2 7, 2 14 C2 22, 14 34, 14 34 C14 34, 26 22, 26 14 C26 7, 21 2, 14 2 Z" 
                                                          fill="#dc2626" stroke="#ffffff" stroke-width="1.8" filter="url(#td-shadow-student_${school.schoolId}_${pIdx})"/>
                                                    <circle cx="14" cy="14" r="4.2" fill="#ffffff"/>
                                                </svg>
                                            </div>
                                        `;
                                        const subIcon = L.divIcon({
                                            html: subHtml,
                                            className: 'custom-sub-pin',
                                            iconSize: [0, 0]
                                        });
                                        const subM = L.marker([p.lat, p.lng], { icon: subIcon }).addTo(mapInstance);
                                        subM.bindTooltip(`<b>${p.studentName}</b><br>${p.updateTime}`, { direction: 'top', offset: [0, -36] });
                                        currentSubMarkers.push(subM);
                                    });

                                    expandedSchoolId = school.schoolId;
                                    updateScatterBtnState(btn, school);
                                    mapInstance.setView([school.center.lat, school.center.lng], 16);
                                };
                            }
                        }, 50);
                    });

                    markersMap.set(school.schoolId, marker);
                });

                // 自适应所有学校点位
                if (boundsGroup.length > 1) {
                    mapInstance.fitBounds(boundsGroup, { padding: [50, 50] });
                }

                setTimeout(() => mapInstance.invalidateSize(), 200);
            }).catch(err => {
                console.error('全览地图加载异常:', err);
                if (loadingEl) {
                    loadingEl.innerHTML = `
                        <div style="text-align:center; padding: 30px;">
                            <p style="font-size: 14px; color: #dc2626; font-weight: 600;">地图底图未能加载</p>
                            <p style="font-size: 12px; color: #64748b; margin-top: 8px;">共成功计算 ${schoolsWithLocation.length} 所学校的聚合坐标，可在左侧查看各学校合并数据。</p>
                        </div>
                    `;
                }
            });
        }
    };

    window.MapHelper = MapHelper;
})(window);
