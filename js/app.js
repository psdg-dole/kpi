const App = {
  state: {
    user: null,
    org: null,
    orgContacts: {},
    config: {},
    fiscalYear: 2569,
    reportRound: '9M',
    kpis: [],
    allKpis: [],
    adminFilterYear: null,
    submissions: [],
    prevSubmissions: [],
    reviewerKpis: [],
    reviewerSubmissions: [],
    childOrgs: [],
    dashboard: [],
    activeTab: '',
    queueItems: [],
    _queueTimer: null,
    _lastSyncAt: 0,
    _isSyncing: false
  },

  init() {
    document.getElementById('login-form').addEventListener('submit', e => this.handleLogin(e));
    const savedUser = sessionStorage.getItem('dole_kpi_user');
    const savedToken = sessionStorage.getItem('dole_kpi_token');
    if (savedUser && savedToken) {
      this.state.user = JSON.parse(savedUser);
      this.state.org = JSON.parse(sessionStorage.getItem('dole_kpi_org') || '{}');
      this.showApp();
      this.loadInitData();
    }

    // แบบที่ 1 (Quota-Safe): แอบอัปเดตกระดิ่งเงียบๆ เฉพาะตอนสลับจอกลับมาดูเว็บ และทิ้งระยะพักอย่างน้อย 3 นาที
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (!sessionStorage.getItem('dole_kpi_token') || !this.state.user) return;
      const elapsed = Date.now() - (this.state._lastSyncAt || 0);
      if (elapsed >= 180000 && !this.state._isSyncing) {
        this.loadInitData(true);
      }
    });

    // คลิกพื้นที่ว่างนอกกล่องกระดิ่งให้ปิดหน้าต่างแจ้งเตือนอัตโนมัติ
    document.addEventListener('click', e => {
      const wrap = document.getElementById('noti-wrap');
      const panel = document.getElementById('noti-panel');
      if (wrap && panel && !panel.classList.contains('hidden') && !wrap.contains(e.target)) {
        panel.classList.add('hidden');
      }
    });
  },

  async handleLogin(e) {
    e.preventDefault();
    const username = document.getElementById('login-user').value.trim();
    const pin = document.getElementById('login-pin').value.trim();
    const errEl = document.getElementById('login-error');
    errEl.textContent = '';

    if (!username || !pin) {
      errEl.textContent = 'กรุณากรอกรหัสหน่วยงานและรหัส PIN ให้ครบถ้วนครับ';
      return;
    }

    this.setLoading(true, 'กำลังตรวจสอบสิทธิ์...');
    const res = await ApiClient.request('login', { username, pin });
    this.setLoading(false);

    if (!res.ok) {
      errEl.textContent = res.error || 'เข้าสู่ระบบไม่สำเร็จ';
      return;
    }

    sessionStorage.setItem('dole_kpi_token', res.token);
    sessionStorage.setItem('dole_kpi_user', JSON.stringify(res.user));
    sessionStorage.setItem('dole_kpi_org', JSON.stringify(res.org));
    this.state.user = res.user;
    this.state.org = res.org;

    this.showApp();
    this.loadInitData();
  },

  logout() {
    sessionStorage.clear();
    window.location.reload();
  },

  showApp() {
    document.getElementById('view-login').classList.add('hidden');
    document.getElementById('view-app').classList.remove('hidden');

    const u = this.state.user;
    const roleLabel = {
      MAKER: 'เจ้าหน้าที่รายงานผล',
      CHECKER: 'ผอ./หัวหน้าหน่วยงาน',
      REVIEWER: 'หน่วยกำกับติดตาม',
      PSDG: 'เจ้าหน้าที่ กพร.',
      ADMIN: 'ผู้ดูแลระบบ (Admin)',
      EXECUTIVE: 'ผู้บริหาร'
    };

    document.getElementById('hdr-org-name').textContent = u.org_name || APP_CONFIG.ORG_HEADER;
    document.getElementById('hdr-user-badge').textContent = `${u.full_name} (${roleLabel[u.role] || u.role})`;
    this.buildNavTabs(u.role);
  },

  buildNavTabs(role, keepActive = false, skipRender = false) {
    const tabs = [];
    if (role === 'MAKER') tabs.push({ id: 'tab-report', icon: '📝', label: 'รายงานผลตัวชี้วัด' });
    if (['CHECKER', 'REVIEWER', 'PSDG', 'ADMIN'].includes(role)) {
      const approveTabLabel = role === 'CHECKER' ? 'รอ ผอ. เห็นชอบ'
        : (role === 'REVIEWER' ? 'ยืนยันข้อมูล (หน่วยกำกับฯ)' : 'รอ กพร. รับรอง');
      tabs.push({ id: 'tab-approve', icon: '✅', label: approveTabLabel });
    }

    // Auto-Reviewer: เปิดแท็บยืนยันข้อมูลอัตโนมัติให้ทั้ง MAKER และ CHECKER ของหน่วยงานที่ถูกกำหนดเป็นหน่วยกำกับฯ
    if (['MAKER', 'CHECKER'].includes(role) && (this.state.reviewerKpis || []).length > 0) {
      const pendingRevCount = (this.state.reviewerSubmissions || []).filter(s => s.status === 'WAIT_REVIEWER').length;
      tabs.push({
        id: 'tab-reviewer',
        icon: '🛡️',
        label: pendingRevCount > 0 ? `ยืนยันข้อมูล (หน่วยกำกับฯ) (${pendingRevCount})` : 'ยืนยันข้อมูล (หน่วยกำกับฯ)'
      });
    }

    if (['EXECUTIVE', 'ADMIN', 'PSDG', 'CHECKER', 'MAKER'].includes(role)) {
      tabs.push({ id: 'tab-dashboard', icon: '📊', label: 'ภาพรวม Dashboard' });
    }
    if (this.state.user.org_level === 'PROVINCE') {
      tabs.push({ id: 'tab-rollup', icon: '🗂️', label: 'รวมยอดระดับอำเภอ' });
    }
    if (['MAKER', 'CHECKER'].includes(role)) {
      tabs.push({ id: 'tab-risk', icon: '⚠️', label: 'ความเสี่ยง (ส่วนที่ 4)' });
    }
    if (role !== 'EXECUTIVE') {
      const pendingQ = (this.state.queueItems || []).filter(q => q.status === 'PENDING').length;
      tabs.push({
        id: 'tab-queue',
        icon: pendingQ > 0 ? '⏳' : '⚡',
        label: pendingQ > 0 ? `สถานะการส่งข้อมูล (${pendingQ})` : 'สถานะการส่งข้อมูล'
      });
    }
    tabs.push({ id: 'tab-org-profile', icon: '🏢', label: 'ข้อมูลหน่วยงาน' });
    if (role === 'PSDG') tabs.push({ id: 'tab-announcements', icon: '📢', label: 'จัดการประกาศ' });
    if (role === 'ADMIN') tabs.push({ id: 'tab-admin', icon: '⚙️', label: 'จัดการระบบ (Admin)' });

    const targetTab = (keepActive && tabs.some(t => t.id === this.state.activeTab))
      ? this.state.activeTab
      : (tabs.length ? tabs[0].id : '');

    const nav = document.getElementById('nav-tabs');
    let navHtml = tabs.map(t => `
      <button type="button" class="nav-tab ${t.id === targetTab ? 'active' : ''}" data-tab="${t.id}" onclick="App.switchTab('${t.id}')">
        <span class="nav-ico">${t.icon}</span>
        <span>${t.label}</span>
      </button>
    `).join('');

    if (role === 'PSDG') {
      navHtml += `
        <hr style="border:none; border-top:1px solid #E2E8F0; margin:8px 4px;" />
        <button type="button" class="nav-tab" onclick="App.toggleSidebar(false); App.openResetPinModal(false)">
          <span class="nav-ico">🔑</span>
          <span>รีเซ็ต PIN หน่วยงาน</span>
        </button>
      `;
    }
    nav.innerHTML = navHtml;

    if (targetTab && !skipRender) this.switchTab(targetTab);
  },

  switchTab(tabId) {
    this.state.activeTab = tabId;
    document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('hidden', p.id !== tabId));
    this.toggleSidebar(false);
    this.renderActiveTab();
  },

  toggleSidebar(forceState) {
    const sb = document.getElementById('app-sidebar');
    const bd = document.getElementById('sidebar-backdrop');
    if (!sb || !bd) return;
    const shouldOpen = typeof forceState === 'boolean' ? forceState : !sb.classList.contains('open');
    sb.classList.toggle('open', shouldOpen);
    bd.classList.toggle('hidden', !shouldOpen);
  },

  async loadInitData(silent = false) {
    if (this.state._isSyncing) return;
    this.state._isSyncing = true;

    const prevNotiCount = silent ? this.getNotiItems().length : -1;
    if (!silent) this.setLoading(true, 'กำลังโหลดข้อมูลตัวชี้วัด...');

    let res;
    try {
      res = await ApiClient.request('getInitData', {});
    } finally {
      this.state._isSyncing = false;
      if (!silent) this.setLoading(false);
    }

    if (!res || !res.ok) {
      if (!silent) this.toast((res && res.error) || 'โหลดข้อมูลไม่สำเร็จ');
      return;
    }

    this.state._lastSyncAt = Date.now();
    this.state.config = res.config || {};
    this.state.fiscalYear = res.fiscal_year;
    this.state.reportRound = res.report_round;
    this.state.kpis = res.kpis || [];
    this.state.allKpis = res.all_kpis || [];
    if (!this.state.adminFilterYear) this.state.adminFilterYear = res.fiscal_year;
    this.state.submissions = res.submissions || [];
    this.state.prevSubmissions = res.prev_submissions || [];
    this.state.reviewerKpis = res.reviewer_kpis || [];
    this.state.reviewerSubmissions = res.reviewer_submissions || [];
    this.state.risks = res.risks || [];
    this.state.childOrgs = res.child_orgs || [];
    this.state.dashboard = res.dashboard || [];

    const roundText = this.getRoundLabel(res.report_round);
    this.state.orgContacts = res.org_contacts || {};
    this.state.mustChangePin = Boolean(res.must_change_pin);
    document.getElementById('hdr-round-info').textContent = `ปีงบประมาณ ${res.fiscal_year} | ${roundText}`;

    this.renderNotiBell();

    if (silent) {
      const newNotiCount = this.getNotiItems().length;
      if (prevNotiCount >= 0 && newNotiCount > prevNotiCount) {
        this.toast(`🔔 มีรายการแจ้งเตือนใหม่เข้ามา ${newNotiCount - prevNotiCount} รายการ`);
      }
      this.buildNavTabs(this.state.user.role, true, true);
      if (this.state.activeTab !== 'tab-org-profile') {
        this.renderActiveTab();
      }
      return;
    }

    this.buildNavTabs(this.state.user.role, true);
    if (window.AlertsUI) AlertsUI.renderAll();
    this.refreshQueueStatus(true);
    if (res.must_change_pin) {
      this.openChangePinModal(true);
    }
  },

  renderActiveTab() {
    if (this.state.activeTab === 'tab-report') this.renderReportTab();
    if (this.state.activeTab === 'tab-approve') this.renderApproveTab();
    if (this.state.activeTab === 'tab-reviewer') this.renderReviewerTab();
    if (this.state.activeTab === 'tab-dashboard') this.renderDashboardTab();
    if (this.state.activeTab === 'tab-admin') this.renderAdminTab();
    if (this.state.activeTab === 'tab-rollup') Phase4.renderProvinceRollupTab();
    if (this.state.activeTab === 'tab-risk') Phase4.renderRiskTab();
    if (this.state.activeTab === 'tab-org-profile') this.renderOrgProfileTab();
    if (this.state.activeTab === 'tab-queue') this.renderQueueTab();
  },

  /* ==================== 1. หน้าจอรายงานผล (MAKER) ==================== */
  renderReportTab() {
    const el = document.getElementById('tab-report');
    const myOrgId = String(this.state.user.org_id || '').trim();

    if (!this.state.kpis.length) {
      el.innerHTML = '<div class="kpi-card">ไม่พบตัวชี้วัดที่เปิดให้หน่วยงานระดับนี้รายงาน</div>';
      return;
    }

    const cards = this.state.kpis.map(kpi => {
      const sub = this.state.submissions.find(s => String(s.org_id || '').trim() === myOrgId && s.kpi_id === kpi.kpi_id);
      const st = KpiEngine.getStatusBadge(sub ? sub.status : '');
      const isPending = this.isKpiPending(kpi.kpi_id);
      const locked = isPending || (sub && !['DRAFT', 'RETURNED_TO_MAKER', 'RETURNED_TO_UNIT'].includes(sub.status));

      return `
        <div class="kpi-card">
          <div>
            <div class="kpi-meta">
              <strong>${kpi.kpi_id} (${kpi.kpi_type === 'MONITOR' ? 'ติดตามผล' : 'น้ำหนัก ' + kpi.weight + '%'})</strong>
              <span class="badge ${isPending ? 'badge-amber' : st.cls}">${isPending ? '⏳ กำลังประมวลผลในคิว...' : st.text}</span>
            </div>
            <h3>${kpi.kpi_name}</h3>
            <div style="font-size:13px; color:var(--muted);">
              เกณฑ์: ขั้นต้น ${kpi.t1_basic} | มาตรฐาน ${kpi.t2_standard} | สูง ${kpi.t3_high} (${kpi.unit_label})
            </div>
            <div class="score-box">
              <div><small>ผลงานล่าสุด</small><div style="font-weight:700; font-size:18px;">${sub ? sub.result_value : '-'} ${kpi.unit_label}</div></div>
              <div style="text-align:right;"><small>คะแนนถ่วงน้ำหนัก</small><div style="font-weight:700; font-size:18px; color:var(--navy);">${sub ? sub.weighted_score : '-'}</div></div>
            </div>
            ${sub && sub.reviewer_remark ? `<div style="font-size:13px; color:var(--red); margin-bottom:8px;">หมายเหตุส่งกลับ: ${sub.reviewer_remark}</div>` : ''}
          </div>
          <button class="btn ${locked ? 'btn-outline' : 'btn-primary'} btn-full" ${isPending ? 'disabled' : `onclick="App.openReportModal('${kpi.kpi_id}')"`}>
            ${isPending ? '⏳ กำลังบันทึกเข้าฐานข้อมูล (ไม่เกิน 1 นาที)...' : (locked ? 'ดูรายละเอียดที่ส่งแล้ว' : (sub ? 'แก้ไข / ส่งรายงาน' : 'บันทึกรายงานผล'))}
          </button>
        </div>
      `;
    }).join('');

    el.innerHTML = `<div class="grid-cards">${cards}</div>`;
  },

  openReportModal(kpiId) {
    const kpi = this.state.kpis.find(k => k.kpi_id === kpiId);
    const myOrgId = String(this.state.user.org_id || '').trim();
    const sub = this.state.submissions.find(s => String(s.org_id || '').trim() === myOrgId && s.kpi_id === kpiId);
    const prevSub = this.getPrevSubmission(myOrgId, kpiId);
    const prevInputs = sub && sub.inputs_json ? JSON.parse(sub.inputs_json) : {};
    const fields = JSON.parse(kpi.input_config_json || '[]');
    const locked = sub && !['DRAFT', 'RETURNED_TO_MAKER', 'RETURNED_TO_UNIT'].includes(sub.status);
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const prevBannerHtml = prevSub ? `
      <div style="background:#F0F9FF; border:1px solid #BAE6FD; border-radius:8px; padding:10px 12px; margin-bottom:12px; font-size:13px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <strong style="color:#0369A1;">📌 ผลงานรอบก่อนหน้า (${esc(this.getRoundLabel(prevSub.report_round))}):</strong>
            <strong style="color:var(--navy);">${esc(prevSub.result_value)} ${esc(kpi.unit_label)}</strong>
            <span style="color:var(--muted);">(คะแนนถ่วงน้ำหนัก ${esc(prevSub.weighted_score)})</span>
          </div>
          ${!locked ? `<button type="button" class="btn btn-outline btn-sm" onclick="App.pullPrevRoundInputs('${esc(kpi.kpi_id)}')">📋 ดึงข้อมูลรอบก่อนหน้ามาตั้งต้น</button>` : ''}
        </div>
        ${!locked ? `<div style="font-size:12px; color:#475569; margin-top:4px;">* หากเป็นตัวชี้วัดยอดสะสม กรุณากรอก <strong>ยอดสะสมตั้งแต่ 1 ต.ค. ถึงสิ้นรอบนี้</strong> (ระบบจะคำนวณผลต่างที่เพิ่มขึ้นให้เอง)</div>` : ''}
      </div>
    ` : '';

    const fieldsHtml = fields.map(f => {
      if (f.round === '12M' && this.state.reportRound !== '12M') return '';
      const val = prevInputs[f.key] ?? '';
      if (f.type === 'milestone_5') {
        return `
          <div class="form-group">
            <label>${esc(f.label)}</label>
            <select class="input-control kpi-input" data-key="${esc(f.key)}" ${locked ? 'disabled' : ''}>
              <option value="0">-- เลือกระดับความสำเร็จ --</option>
              <option value="1" ${val == 1 ? 'selected' : ''}>ระดับ 1: ศึกษาแนวทาง/หลักเกณฑ์</option>
              <option value="2" ${val == 2 ? 'selected' : ''}>ระดับ 2: วางแผนการดำเนินงาน</option>
              <option value="3" ${val == 3 ? 'selected' : ''}>ระดับ 3: ดำเนินงานตามแผน</option>
              <option value="4" ${val == 4 ? 'selected' : ''}>ระดับ 4: สรุปผลการดำเนินงาน</option>
              <option value="5" ${val == 5 ? 'selected' : ''}>ระดับ 5: เข้ารับการประเมิน</option>
            </select>
          </div>`;
      }
      if (f.type === 'textarea') {
        return `<div class="form-group"><label>${esc(f.label)}</label><textarea rows="3" class="input-control kpi-input" data-key="${esc(f.key)}" ${locked ? 'disabled' : ''}>${esc(val)}</textarea></div>`;
      }
      return `<div class="form-group"><label>${esc(f.label)}</label><input type="${f.type === 'number' ? 'number' : 'text'}" step="any" class="input-control kpi-input" data-key="${esc(f.key)}" value="${esc(val)}" ${locked ? 'disabled' : ''} /></div>`;
    }).join('');

    const html = `
      <form id="kpi-submit-form">
        <p style="margin-top:0; font-weight:600;">${esc(kpi.kpi_name)}</p>
        ${prevBannerHtml}
        ${fieldsHtml}
        <div class="score-box" id="live-preview-box">
          <div>
            <small>ผลคำนวณอัตโนมัติ</small>
            <div id="live-res" style="font-weight:700; font-size:20px;">0</div>
            <div id="live-delta" style="font-size:12px; margin-top:2px;"></div>
          </div>
          <div style="text-align:right;"><small>คะแนนดิบ / ถ่วงน้ำหนัก</small><div id="live-score" style="font-weight:700; color:var(--navy);">0 / 0</div></div>
        </div>
        <div class="form-group">
          <label>ลิงก์หลักฐานอ้างอิง (Google Drive / URL)</label>
          <input type="url" id="inp-ev-url" class="input-control" value="${sub ? esc(sub.evidence_url || '') : ''}" placeholder="https://drive.google.com/..." ${locked ? 'disabled' : ''} />
        </div>
        ${(!locked && kpi.allow_file_upload) ? `
          <div class="form-group">
            <label>หรืออัปโหลดไฟล์ PDF/รูปภาพ (ไม่เกิน ${this.state.config.max_file_size_mb || 5} MB)</label>
            <input type="file" id="inp-ev-file" class="input-control" accept=".pdf,image/*" onchange="App.uploadFile('${esc(kpi.kpi_id)}')" />
            <small id="upload-status" style="color:var(--blue);"></small>
          </div>` : ''}
        <input type="hidden" id="inp-ev-name" value="${sub ? esc(sub.evidence_file_name || '') : ''}" />
        ${!locked ? `
          <div style="display:flex; gap:10px; margin-top:16px;">
            <button type="button" class="btn btn-outline btn-full" onclick="App.submitKpi('${esc(kpi.kpi_id)}', true)">บันทึกร่าง</button>
            <button type="button" class="btn btn-primary btn-full" onclick="App.submitKpi('${esc(kpi.kpi_id)}', false)">ส่งเสนอ ผอ. เห็นชอบ</button>
          </div>` : ''}
      </form>
    `;

    this.openModal(`รายงานผล: ${kpi.kpi_id} (${this.getRoundLabel(this.state.reportRound)})`, html);

    const updateLive = () => {
      const inputs = {};
      document.querySelectorAll('.kpi-input').forEach(el => inputs[el.dataset.key] = el.value);
      const formula = this.state.reportRound === '12M' ? kpi.formula_12m : kpi.formula_9m;
      const resVal = KpiEngine.evaluateFormula(formula, inputs);
      const sc = KpiEngine.calculateScore(resVal, kpi);
      document.getElementById('live-res').textContent = `${resVal} ${kpi.unit_label}`;
      document.getElementById('live-score').textContent = `${sc.rawScore} / ${sc.weightedScore} (${sc.levelText})`;

      const deltaEl = document.getElementById('live-delta');
      if (deltaEl && prevSub && !isNaN(Number(prevSub.result_value))) {
        const diff = Number((Number(resVal) - Number(prevSub.result_value)).toFixed(2));
        const pLabel = this.getRoundLabel(prevSub.report_round);
        if (diff > 0) {
          deltaEl.innerHTML = `<span style="color:#166534; font-weight:600;">📈 เพิ่มขึ้น +${diff} ${esc(kpi.unit_label)} จาก${esc(pLabel)}</span>`;
        } else if (diff < 0) {
          deltaEl.innerHTML = `<span style="color:#B45309; font-weight:600;">⚠️ ลดลง ${diff} จาก${esc(pLabel)} (หากเป็นยอดสะสม โปรดตรวจว่ากรอกยอดรวมตั้งแต่ 1 ต.ค. แล้ว)</span>`;
        } else {
          deltaEl.innerHTML = `<span style="color:var(--muted);">เท่าเดิมกับ${esc(pLabel)}</span>`;
        }
      }
    };
    document.querySelectorAll('.kpi-input').forEach(el => el.addEventListener('input', updateLive));
    updateLive();
  },

  pullPrevRoundInputs(kpiId) {
    const myOrgId = String(this.state.user.org_id || '').trim();
    const prevSub = this.getPrevSubmission(myOrgId, kpiId);
    if (!prevSub) return this.toast('ไม่พบข้อมูลรอบก่อนหน้าสำหรับตัวชี้วัดนี้');

    let prevInputs = {};
    try {
      prevInputs = typeof prevSub.inputs_json === 'string' ? JSON.parse(prevSub.inputs_json || '{}') : (prevSub.inputs_json || {});
    } catch { prevInputs = {}; }

    document.querySelectorAll('.kpi-input').forEach(el => {
      const k = el.dataset.key;
      if (prevInputs[k] !== undefined && prevInputs[k] !== null && prevInputs[k] !== '') {
        el.value = prevInputs[k];
        el.dispatchEvent(new Event('input'));
      }
    });

    const evUrlEl = document.getElementById('inp-ev-url');
    const evNameEl = document.getElementById('inp-ev-name');
    if (evUrlEl && !evUrlEl.value.trim() && prevSub.evidence_url) {
      evUrlEl.value = prevSub.evidence_url;
      if (evNameEl) evNameEl.value = prevSub.evidence_file_name || '';
    }
    this.toast(`✅ ดึงข้อมูลตั้งต้นจาก${this.getRoundLabel(prevSub.report_round)}เรียบร้อย ปรับแก้ไขแล้วกดส่งได้เลยครับ`);
  },

  async uploadFile(kpiId) {
    const fileInput = document.getElementById('inp-ev-file');
    const file = fileInput.files[0];
    if (!file) return;
    const maxMb = Number(this.state.config.max_file_size_mb || 5);
    if (file.size > maxMb * 1024 * 1024) {
      fileInput.value = '';
      return this.toast(`ขนาดไฟล์เกิน ${maxMb} MB กรุณาย่อไฟล์หรือวางเป็นลิงก์ Drive แทนครับ`);
    }

    const statusEl = document.getElementById('upload-status');
    statusEl.textContent = 'กำลังอัปโหลดไฟล์ลง Google Drive...';
    const reader = new FileReader();
    reader.onload = async () => {
      const base64Data = reader.result.split(',')[1];
      const res = await ApiClient.request('uploadEvidence', {
        fiscal_year: this.state.fiscalYear, report_round: this.state.reportRound, kpi_id: kpiId,
        fileName: file.name, mimeType: file.type, base64Data
      });
      if (res.ok) {
        document.getElementById('inp-ev-url').value = res.evidence_url;
        document.getElementById('inp-ev-name').value = res.evidence_file_name;
        statusEl.textContent = '✅ อัปโหลดสำเร็จ: ' + res.evidence_file_name;
      } else {
        statusEl.textContent = '❌ ' + (res.error || 'อัปโหลดไม่สำเร็จ');
      }
    };
    reader.readAsDataURL(file);
  },

  async submitKpi(kpiId, isDraft) {
    const kpi = this.state.kpis.find(k => k.kpi_id === kpiId);
    const fields = JSON.parse(kpi.input_config_json || '[]');
    const inputs = {};
    document.querySelectorAll('.kpi-input').forEach(el => inputs[el.dataset.key] = el.value);

    if (!isDraft) {
      if (String(this.state.user.org_level || '').toUpperCase() === 'PROVINCE' && kpi.rollup_mode && kpi.rollup_mode !== 'NONE') {
        const districts = this.state.childOrgs || [];
        if (districts.length > 0) {
          const approvedCount = districts.filter(d => {
            const dId = String(d.org_id || '').trim();
            const s = (this.state.submissions || []).find(x => String(x.org_id || '').trim() === dId && x.kpi_id === kpiId);
            return s && s.status === 'PROVINCE_APPROVED';
          }).length;
          if (approvedCount < districts.length) {
            return this.toast(`⚠️ ยังเห็นชอบรายงานของอำเภอไม่ครบทุกแห่ง (${approvedCount}/${districts.length} แห่ง) กรุณาตรวจสอบในแท็บ "รวมยอดระดับอำเภอ" ให้ครบก่อนส่งภาพรวมจังหวัดครับ`);
          }
        }
      }

      for (const f of fields) {
        if (f.round === '12M' && this.state.reportRound !== '12M') continue;
        const val = String(inputs[f.key] ?? '').trim();
        if (f.required && val === '') {
          return this.toast(`⚠️ กรุณากรอกช่อง "${f.label}" ให้ครบก่อนส่งครับ`);
        }
      }

      if (kpiId === 'KPI-2') {
        const targetStaff = (Number(inputs.staff_civil) || 0) + (Number(inputs.staff_perm) || 0) + (Number(inputs.staff_emp) || 0);
        const totalPassed = (Number(inputs.passed_doledemy) || 0) + (Number(inputs.passed_other) || 0);
        if (totalPassed > targetStaff) {
          return this.toast(`⚠️ ผู้ผ่านอบรม (${totalPassed} คน) เกินจำนวนบุคลากรกลุ่มเป้าหมาย (${targetStaff} คน)`);
        }
      }

      const formula = this.state.reportRound === '12M' ? kpi.formula_12m : kpi.formula_9m;
      let expr = String(formula || '');
      Object.keys(inputs).sort((a, b) => b.length - a.length).forEach(k => {
        expr = expr.replace(new RegExp('\\b' + k + '\\b', 'g'), String(Number(inputs[k]) || 0));
      });
      try {
        const testVal = Function('"use strict"; return (' + expr + ');')();
        if (!isFinite(testVal) || isNaN(testVal)) {
          return this.toast('⚠️ ไม่สามารถคำนวณได้ (ตัวหารเป็น 0 หรือยังกรอกตัวเลขไม่ครบ)');
        }
      } catch {
        return this.toast('⚠️ ข้อมูลตัวเลขไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง');
      }
    }

    this.setLoading(true, 'กำลังจัดคิวบันทึกข้อมูล...');
    const res = await ApiClient.request('enqueueSubmission', {
      fiscal_year: this.state.fiscalYear,
      report_round: this.state.reportRound,
      org_id: this.state.user.org_id,
      kpi_id: kpiId,
      inputs,
      evidence_url: document.getElementById('inp-ev-url').value.trim(),
      evidence_file_name: document.getElementById('inp-ev-name').value.trim(),
      is_draft: isDraft
    });
    this.setLoading(false);

    if (res.ok) {
      this.closeModal();
      this.trackQueuedAction({
        queue_id: res.queue_id,
        action_type: 'SUBMIT_KPI',
        kpi_id: kpiId,
        label: (isDraft ? 'บันทึกร่างตัวชี้วัด ' : 'ส่งรายงานผลตัวชี้วัด ') + kpiId
      });
      this.toast('⏳ รับข้อมูลเข้าคิวแล้ว (กำลังบันทึกอัตโนมัติ ดูความคืบหน้าได้ที่ "สถานะการส่งข้อมูล")');
    } else {
      this.toast('❌ ' + (res.error || 'ส่งข้อมูลไม่สำเร็จ'));
    }
  },

  /* ==================== 2. หน้าจอ ผอ. เห็นชอบ / ตรวจรับรอง ==================== */
  renderApproveTab() {
    const el = document.getElementById('tab-approve');
    const role = this.state.user.role;
    const myOrgId = String(this.state.user.org_id || '').trim();
    const targetStatus = role === 'CHECKER' ? 'WAIT_HEAD' : (role === 'REVIEWER' ? 'WAIT_REVIEWER' : 'WAIT_OPDC');
    const list = this.state.submissions.filter(s =>
      s.status === targetStatus &&
      (role !== 'CHECKER' || String(s.org_id || '').trim() === myOrgId)
    );
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    if (!list.length) {
      el.innerHTML = '<div class="kpi-card" style="text-align:center; padding:40px;">ไม่มีรายการค้างรอตรวจสอบในขณะนี้ครับ</div>';
      return;
    }

    el.innerHTML = `<div class="grid-cards">${list.map(sub => {
      const kpi = this.state.kpis.find(k => k.kpi_id === sub.kpi_id) || {};
      const orgObj = (this.state.childOrgs || []).find(o => String(o.org_id || '').trim() === String(sub.org_id || '').trim());
      const orgName = sub.org_name || (orgObj && orgObj.org_name) || (String(sub.org_id).trim() === String(this.state.user.org_id).trim() ? this.state.user.org_name : sub.org_id);
      const st = KpiEngine.getStatusBadge(sub.status);
      const act = this.getApproveActionInfo(sub.status);
      return `
        <div class="kpi-card">
          <div style="cursor:pointer;" onclick="App.openSubmissionDetailModal('${esc(sub.sub_id)}')" title="คลิกเพื่อดูข้อมูลดิบที่กรอก">
            <div class="kpi-meta">
              <strong>${esc(sub.kpi_id)} | ${esc(this.getOrgLevelLabel(sub.org_level))}</strong>
              <span class="badge ${st.cls}">${st.text}</span>
            </div>
            <h3 style="margin-bottom:4px;">${esc(orgName)}</h3>
            <div style="font-size:12.5px; color:var(--muted); margin-bottom:4px;">${esc(kpi.kpi_name || sub.kpi_id)}</div>
            <div style="font-size:13px; color:var(--muted);">ผู้รายงาน: ${esc(sub.maker_name || '-')}</div>
            <div class="score-box">
              <div><small>ผลดำเนินงาน</small><div style="font-weight:700; font-size:18px;">${esc(sub.result_value)} ${esc(kpi.unit_label || '')}</div></div>
              <div style="text-align:right;"><small>คะแนนถ่วงน้ำหนัก</small><div style="font-weight:700; font-size:18px; color:var(--navy);">${esc(sub.weighted_score)}</div></div>
            </div>
            <div style="font-size:12.5px; color:var(--navy); font-weight:600; text-align:center; background:#F1F5F9; border-radius:6px; padding:6px; margin-bottom:10px;">
              🔍 คลิกที่การ์ดเพื่อตรวจสอบข้อมูลดิบที่กรอก
            </div>
            ${sub.evidence_url ? `<a href="${esc(sub.evidence_url)}" target="_blank" onclick="event.stopPropagation()" class="btn btn-outline btn-sm btn-full" style="margin-bottom:10px; text-decoration:none;">เปิดดูหลักฐานอ้างอิง</a>` : ''}
          </div>
          ${this.isSubPending(sub.sub_id)
            ? `<div class="q-pending-pill">⏳ ส่งคำสั่งเข้าคิวแล้ว กำลังประมวลผลอัตโนมัติ...</div>`
            : `<div style="display:flex; gap:8px;">
                <button class="btn btn-danger btn-full" onclick="App.decideSubmission('${esc(sub.sub_id)}', 'REJECT')">ส่งกลับแก้ไข</button>
                <button class="btn btn-success btn-full" onclick="App.decideSubmission('${esc(sub.sub_id)}', 'APPROVE')">${act.btnText}</button>
              </div>`}
        </div>
      `;
    }).join('')}</div>`;
  },

  /* ==================== 2.5 หน้าจอตรวจรับรองสำหรับหน่วยกำกับติดตาม (Auto-Reviewer) ==================== */
  renderReviewerTab() {
    const el = document.getElementById('tab-reviewer');
    if (!el) return;
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const revKpis = this.state.reviewerKpis || [];
    const allRevSubs = this.state.reviewerSubmissions || [];
    const pendingList = allRevSubs.filter(s => s.status === 'WAIT_REVIEWER');
    const forwardedCount = allRevSubs.filter(s => ['WAIT_OPDC', 'CERTIFIED'].includes(s.status)).length;
    const returnedCount = allRevSubs.filter(s => s.status === 'RETURNED_TO_UNIT').length;

    const kpiBadges = revKpis.map(k =>
      `<span class="badge badge-blue" style="margin-right:6px; margin-bottom:4px;">${esc(k.kpi_id)}: ${esc(k.kpi_name)}</span>`
    ).join('');

    const headerHtml = `
      <div class="card" style="margin-bottom:16px; border-left:4px solid var(--navy);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h3 style="margin:0 0 6px 0; color:var(--navy);">🛡️ ยืนยันข้อมูลในฐานะหน่วยงานกำกับติดตาม</h3>
            <div style="display:flex; flex-wrap:wrap; align-items:center; gap:4px; font-size:13px;">
              <span style="color:var(--muted); margin-right:4px;">ตัวชี้วัดที่รับผิดชอบ:</span>
              ${kpiBadges || '<span style="color:var(--muted);">-</span>'}
            </div>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; font-size:13px;">
            <span class="badge badge-amber">รอยืนยัน: ${pendingList.length}</span>
            <span class="badge badge-green">ส่งต่อ กพร. แล้ว: ${forwardedCount}</span>
            ${returnedCount ? `<span class="badge badge-red">ส่งกลับแก้ไข: ${returnedCount}</span>` : ''}
          </div>
        </div>
      </div>
    `;

    if (!pendingList.length) {
      el.innerHTML = headerHtml + '<div class="kpi-card" style="text-align:center; padding:40px;">ไม่มีรายการค้างรอหน่วยกำกับฯ ยืนยันในขณะนี้ครับ</div>';
      return;
    }

    const cardsHtml = pendingList.map(sub => {
      const kpi = revKpis.find(k => k.kpi_id === sub.kpi_id) || {};
      const levelThai = this.getOrgLevelLabel(sub.org_level);
      return `
        <div class="kpi-card">
          <div style="cursor:pointer;" onclick="App.openSubmissionDetailModal('${esc(sub.sub_id)}')" title="คลิกเพื่อดูข้อมูลดิบที่กรอก">
            <div class="kpi-meta">
              <strong>${esc(sub.kpi_id)} | ${esc(levelThai)}</strong>
              <span class="badge badge-blue">รอหน่วยกำกับฯ ยืนยัน</span>
            </div>
            <h3 style="margin-bottom:4px;">${esc(sub.org_name || sub.org_id)}</h3>
            <div style="font-size:12.5px; color:var(--muted); margin-bottom:6px;">
              รหัส: ${esc(sub.org_id)} | ตัวชี้วัด: ${esc(kpi.kpi_name || sub.kpi_id)}
            </div>
            <div style="font-size:13px; color:var(--muted);">
              ผู้รายงาน: ${esc(sub.maker_name || '-')} ${sub.checker_name ? `| ผอ.เห็นชอบ: ${esc(sub.checker_name)}` : ''}
            </div>
            <div class="score-box">
              <div><small>ผลดำเนินงาน</small><div style="font-weight:700; font-size:18px;">${esc(sub.result_value)} ${esc(kpi.unit_label || '')}</div></div>
              <div style="text-align:right;"><small>คะแนนถ่วงน้ำหนัก</small><div style="font-weight:700; font-size:18px; color:var(--navy);">${esc(sub.weighted_score)}</div></div>
            </div>
            <div style="font-size:12.5px; color:var(--navy); font-weight:600; text-align:center; background:#F1F5F9; border-radius:6px; padding:6px; margin-bottom:10px;">
              🔍 คลิกที่การ์ดเพื่อตรวจสอบข้อมูลดิบที่กรอก
            </div>
            ${sub.evidence_url ? `<a href="${esc(sub.evidence_url)}" target="_blank" onclick="event.stopPropagation()" class="btn btn-outline btn-sm btn-full" style="margin-bottom:10px; text-decoration:none;">เปิดดูหลักฐานอ้างอิง</a>` : ''}
          </div>
          ${this.isSubPending(sub.sub_id)
            ? `<div class="q-pending-pill">⏳ ส่งคำสั่งเข้าคิวแล้ว กำลังประมวลผลอัตโนมัติ...</div>`
            : `<div style="display:flex; gap:8px;">
                <button class="btn btn-danger btn-full" onclick="App.decideSubmission('${esc(sub.sub_id)}', 'REJECT')">ส่งกลับแก้ไข</button>
                <button class="btn btn-success btn-full" onclick="App.decideSubmission('${esc(sub.sub_id)}', 'APPROVE')">ยืนยันข้อมูล</button>
              </div>`}
        </div>
      `;
    }).join('');

    el.innerHTML = headerHtml + `<div class="grid-cards">${cardsHtml}</div>`;
  },

  /* ==================== Pop-up แสดงข้อมูลดิบที่กรอก + สูตรคำนวณสำหรับผู้ตรวจ ==================== */
  openSubmissionDetailModal(subId) {
    const sub = (this.state.submissions || []).find(s => s.sub_id === subId)
      || (this.state.reviewerSubmissions || []).find(s => s.sub_id === subId);
    if (!sub) return this.toast('ไม่พบรายละเอียดรายการนี้');

    const kpiPool = [
      ...(this.state.kpis || []),
      ...(this.state.reviewerKpis || []),
      ...(this.state.allKpis || [])
    ];
    const kpi = kpiPool.find(k => String(k.kpi_id) === String(sub.kpi_id)) || {};
    const orgObj = (this.state.childOrgs || []).find(o => String(o.org_id || '').trim() === String(sub.org_id || '').trim());
    const orgName = sub.org_name || (orgObj && orgObj.org_name) || (String(sub.org_id).trim() === String(this.state.user.org_id).trim() ? this.state.user.org_name : sub.org_id);
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    let inputs = {};
    try {
      inputs = typeof sub.inputs_json === 'string' ? JSON.parse(sub.inputs_json || '{}') : (sub.inputs_json || {});
    } catch { inputs = {}; }

    let fields = [];
    try {
      fields = typeof kpi.input_config_json === 'string' ? JSON.parse(kpi.input_config_json || '[]') : (kpi.input_config_json || []);
    } catch { fields = []; }

    const milestoneMap = {
      '1': 'ระดับ 1: ศึกษาแนวทาง/หลักเกณฑ์',
      '2': 'ระดับ 2: วางแผนการดำเนินงาน',
      '3': 'ระดับ 3: ดำเนินงานตามแผน',
      '4': 'ระดับ 4: สรุปผลการดำเนินงาน',
      '5': 'ระดับ 5: เข้ารับการประเมิน'
    };

    const prevSub = this.getPrevSubmission(sub.org_id, sub.kpi_id);
    const usedKeys = new Set();
    const inputRows = [];

    fields.forEach(f => {
      if (f.round === '12M' && String(sub.report_round || this.state.reportRound) !== '12M') return;
      usedKeys.add(f.key);
      const rawVal = inputs[f.key];
      let displayVal = '-';
      if (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '') {
        if (f.type === 'milestone_5') {
          displayVal = milestoneMap[String(rawVal)] || `ระดับ ${rawVal}`;
        } else if (f.type === 'select' && Array.isArray(f.options)) {
          const opt = f.options.find(o => String(o.value) === String(rawVal));
          displayVal = opt ? opt.label : String(rawVal);
        } else if (f.type === 'number' && !isNaN(Number(rawVal))) {
          displayVal = Number(rawVal).toLocaleString('th-TH', { maximumFractionDigits: 4 });
        } else {
          displayVal = String(rawVal);
        }
      }
      inputRows.push(`
        <tr>
          <td style="padding:8px 10px; border-bottom:1px solid #E2E8F0;">
            <div style="font-weight:600; color:#1E293B;">${esc(f.label || f.key)}</div>
            <div style="font-size:11.5px; color:var(--muted); font-family:monospace;">ตัวแปร: ${esc(f.key)}</div>
          </td>
          <td style="padding:8px 10px; border-bottom:1px solid #E2E8F0; text-align:right; font-weight:700; color:var(--navy); white-space:nowrap;">
            ${esc(displayVal).replace(/\n/g, '<br>')}
          </td>
        </tr>
      `);
    });

    // กรณีมีตัวแปรเพิ่มเติมที่ไม่ได้อยู่ในโครงสร้างฟอร์มหลัก
    Object.keys(inputs).forEach(k => {
      if (usedKeys.has(k)) return;
      const v = inputs[k];
      const disp = (v !== '' && !isNaN(Number(v))) ? Number(v).toLocaleString('th-TH', { maximumFractionDigits: 4 }) : String(v ?? '-');
      inputRows.push(`
        <tr>
          <td style="padding:8px 10px; border-bottom:1px solid #E2E8F0; font-family:monospace;">${esc(k)}</td>
          <td style="padding:8px 10px; border-bottom:1px solid #E2E8F0; text-align:right; font-weight:700; color:var(--navy);">${esc(disp)}</td>
        </tr>
      `);
    });

    // แสดงสูตรคำนวณพร้อมแทนค่าตัวเลขจริงให้ผู้ตรวจเช็กได้ทันที
    const formula = String(sub.report_round || this.state.reportRound) === '12M' ? (kpi.formula_12m || kpi.formula_9m || '') : (kpi.formula_9m || '');
    let formulaSubstituted = formula;
    if (formula) {
      Object.keys(inputs).sort((a, b) => b.length - a.length).forEach(k => {
        const num = Number(inputs[k]);
        const rep = isNaN(num) ? '0' : num.toLocaleString('th-TH', { maximumFractionDigits: 4 });
        formulaSubstituted = formulaSubstituted.replace(new RegExp('\\b' + k + '\\b', 'g'), rep);
      });
    }

    const st = KpiEngine.getStatusBadge(sub.status);
    const myRole = (this.state.user || {}).role;
    const myOrgId = String((this.state.user || {}).org_id || '').trim();
    const myOrgLevel = String((this.state.user || {}).org_level || '').trim().toUpperCase();
    const canDecide =
      (sub.status === 'WAIT_HEAD' && myRole === 'CHECKER' && String(sub.org_id || '').trim() === myOrgId) ||
      (sub.status === 'WAIT_PROVINCE' && myOrgLevel === 'PROVINCE') ||
      (sub.status === 'WAIT_REVIEWER' && (myRole === 'REVIEWER' || (this.state.reviewerKpis || []).some(k => String(k.kpi_id) === String(sub.kpi_id)))) ||
      (sub.status === 'WAIT_OPDC' && ['ADMIN', 'PSDG'].includes(myRole));

    const html = `
      <div style="font-size:14px;">
        <!-- หัวข้อมูลหน่วยงานและตัวชี้วัด -->
        <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; padding:12px 14px; margin-bottom:14px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
            <div>
              <div style="font-weight:700; font-size:15.5px; color:var(--navy);">${esc(orgName)}</div>
              <div style="font-size:12.5px; color:var(--muted);">รหัส: ${esc(sub.org_id)} | ระดับ: ${esc(this.getOrgLevelLabel(sub.org_level))}</div>
            </div>
            <span class="badge ${st.cls}">${st.text}</span>
          </div>
          <hr style="border:none; border-top:1px solid #E2E8F0; margin:10px 0;" />
          <div style="font-weight:600; color:#1E293B;">${esc(sub.kpi_id)}: ${esc(kpi.kpi_name || sub.kpi_id)}</div>
          <div style="font-size:12.5px; color:var(--muted); margin-top:2px;">
            เกณฑ์: ขั้นต้น ${esc(kpi.t1_basic ?? '-')} | มาตรฐาน ${esc(kpi.t2_standard ?? '-')} | สูง ${esc(kpi.t3_high ?? '-')} (${esc(kpi.unit_label || '')})
          </div>
        </div>

        <!-- ตารางข้อมูลดิบที่กรอกเข้ามา -->
        <div style="font-weight:700; color:var(--navy); margin-bottom:6px;">📋 ข้อมูลดิบที่หน่วยงานกรอกเข้ามา</div>
        <div style="border:1px solid #E2E8F0; border-radius:8px; overflow:hidden; margin-bottom:14px;">
          <table style="width:100%; border-collapse:collapse; font-size:13.5px;">
            <thead>
              <tr style="background:#F1F5F9;">
                <th style="padding:8px 10px; text-align:left; color:#475569;">รายการข้อมูลที่กรอก</th>
                <th style="padding:8px 10px; text-align:right; color:#475569;">ค่าที่รายงาน</th>
              </tr>
            </thead>
            <tbody>
              ${inputRows.length ? inputRows.join('') : '<tr><td colspan="2" style="padding:14px; text-align:center; color:var(--muted);">ไม่พบรายละเอียดข้อมูลดิบ</td></tr>'}
            </tbody>
          </table>
        </div>

        <!-- สูตรคำนวณและผลลัพธ์ -->
        <div style="background:#EFF6FF; border:1px solid #BFDBFE; border-radius:10px; padding:12px 14px; margin-bottom:14px;">
          ${formula ? `
            <div style="font-size:12.5px; color:#1E40AF; margin-bottom:6px;">
              <strong>สูตรคำนวณ:</strong> <code>${esc(formula)}</code><br/>
              <strong>แทนค่าจริง:</strong> <code>${esc(formulaSubstituted)}</code>
            </div>
          ` : ''}
          <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; text-align:center; background:#FFFFFF; border-radius:8px; padding:10px;">
            <div>
              <small style="color:var(--muted);">ผลคำนวณ</small>
              <div style="font-weight:700; font-size:17px; color:var(--navy);">${esc(sub.result_value)} ${esc(kpi.unit_label || '')}</div>
            </div>
            <div>
              <small style="color:var(--muted);">คะแนนดิบ</small>
              <div style="font-weight:700; font-size:17px; color:#1E293B;">${esc(sub.raw_score ?? '-')}</div>
            </div>
            <div>
              <small style="color:var(--muted);">คะแนนถ่วงน้ำหนัก</small>
              <div style="font-weight:700; font-size:17px; color:#166534;">${esc(sub.weighted_score)}</div>
            </div>
          </div>
          ${sub.achievement_level ? `<div style="text-align:center; font-size:12.5px; color:#1E40AF; font-weight:600; margin-top:6px;">ระดับผลสัมฤทธิ์: ${esc(sub.achievement_level)}</div>` : ''}
          ${prevSub && !isNaN(Number(prevSub.result_value)) ? (() => {
            const diff = Number((Number(sub.result_value) - Number(prevSub.result_value)).toFixed(2));
            const diffTxt = diff > 0 ? `<span style="color:#166534;">📈 เพิ่มขึ้น +${diff}</span>`
              : (diff < 0 ? `<span style="color:#B45309;">📉 ลดลง ${diff}</span>` : '<span style="color:var(--muted);">เท่าเดิม</span>');
            return `<div style="text-align:center; font-size:12.5px; margin-top:6px; padding-top:6px; border-top:1px dashed #93C5FD;">
              เทียบกับ${esc(this.getRoundLabel(prevSub.report_round))}: เดิม <strong>${esc(prevSub.result_value)} ${esc(kpi.unit_label || '')}</strong> → <strong>${diffTxt}</strong>
            </div>`;
          })() : ''}
        </div>

        <!-- หลักฐานและประวัติการส่ง -->
        <div style="font-size:12.5px; color:#475569; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:10px 12px; margin-bottom:14px; line-height:1.6;">
          <div><strong>ผู้รายงาน:</strong> ${esc(sub.maker_name || '-')} ${sub.maker_time ? `(${esc(sub.maker_time)})` : ''}</div>
          ${sub.checker_name ? `<div><strong>ผอ.เห็นชอบ:</strong> ${esc(sub.checker_name)} ${sub.checker_time ? `(${esc(sub.checker_time)})` : ''}</div>` : ''}
          ${sub.reviewer_name ? `<div><strong>หน่วยกำกับฯ ยืนยัน:</strong> ${esc(sub.reviewer_name)} ${sub.reviewer_time ? `(${esc(sub.reviewer_time)})` : ''}</div>` : ''}
          ${sub.reviewer_remark ? `<div style="color:#DC2626;"><strong>หมายเหตุล่าสุด:</strong> ${esc(sub.reviewer_remark)}</div>` : ''}
          <div style="margin-top:6px;">
            <strong>หลักฐานอ้างอิง:</strong>
            ${sub.evidence_url
              ? `<a href="${esc(sub.evidence_url)}" target="_blank" style="color:var(--navy); font-weight:600;">📎 ${esc(sub.evidence_file_name || 'เปิดดูไฟล์/ลิงก์หลักฐาน')}</a>`
              : '<span style="color:var(--muted);">ไม่ได้แนบหลักฐาน</span>'}
          </div>
        </div>

        <!-- ปุ่มพิจารณาจากใน Pop-up ได้เลย -->
        ${canDecide ? `
          <div style="display:flex; gap:8px;">
            <button type="button" class="btn btn-danger btn-full" onclick="App.closeModal(); App.decideSubmission('${esc(sub.sub_id)}', 'REJECT')">ส่งกลับแก้ไข</button>
            <button type="button" class="btn btn-success btn-full" onclick="App.closeModal(); App.decideSubmission('${esc(sub.sub_id)}', 'APPROVE')">${this.getApproveActionInfo(sub.status).btnText}</button>
          </div>
        ` : `<button type="button" class="btn btn-outline btn-full" onclick="App.closeModal()">ปิดหน้าต่าง</button>`}
      </div>
    `;

    this.openModal(`รายละเอียดข้อมูลรายงานผล: ${sub.kpi_id}`, html);
    const modalBox = document.querySelector('#modal-root > div');
    if (modalBox) modalBox.classList.add('kb-modal-wide');
  },
  
  async decideSubmission(subId, decision) {
    const sub = (this.state.submissions || []).find(s => s.sub_id === subId)
      || (this.state.reviewerSubmissions || []).find(s => s.sub_id === subId);
    const act = this.getApproveActionInfo(sub ? sub.status : '');

    let remark = '';
    if (decision === 'REJECT') {
      remark = await this.promptDialog('กรุณาระบุเหตุผลที่ส่งกลับแก้ไข', 'ส่งกลับแก้ไขรายงาน', 'เช่น ข้อมูลตัวเลขไม่ตรงกับไฟล์หลักฐาน...');
      if (remark === null) return;
      if (!remark.trim()) return this.toast('⚠️ กรุณาระบุเหตุผลก่อนส่งกลับแก้ไขครับ');
    } else {
      const ok = await this.confirmDialog(act.confirmText, act.title);
      if (!ok) return;
    }
    this.setLoading(true, 'กำลังบันทึกผลการพิจารณาเข้าคิว...');
    const res = await ApiClient.request('updateStatus', { sub_id: subId, decision, remark: remark.trim() });
    this.setLoading(false);
    if (res.ok) {
      this.trackQueuedAction({
        queue_id: res.queue_id,
        action_type: 'UPDATE_STATUS',
        sub_id: subId,
        decision,
        label: (decision === 'APPROVE' ? act.btnText + ' ' : 'ส่งกลับแก้ไข ') + subId
      });
      this.toast(`⏳ ส่งคำสั่ง${decision === 'APPROVE' ? act.verb : 'ส่งกลับแก้ไข'}เข้าคิวแล้ว ระบบจะอัปเดตหน้าจอให้อัตโนมัติครับ`);
    } else {
      this.toast('❌ ' + res.error);
    }
  },

  /* ==================== 3. หน้าจอ Dashboard ผู้บริหาร ==================== */
  renderDashboardTab() {
    if (window.DashboardUI) {
      DashboardUI.render();
    }
  },

  /* ==================== 4. หน้าจอ Admin จัดการ KPI รายปี ==================== */
  renderAdminTab() {
    const el = document.getElementById('tab-admin');
    const pool = (this.state.allKpis && this.state.allKpis.length) ? this.state.allKpis : (this.state.kpis || []);
    const viewYear = Number(this.state.adminFilterYear || this.state.fiscalYear || 2569);

    // คำนวณปีงบประมาณไทยปัจจุบันตามรอบ 1 ต.ค. - 30 ก.ย. (getMonth() 9 = เดือนตุลาคม)
    const now = new Date();
    const currentThaiFY = now.getFullYear() + 543 + (now.getMonth() >= 9 ? 1 : 0);

    const yearSet = new Set([currentThaiFY - 1, currentThaiFY, currentThaiFY + 1, Number(this.state.fiscalYear), viewYear]);
    pool.forEach(k => { if (Number(k.fiscal_year)) yearSet.add(Number(k.fiscal_year)); });
    const yearOptions = Array.from(yearSet).filter(Boolean).sort((a, b) => b - a);

    const list = pool.filter(k => Number(k.fiscal_year) === viewYear);

    el.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <h3 style="margin:0;">จัดการตัวชี้วัด</h3>
          <select class="input-control" style="width:auto; font-weight:600;" onchange="App.setAdminFilterYear(this.value)">
            ${yearOptions.map(y => `<option value="${y}" ${y === viewYear ? 'selected' : ''}>ปีงบประมาณ ${y}${y === Number(this.state.fiscalYear) ? ' (รอบใช้งานจริง)' : ''}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-outline" onclick="App.forceQueue()">ประมวลผลคิวทันที</button>
          <button class="btn btn-outline" onclick="App.openCopyKpiModal()">📋 คัดลอกตัวชี้วัดจากปีอื่น</button>
          <button class="btn btn-primary" onclick="App.openAdminKpiModal('', ${viewYear})">+ เพิ่มตัวชี้วัดใหม่</button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>รหัส</th><th>ชื่อตัวชี้วัด</th><th>น้ำหนัก</th><th>เกณฑ์ (ต้น/กลาง/สูง)</th><th>ผู้รายงาน</th><th>สถานะ</th><th>จัดการ</th></tr></thead>
          <tbody>
            ${list.length ? list.map(k => {
              const active = k.is_active === true || String(k.is_active).toUpperCase() === 'TRUE';
              return `<tr>
                <td><strong>${k.kpi_id}</strong></td>
                <td>${k.kpi_name}</td>
                <td>${k.kpi_type === 'MONITOR' ? 'ติดตามผล' : k.weight + '%'}</td>
                <td>${k.t1_basic} / ${k.t2_standard} / ${k.t3_high}</td>
                <td>${this.formatScopeThai(k.reporter_scope)}</td>
                <td><span class="badge ${active ? 'badge-green' : 'badge-gray'}">${active ? 'เปิด' : 'ปิด'}</span></td>
                <td style="white-space:nowrap;">
                  <div style="display:flex; gap:4px;">
                    <button class="btn btn-outline btn-sm" onclick="App.openAdminKpiModal('${k.kpi_id}', ${viewYear})">แก้ไข</button>
                    <button class="btn btn-danger btn-sm" onclick="App.deleteKpi('${k.kpi_id}', ${viewYear})">ลบ</button>
                  </div>
                </td>
              </tr>`;
            }).join('') : `<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--muted);">ยังไม่มีตัวชี้วัดในปีงบประมาณ ${viewYear} — กด "+ เพิ่มตัวชี้วัดใหม่" หรือ "📋 คัดลอกตัวชี้วัดจากปีอื่น" ได้เลยครับ</td></tr>`}
          </tbody>
        </table>
      </div>
    `;
  },

  setAdminFilterYear(year) {
    this.state.adminFilterYear = Number(year);
    this.renderActiveTab();
  },

  openAdminKpiModal(editKpiId = '', targetYear = null) {
    KpiBuilder.open(editKpiId, targetYear || this.state.adminFilterYear || this.state.fiscalYear);
  },

  async deleteKpi(kpiId, fiscalYear) {
    const ok = await this.confirmDialog(
      `ยืนยันการลบตัวชี้วัด "${kpiId}" ของปีงบประมาณ ${fiscalYear} ใช่หรือไม่? (หากมีหน่วยงานส่งรายงานแล้ว ระบบจะป้องกันไม่ให้ลบครับ)`,
      'ยืนยันการลบตัวชี้วัด'
    );
    if (!ok) return;

    this.setLoading(true, 'กำลังลบตัวชี้วัด...');
    const res = await ApiClient.request('adminDeleteKpi', { fiscal_year: fiscalYear, kpi_id: kpiId });
    this.setLoading(false);
    if (res.ok) {
      this.toast('✅ ' + res.message);
      this.loadInitData();
    } else {
      this.toast('❌ ' + res.error);
    }
  },

  openCopyKpiModal() {
    const pool = (this.state.allKpis && this.state.allKpis.length) ? this.state.allKpis : (this.state.kpis || []);
    const yearsWithData = Array.from(new Set(pool.map(k => Number(k.fiscal_year)).filter(Boolean))).sort((a, b) => b - a);
    if (!yearsWithData.length) {
      return this.toast('⚠️ ยังไม่มีตัวชี้วัดต้นทางให้คัดลอกครับ');
    }

    let defaultTarget = Number(this.state.adminFilterYear || this.state.fiscalYear || 2569);
    const defaultSource = yearsWithData.find(y => y < defaultTarget) || yearsWithData[0];
    if (defaultSource === defaultTarget) defaultTarget = defaultSource + 1;

    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const html = `
      <form id="copy-kpi-form" novalidate>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-group">
            <label>คัดลอกจากปีงบประมาณ (ต้นทาง)</label>
            <select id="ck-src" class="input-control">
              ${yearsWithData.map(y => `<option value="${y}" ${y === defaultSource ? 'selected' : ''}>ปีงบประมาณ ${y}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>ไปใส่ในปีงบประมาณ (ปลายทาง)</label>
            <input id="ck-dst" type="number" min="2560" max="2600" class="input-control" value="${defaultTarget}" />
          </div>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin:8px 0 6px 0;">
          <label style="font-weight:600; margin:0;">เลือกรายการตัวชี้วัดที่ต้องการคัดลอก</label>
          <label style="font-size:12.5px; cursor:pointer; color:var(--navy);">
            <input type="checkbox" id="ck-all" checked /> เลือกทั้งหมด
          </label>
        </div>
        <div id="ck-list" style="max-height:240px; overflow-y:auto; border:1px solid #E2E8F0; border-radius:8px; padding:8px; background:#F8FAFC; margin-bottom:12px;"></div>

        <div class="form-group">
          <label style="font-size:13px; cursor:pointer;">
            <input type="checkbox" id="ck-overwrite" /> เขียนทับตัวชี้วัดที่รหัสซ้ำในปีปลายทาง <small style="color:var(--muted);">(ถ้าไม่ติ๊ก ระบบจะข้ามข้อที่ซ้ำให้อัตโนมัติ)</small>
          </label>
        </div>
        <button type="submit" class="btn btn-primary btn-full">📋 คัดลอกตัวชี้วัดที่เลือก</button>
      </form>
    `;

    this.openModal('คัดลอกตัวชี้วัดจากปีที่ผ่านมา', html);

    const renderList = () => {
      const srcY = Number(document.getElementById('ck-src').value);
      const dstY = Number(document.getElementById('ck-dst').value);
      const srcList = pool.filter(k => Number(k.fiscal_year) === srcY);
      const dstIds = new Set(pool.filter(k => Number(k.fiscal_year) === dstY).map(k => String(k.kpi_id).trim()));
      const listEl = document.getElementById('ck-list');

      if (!srcList.length) {
        listEl.innerHTML = `<div style="text-align:center; padding:16px; color:var(--muted);">ไม่พบตัวชี้วัดในปีงบประมาณ ${srcY}</div>`;
        return;
      }
      listEl.innerHTML = srcList.map(k => {
        const exists = dstIds.has(String(k.kpi_id).trim());
        return `
          <label style="display:flex; align-items:flex-start; gap:8px; padding:6px 4px; border-bottom:1px solid #E2E8F0; cursor:pointer; font-size:13px;">
            <input type="checkbox" class="ck-item" value="${esc(k.kpi_id)}" ${exists ? '' : 'checked'} style="margin-top:3px;" />
            <div style="flex:1;">
              <strong>${esc(k.kpi_id)}</strong>: ${esc(k.kpi_name)}
              ${exists ? '<span class="badge badge-amber" style="margin-left:6px; font-size:11px;">มีรหัสนี้แล้วในปีปลายทาง</span>' : ''}
            </div>
          </label>
        `;
      }).join('');
      const allBox = document.getElementById('ck-all');
      if (allBox) allBox.checked = Array.from(document.querySelectorAll('.ck-item')).every(cb => cb.checked);
    };

    document.getElementById('ck-src').addEventListener('change', renderList);
    document.getElementById('ck-dst').addEventListener('input', renderList);
    document.getElementById('ck-all').addEventListener('change', e => {
      document.querySelectorAll('.ck-item').forEach(cb => cb.checked = e.target.checked);
    });
    renderList();

    document.getElementById('copy-kpi-form').addEventListener('submit', async e => {
      e.preventDefault();
      const srcY = Number(document.getElementById('ck-src').value);
      const dstY = Number(document.getElementById('ck-dst').value);
      const kpiIds = Array.from(document.querySelectorAll('.ck-item:checked')).map(cb => cb.value);
      const overwrite = document.getElementById('ck-overwrite').checked;

      if (!dstY || dstY < 2560 || dstY > 2600) return this.toast('⚠️ กรุณาระบุปีงบประมาณปลายทางให้ถูกต้องครับ');
      if (srcY === dstY) return this.toast('⚠️ ปีงบประมาณต้นทางและปลายทางต้องไม่เป็นปีเดียวกันครับ');
      if (!kpiIds.length) return this.toast('⚠️ กรุณาติ๊กเลือกตัวชี้วัดอย่างน้อย 1 ข้อครับ');

      const ok = await this.confirmDialog(
        `ยืนยันการคัดลอกตัวชี้วัดจำนวน ${kpiIds.length} ข้อ จากปีงบประมาณ ${srcY} ไปยังปีงบประมาณ ${dstY} ใช่หรือไม่?`,
        'ยืนยันการคัดลอกตัวชี้วัด'
      );
      if (!ok) return;

      this.setLoading(true, 'กำลังคัดลอกตัวชี้วัดข้ามปี...');
      const res = await ApiClient.request('adminCopyKpisFromYear', {
        source_year: srcY,
        target_year: dstY,
        kpi_ids: kpiIds,
        overwrite
      });
      this.setLoading(false);

      if (res.ok) {
        this.state.adminFilterYear = dstY;
        this.closeModal();
        this.toast('✅ ' + res.message);
        this.loadInitData();
      } else {
        this.toast('❌ ' + res.error);
      }
    });
  },

  openResetPinModal(isProvinceMode = false) {
    const html = `
      <form id="reset-pin-form" novalidate autocomplete="off">
        <div class="form-group">
          <label>${isProvinceMode ? 'รหัสอำเภอในสังกัด (Username เช่น 7701, 7702)' : 'รหัสหน่วยงาน (Username เช่น 7700, 7702)'}</label>
          <input id="rp-user" class="input-control" autocomplete="off" />
        </div>
        <div class="form-group"><label>บทบาทที่ต้องการรีเซ็ต</label>
          <select id="rp-role" class="input-control" onchange="document.getElementById('rp-pin').value = this.value === 'CHECKER' ? '222222' : '111111'">
            <option value="MAKER">เจ้าหน้าที่รายงานผล (MAKER → รหัสเริ่มต้น 111111)</option>
            <option value="CHECKER">ผอ./หัวหน้าหน่วยงาน (CHECKER → รหัสเริ่มต้น 222222)</option>
            ${isProvinceMode ? '' : '<option value="REVIEWER">หน่วยกำกับติดตาม (REVIEWER)</option>'}
            ${isProvinceMode ? '' : '<option value="PSDG">เจ้าหน้าที่ กพร. (OPDC)</option>'}
            ${isProvinceMode ? '' : '<option value="EXECUTIVE">ผู้บริหาร (EXECUTIVE)</option>'}
          </select>
        </div>
        <div class="form-group">
          <label>รหัส PIN ชั่วคราว (6 หลัก — ผู้ใช้จะถูกบังคับเปลี่ยนเมื่อเข้าระบบ)</label>
          <input id="rp-pin" class="input-control" inputmode="numeric" autocomplete="one-time-code" value="111111" maxlength="6" />
        </div>
        <button type="submit" class="btn btn-primary btn-full">ยืนยันรีเซ็ตรหัส PIN</button>
      </form>
    `;
    this.openModal(isProvinceMode ? 'รีเซ็ตรหัส PIN อำเภอในสังกัด' : 'รีเซ็ตรหัส PIN หน่วยงาน', html);
    document.getElementById('reset-pin-form').addEventListener('submit', async e => {
      e.preventDefault();
      const targetUser = document.getElementById('rp-user').value.trim();
      const newPin = document.getElementById('rp-pin').value.trim();
      if (!targetUser) return this.toast('⚠️ กรุณากรอกรหัสหน่วยงานที่ต้องการรีเซ็ตครับ');
      if (!/^\d{6}$/.test(newPin)) return this.toast('⚠️ รหัส PIN ชั่วคราวต้องเป็นตัวเลข 6 หลักเท่านั้นครับ');

      this.setLoading(true, 'กำลังรีเซ็ตรหัส PIN...');
      const res = await ApiClient.request('adminResetPin', {
        username: targetUser,
        role: document.getElementById('rp-role').value,
        new_pin: newPin
      });
      this.setLoading(false);
      if (res.ok) { this.closeModal(); this.toast('✅ ' + res.message); }
      else this.toast('❌ ' + res.error);
    });
  },

  openChangePinModal(isForced = false) {
    const html = `
      <form id="change-pin-form" novalidate autocomplete="off">
        ${isForced ? '<p style="color:var(--amber); font-weight:600; margin-top:0;">กรุณาตั้งรหัส PIN 6 หลักใหม่เพื่อความปลอดภัยก่อนเริ่มใช้งานระบบ (ห้ามใช้ 111111, 222222 หรือเลขซ้ำกับอีกบัญชีในหน่วยงานเดียวกัน)</p>' : ''}
        <div class="form-group">
          <label>รหัส PIN ใหม่ (ตัวเลข 6 หลัก)</label>
          <input id="cp-new" type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="6" class="input-control" placeholder="กรอกตัวเลข 6 หลัก" />
        </div>
        <div class="form-group">
          <label>ยืนยันรหัส PIN ใหม่อีกครั้ง</label>
          <input id="cp-confirm" type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="6" class="input-control" placeholder="กรอกให้ตรงกันอีกครั้ง" />
        </div>
        <button type="submit" class="btn btn-primary btn-full">บันทึกรหัส PIN ใหม่</button>
      </form>
    `;
    this.openModal(isForced ? 'ตั้งรหัส PIN ใหม่ (เข้าใช้งานครั้งแรก)' : 'เปลี่ยนรหัส PIN 6 หลัก', html);
    const closeBtn = document.querySelector('#modal-root .modal-header button');
    if (closeBtn) closeBtn.classList.toggle('hidden', isForced);

    document.getElementById('change-pin-form').addEventListener('submit', async e => {
      e.preventDefault();
      const p1 = document.getElementById('cp-new').value.trim();
      const p2 = document.getElementById('cp-confirm').value.trim();
      if (!/^\d{6}$/.test(p1)) return this.toast('⚠️ กรุณากรอกรหัส PIN ใหม่เป็นตัวเลข 6 หลักเท่านั้นครับ');
      if (p1 !== p2) return this.toast('⚠️ รหัส PIN ทั้ง 2 ช่องไม่ตรงกัน กรุณากรอกใหม่ครับ');

      this.setLoading(true, 'กำลังบันทึกรหัส PIN ใหม่...');
      const res = await ApiClient.request('changePin', { new_pin: p1 });
      this.setLoading(false);
      if (res.ok) {
        if (closeBtn) closeBtn.classList.remove('hidden');
        this.closeModal();
        this.toast('✅ ' + res.message);
      } else {
        this.toast('❌ ' + res.error);
      }
    });
  },

  async forceQueue() {
    this.setLoading(true, 'กำลังประมวลผลคิว...');
    const res = await ApiClient.request('forceProcessQueue', {});
    this.setLoading(false);
    this.toast(res.ok ? `✅ ประมวลผลคิวแล้ว ${res.processed} รายการ` : '❌ ' + res.error);
    this.loadInitData();
  },

  /* ==================== Helper UI ==================== */
  openModal(title, html) {
    const modalBox = document.querySelector('#modal-root > div');
    if (modalBox) modalBox.classList.remove('kb-modal-wide');
    const closeBtn = document.querySelector('#modal-root .modal-header button');
    if (closeBtn) closeBtn.classList.remove('hidden');
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-root').classList.remove('hidden');
  },
  closeModal() { document.getElementById('modal-root').classList.add('hidden'); },
  setLoading(show, text = 'กำลังดำเนินการ...') {
    document.getElementById('loader-text').textContent = text;
    document.getElementById('loader').classList.toggle('hidden', !show);
  },
  toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 4000);
  },

  /* กำหนดคำเรียกปุ่มและข้อความยืนยันตามสายงาน: เห็นชอบ / ยืนยัน / รับรอง */
  getApproveActionInfo(status) {
    const st = String(status || '').trim().toUpperCase();
    if (st === 'WAIT_HEAD') {
      return { btnText: 'เห็นชอบ', verb: 'เห็นชอบ', confirmText: 'ยืนยันการ "เห็นชอบ" รายงานผลรายการนี้ใช่หรือไม่?', title: 'ยืนยันการเห็นชอบ' };
    }
    if (st === 'WAIT_PROVINCE') {
      return { btnText: 'เห็นชอบ', verb: 'เห็นชอบ', confirmText: 'ยืนยันการ "เห็นชอบ" รายงานผลจากอำเภอรายการนี้ใช่หรือไม่?', title: 'ยืนยันการเห็นชอบ (ระดับจังหวัด)' };
    }
    if (st === 'WAIT_REVIEWER') {
      return { btnText: 'ยืนยันข้อมูล', verb: 'ยืนยัน', confirmText: 'ยืนยันความถูกต้องของข้อมูลรายการนี้เพื่อส่งต่อ กพร. ใช่หรือไม่?', title: 'ยืนยันข้อมูล (หน่วยกำกับฯ)' };
    }
    if (st === 'WAIT_OPDC') {
      return { btnText: 'รับรองผล', verb: 'รับรอง', confirmText: 'ยืนยันการ "รับรองผล" การดำเนินงานรายการนี้ใช่หรือไม่?', title: 'ยืนยันการรับรองผล (กพร.)' };
    }
    return { btnText: 'เห็นชอบ', verb: 'เห็นชอบ', confirmText: 'ยืนยันการดำเนินการรายการนี้ใช่หรือไม่?', title: 'ยืนยันการพิจารณา' };
  },

  /* แปลรหัสรอบรายงานเป็นภาษาไทยครบทั้ง 3 รอบ (6M / 9M / 12M) */
  getRoundLabel(round, full = false) {
    const r = String(round || '9M').trim().toUpperCase();
    if (full) {
      if (r === '6M') return 'รอบ 6 เดือน (1 ต.ค. - 31 มี.ค.)';
      if (r === '12M') return 'รอบ 12 เดือน (1 ต.ค. - 30 ก.ย.)';
      return 'รอบ 9 เดือน (1 ต.ค. - 30 มิ.ย.)';
    }
    if (r === '6M') return 'รอบ 6 เดือน';
    if (r === '12M') return 'รอบ 12 เดือน';
    return 'รอบ 9 เดือน';
  },

  /* ค้นหาข้อมูลรายงานรอบก่อนหน้าของหน่วยงานและตัวชี้วัดนั้น (เช่น 9M เทียบ 6M, 12M เทียบ 9M/6M) */
  getPrevSubmission(orgId, kpiId) {
    const oid = String(orgId || '').trim();
    const kid = String(kpiId || '').trim();
    return (this.state.prevSubmissions || []).find(
      s => String(s.org_id || '').trim() === oid && String(s.kpi_id || '').trim() === kid
    ) || null;
  },

  /* พจนานุกรมแปลรหัสระดับหน่วยงานเป็นภาษาไทย (หลังบ้านยังเก็บรหัสอังกฤษเหมือนเดิม) */
  getOrgLevelLabel(level) {
    const map = {
      CENTRAL: 'ส่วนกลาง',
      REGION: 'ภาค',
      PROVINCE: 'จังหวัด',
      DISTRICT: 'อำเภอ',
      OPDC: 'กพร. (ส่วนกลาง)'
    };
    const key = String(level || '').trim().toUpperCase();
    return map[key] || (key || '-');
  },

  /* แปลรายการผู้รายงานหลายระดับ เช่น "PROVINCE,REGION,CENTRAL" → "จังหวัด, ภาค, ส่วนกลาง" */
  formatScopeThai(scopeStr) {
    if (!scopeStr) return '-';
    return String(scopeStr)
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)
      .map(s => this.getOrgLevelLabel(s))
      .join(', ');
  },

  /* ==================== 4.5 ระบบติดตามสถานะคิวส่งข้อมูล (GitHub Actions Style) ==================== */
  isKpiPending(kpiId) {
    return (this.state.queueItems || []).some(
      q => q.status === 'PENDING' && q.action_type === 'SUBMIT_KPI' && String(q.kpi_id) === String(kpiId)
    );
  },

  isSubPending(subId) {
    return (this.state.queueItems || []).some(
      q => q.status === 'PENDING' && q.action_type === 'UPDATE_STATUS' && String(q.sub_id) === String(subId)
    );
  },

  trackQueuedAction(item) {
    const newItem = {
      queue_id: item.queue_id || ('Q_LOCAL_' + Date.now()),
      created_at: 'เมื่อสักครู่',
      action_type: item.action_type || '',
      status: 'PENDING',
      processed_at: '',
      error_message: '',
      kpi_id: item.kpi_id || '',
      sub_id: item.sub_id || '',
      decision: item.decision || '',
      label: item.label || 'ส่งข้อมูลเข้าคิว'
    };
    this.state.queueItems = [newItem, ...(this.state.queueItems || []).filter(q => q.queue_id !== newItem.queue_id)];
    this.buildNavTabs(this.state.user.role, true);
    this.startQueuePolling();
  },

  startQueuePolling() {
    if (this.state._queueTimer) return;
    this.state._queueTimer = setInterval(() => this.refreshQueueStatus(true), 15000);
  },

  stopQueuePolling() {
    if (this.state._queueTimer) {
      clearInterval(this.state._queueTimer);
      this.state._queueTimer = null;
    }
  },

  async refreshQueueStatus(silent = false) {
    if (!sessionStorage.getItem('dole_kpi_token')) return this.stopQueuePolling();
    if (!silent) this.setLoading(true, 'กำลังตรวจสอบสถานะคิว...');
    const res = await ApiClient.request('getMyQueueStatus', {});
    if (!silent) this.setLoading(false);
    if (!res.ok) return;

    const prevPendingIds = new Set(
      (this.state.queueItems || []).filter(q => q.status === 'PENDING').map(q => q.queue_id)
    );
    const serverItems = res.items || [];
    this.state.queueItems = serverItems;

    let newlyDone = 0;
    let newlyErr = 0;
    serverItems.forEach(item => {
      if (!prevPendingIds.has(item.queue_id)) return;
      if (item.status === 'DONE') newlyDone++;
      if (item.status === 'ERROR') newlyErr++;
    });

    const stillPending = serverItems.some(q => q.status === 'PENDING');
    if (stillPending) this.startQueuePolling();
    else this.stopQueuePolling();

    this.buildNavTabs(this.state.user.role, true, true);
    if (this.state.activeTab === 'tab-queue') this.renderQueueTab();
    this.renderNotiBell();

    if (newlyDone > 0) {
      this.toast(`✅ ประมวลผลข้อมูลสำเร็จ ${newlyDone} รายการ`);
      this.loadInitData(true);
    } else if (newlyErr > 0) {
      this.toast(`❌ มีรายการประมวลผลไม่สำเร็จ ${newlyErr} รายการ กรุณาดูรายละเอียดที่ "สถานะการส่งข้อมูล"`);
    }
  },

  renderQueueTab() {
    const el = document.getElementById('tab-queue');
    if (!el) return;
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const items = this.state.queueItems || [];
    const nPending = items.filter(x => x.status === 'PENDING').length;
    const nDone = items.filter(x => x.status === 'DONE').length;
    const nErr = items.filter(x => x.status === 'ERROR').length;
    const isAdmin = (this.state.user || {}).role === 'ADMIN';

    const listHtml = items.length ? items.map(q => {
      const stIcon = q.status === 'DONE'
        ? '<span class="q-ico q-ico-done">✓</span>'
        : (q.status === 'ERROR'
          ? '<span class="q-ico q-ico-err">✕</span>'
          : '<span class="q-ico q-ico-pend"></span>');
      const stBadge = q.status === 'DONE'
        ? '<span class="badge badge-green">บันทึกสำเร็จ</span>'
        : (q.status === 'ERROR'
          ? '<span class="badge badge-red">ไม่สำเร็จ</span>'
          : '<span class="badge badge-amber">กำลังประมวลผล...</span>');
      return `
        <div class="q-row">
          <div class="q-row-left">
            ${stIcon}
            <div>
              <div style="font-weight:700; color:var(--navy);">${esc(q.label)}</div>
              <div style="font-size:12px; color:var(--muted); margin-top:2px;">
                เลขคิว: <code>${esc(q.queue_id)}</code> | ส่งเมื่อ: ${esc(q.created_at || '-')}
                ${q.processed_at ? ` | เสร็จเมื่อ: ${esc(q.processed_at)}` : ''}
              </div>
              ${q.error_message ? `<div style="font-size:12.5px; color:#DC2626; background:#FEF2F2; border:1px solid #FECACA; border-radius:6px; padding:6px 8px; margin-top:6px;">สาเหตุ: ${esc(q.error_message)}</div>` : ''}
            </div>
          </div>
          <div style="flex-shrink:0;">${stBadge}</div>
        </div>
      `;
    }).join('') : `
      <div style="text-align:center; padding:36px; color:var(--muted);">
        ยังไม่มีประวัติการส่งข้อมูลในรอบนี้ครับ เมื่อกดบันทึกหรืออนุมัติรายการ สถานะจะมาแสดงที่นี่ทันที
      </div>
    `;

    el.innerHTML = `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <div>
            <h3 style="margin:0 0 4px 0; color:var(--navy);">⚡ สถานะการส่งและประมวลผลข้อมูล</h3>
            <small style="color:var(--muted);">ระบบจะตรวจสอบสถานะให้อัตโนมัติทุก 15 วินาทีเมื่อมีคิวค้าง และรีเฟรชหน้าจอให้ทันทีเมื่อเสร็จ</small>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" onclick="App.refreshQueueStatus(false)">🔄 เช็กสถานะเดี๋ยวนี้</button>
            ${isAdmin && nPending > 0 ? `<button type="button" class="btn btn-primary btn-sm" onclick="App.forceQueue()">⚡ ประมวลผลคิวทันที</button>` : ''}
          </div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
          <span class="badge badge-amber">⏳ กำลังประมวลผล: ${nPending}</span>
          <span class="badge badge-green">✅ สำเร็จแล้ว: ${nDone}</span>
          ${nErr > 0 ? `<span class="badge badge-red">❌ ไม่สำเร็จ: ${nErr}</span>` : ''}
        </div>
        <div class="q-list">${listHtml}</div>
      </div>
    `;
  },

  /* ==================== 4.8 ระบบกระดิ่งแจ้งเตือนตามสายงาน (Quota-Safe) ==================== */
  getNotiItems() {
    const u = this.state.user;
    if (!u) return [];
    const role = u.role;
    const myOrgId = String(u.org_id || '').trim();
    const myOrgLevel = String(u.org_level || '').trim().toUpperCase();
    const items = [];

    const kpiPool = [
      ...(this.state.kpis || []),
      ...(this.state.reviewerKpis || []),
      ...(this.state.allKpis || [])
    ];
    const getKpiName = id => {
      const k = kpiPool.find(x => String(x.kpi_id) === String(id));
      return k ? `${k.kpi_id}: ${k.kpi_name}` : String(id || '');
    };
    const getOrgName = (sub) => {
      if (sub.org_name) return sub.org_name;
      const oid = String(sub.org_id || '').trim();
      if (oid === myOrgId) return u.org_name || oid;
      const child = (this.state.childOrgs || []).find(o => String(o.org_id || '').trim() === oid);
      return (child && child.org_name) || oid;
    };

    // 1. งานถูกตีกลับให้แก้ไข (สีแดง) — แจ้ง MAKER และ CHECKER ของหน่วยงานตัวเอง
    if (['MAKER', 'CHECKER'].includes(role)) {
      (this.state.submissions || []).forEach(s => {
        if (String(s.org_id || '').trim() !== myOrgId) return;
        if (!['RETURNED_TO_MAKER', 'RETURNED_TO_UNIT'].includes(s.status)) return;
        items.push({
          type: 'RETURNED',
          icon: '🔴',
          title: `ส่งกลับแก้ไข: ${s.kpi_id}`,
          desc: s.reviewer_remark ? `เหตุผล: ${s.reviewer_remark}` : getKpiName(s.kpi_id),
          time: s.updated_at || '',
          action: role === 'MAKER' ? 'REPORT' : 'DETAIL',
          targetId: role === 'MAKER' ? s.kpi_id : s.sub_id,
          tabId: role === 'MAKER' ? 'tab-report' : 'tab-dashboard'
        });
      });
    }

    // 2. รายงานรอ ผอ. เห็นชอบ (สีส้ม) — เฉพาะ CHECKER ของหน่วยงานตัวเอง
    if (role === 'CHECKER') {
      (this.state.submissions || []).forEach(s => {
        if (String(s.org_id || '').trim() !== myOrgId || s.status !== 'WAIT_HEAD') return;
        items.push({
          type: 'INCOMING',
          icon: '🟠',
          title: `รอ ผอ. เห็นชอบ: ${s.kpi_id}`,
          desc: `ผู้รายงาน: ${s.maker_name || '-'} (${s.result_value ?? '-'})`,
          time: s.maker_time || s.updated_at || '',
          action: 'DETAIL',
          targetId: s.sub_id,
          tabId: 'tab-approve'
        });
      });
    }

    // 3. รายงานจากอำเภอ/สถานศึกษาส่งมารอจังหวัดตรวจ (สีส้ม)
    if (myOrgLevel === 'PROVINCE') {
      (this.state.submissions || []).forEach(s => {
        if (s.status !== 'WAIT_PROVINCE' || String(s.org_id || '').trim() === myOrgId) return;
        items.push({
          type: 'INCOMING',
          icon: '🟠',
          title: `รอจังหวัดเห็นชอบ ${s.kpi_id}`,
          desc: `${getOrgName(s)} (ผล: ${s.result_value ?? '-'})`,
          time: s.checker_time || s.updated_at || '',
          action: 'DETAIL',
          targetId: s.sub_id,
          tabId: 'tab-rollup'
        });
      });
    }

    // 4. รายงานรอหน่วยกำกับติดตามตรวจสอบ (Auto-Reviewer / REVIEWER)
    if (role === 'REVIEWER' || (['MAKER', 'CHECKER'].includes(role) && (this.state.reviewerKpis || []).length > 0)) {
      const revPool = role === 'REVIEWER' ? (this.state.submissions || []) : (this.state.reviewerSubmissions || []);
      revPool.forEach(s => {
        if (s.status !== 'WAIT_REVIEWER') return;
        items.push({
          type: 'INCOMING',
          icon: '🛡️',
          title: `รอหน่วยกำกับฯ ยืนยัน: ${s.kpi_id}`,
          desc: `${getOrgName(s)} (ผล: ${s.result_value ?? '-'})`,
          time: s.checker_time || s.updated_at || '',
          action: 'DETAIL',
          targetId: s.sub_id,
          tabId: role === 'REVIEWER' ? 'tab-approve' : 'tab-reviewer'
        });
      });
    }

    // 5. รายงานรอ กพร. ตรวจรับรองขั้นสุดท้าย (PSDG / ADMIN)
    if (['PSDG', 'ADMIN'].includes(role)) {
      (this.state.submissions || []).forEach(s => {
        if (s.status !== 'WAIT_OPDC') return;
        items.push({
          type: 'INCOMING',
          icon: '🟠',
          title: `รอ กพร. รับรอง: ${s.kpi_id}`,
          desc: `${getOrgName(s)} (ผล: ${s.result_value ?? '-'})`,
          time: s.reviewer_time || s.updated_at || '',
          action: 'DETAIL',
          targetId: s.sub_id,
          tabId: 'tab-approve'
        });
      });
    }

    // 6. แจ้งเตือนหากมีคิวส่งข้อมูลผิดพลาด (ERROR)
    if (role !== 'EXECUTIVE') {
      (this.state.queueItems || []).filter(q => q.status === 'ERROR').slice(0, 5).forEach(q => {
        items.push({
          type: 'RETURNED',
          icon: '⚠️',
          title: `ส่งข้อมูลไม่สำเร็จ: ${q.label}`,
          desc: q.error_message || 'กรุณาตรวจสอบรายละเอียดในหน้าสถานะการส่งข้อมูล',
          time: q.processed_at || q.created_at || '',
          action: 'QUEUE',
          targetId: q.queue_id,
          tabId: 'tab-queue'
        });
      });
    }

    return items;
  },

  renderNotiBell() {
    const badge = document.getElementById('noti-badge');
    const panel = document.getElementById('noti-panel');
    if (!badge || !panel) return;

    const items = this.getNotiItems();
    const count = items.length;

    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }

    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const bodyHtml = count ? items.map(it => `
      <div class="noti-item ${it.type === 'RETURNED' ? 'noti-item-red' : 'noti-item-amber'}" onclick="App.openNotiItem('${esc(it.action)}', '${esc(it.targetId)}', '${esc(it.tabId)}')">
        <div class="noti-item-ico">${it.icon}</div>
        <div class="noti-item-body">
          <div class="noti-item-title">${esc(it.title)}</div>
          <div class="noti-item-desc">${esc(it.desc)}</div>
          ${it.time ? `<div class="noti-item-time">${esc(it.time)}</div>` : ''}
        </div>
      </div>
    `).join('') : `
      <div class="noti-empty">
        <div style="font-size:24px; margin-bottom:4px;">✅</div>
        <div>ไม่มีรายการค้างรอตรวจสอบหรือตีกลับในขณะนี้ครับ</div>
      </div>
    `;

    panel.innerHTML = `
      <div class="noti-panel-head">
        <strong>🔔 การแจ้งเตือน (${count})</strong>
        <button type="button" class="noti-refresh-link" onclick="App.loadInitData()">รีเฟรช</button>
      </div>
      <div class="noti-panel-list">${bodyHtml}</div>
    `;
  },

  toggleNotiPanel(e) {
    if (e) e.stopPropagation();
    const panel = document.getElementById('noti-panel');
    if (!panel) return;
    this.renderNotiBell();
    panel.classList.toggle('hidden');
  },

  openNotiItem(action, targetId, tabId) {
    const panel = document.getElementById('noti-panel');
    if (panel) panel.classList.add('hidden');
    if (tabId) this.switchTab(tabId);
    if (action === 'REPORT' && targetId) {
      this.openReportModal(targetId);
    } else if (action === 'DETAIL' && targetId) {
      this.openSubmissionDetailModal(targetId);
    }
  },

  /* ==================== 5. หน้าอัปเดตข้อมูลหน่วยงาน (ผอ. & จนท.รายงาน) ==================== */
  renderOrgProfileTab() {
    const el = document.getElementById('tab-org-profile');
    if (!el) return;
    const u = this.state.user || {};
    const c = this.state.orgContacts || {};
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    el.innerHTML = `
      <div class="card" style="max-width:780px; margin:0 auto;">
        <h3 style="margin-top:0; color:var(--navy);">🏢 ข้อมูลผู้รับผิดชอบหน่วยงาน</h3>
        <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:12px 14px; margin-bottom:16px; font-size:14px;">
          <div><strong>หน่วยงาน:</strong> ${esc(u.org_name || '-')}</div>
          <div style="color:var(--muted); margin-top:2px;">รหัสหน่วยงาน: <strong>${esc(u.org_id || '-')}</strong> | ระดับ: <strong>${esc(this.getOrgLevelLabel(u.org_level))}</strong></div>
        </div>
        <form id="org-contacts-form" novalidate>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:16px;">
            <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; padding:14px;">
              <div style="font-weight:700; color:var(--navy); margin-bottom:10px;">👤 ผู้อำนวยการ / หัวหน้าหน่วยงาน</div>
              <div class="form-group">
                <label>ชื่อ-นามสกุล (รวมคำนำหน้า)</label>
                <input id="oc-checker-name" class="input-control" value="${esc(c.checker_name)}" placeholder="เช่น นายสมชาย ใจดี" />
              </div>
              <div class="form-group">
                <label>ตำแหน่ง</label>
                <input id="oc-checker-pos" class="input-control" value="${esc(c.checker_position)}" placeholder="เช่น ผู้อำนวยการ สกร.ระดับอำเภอ..." />
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label>เบอร์โทรศัพท์ติดต่อ</label>
                <input id="oc-checker-phone" type="tel" class="input-control" value="${esc(c.checker_phone)}" placeholder="เช่น 081-234-5678" />
              </div>
            </div>

            <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:10px; padding:14px;">
              <div style="font-weight:700; color:var(--navy); margin-bottom:10px;">📝 เจ้าหน้าที่ผู้รายงานผลตัวชี้วัด</div>
              <div class="form-group">
                <label>ชื่อ-นามสกุล (รวมคำนำหน้า)</label>
                <input id="oc-maker-name" class="input-control" value="${esc(c.maker_name)}" placeholder="เช่น นางสาวสมหญิง รักเรียน" />
              </div>
              <div class="form-group">
                <label>ตำแหน่ง</label>
                <input id="oc-maker-pos" class="input-control" value="${esc(c.maker_position)}" placeholder="เช่น นักวิชาการศึกษา" />
              </div>
              <div class="form-group" style="margin-bottom:0;">
                <label>เบอร์โทรศัพท์ติดต่อ</label>
                <input id="oc-maker-phone" type="tel" class="input-control" value="${esc(c.maker_phone)}" placeholder="เช่น 089-876-5432" />
              </div>
            </div>
          </div>

          <div style="margin-top:16px; text-align:right;">
            <button type="submit" class="btn btn-primary">💾 บันทึกข้อมูลหน่วยงาน</button>
          </div>
        </form>
      </div>
    `;

    document.getElementById('org-contacts-form').addEventListener('submit', async e => {
      e.preventDefault();
      const payload = {
        checker_name: document.getElementById('oc-checker-name').value.trim(),
        checker_position: document.getElementById('oc-checker-pos').value.trim(),
        checker_phone: document.getElementById('oc-checker-phone').value.trim(),
        maker_name: document.getElementById('oc-maker-name').value.trim(),
        maker_position: document.getElementById('oc-maker-pos').value.trim(),
        maker_phone: document.getElementById('oc-maker-phone').value.trim()
      };
      if (!payload.checker_name || !payload.maker_name) {
        return this.toast('⚠️ กรุณากรอกชื่อ-นามสกุลของทั้ง ผอ. และเจ้าหน้าที่ผู้รายงานให้ครบถ้วนครับ');
      }
      this.setLoading(true, 'กำลังบันทึกข้อมูลหน่วยงาน...');
      const res = await ApiClient.request('saveOrgContacts', payload);
      this.setLoading(false);
      if (res.ok) {
        this.toast('✅ ' + res.message);
        this.loadInitData();
      } else {
        this.toast('❌ ' + res.error);
      }
    });
  },

  /* กล่องยืนยันของระบบเอง (แทน window.confirm) */
  confirmDialog(message, title = 'ยืนยันการดำเนินการ') {
    return new Promise(resolve => {
      const root = document.getElementById('dialog-root');
      const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      document.getElementById('dialog-title').textContent = title;
      document.getElementById('dialog-body').innerHTML = `
        <p style="margin:0 0 18px 0; font-size:14.5px; line-height:1.6; color:#1E293B;">${esc(message)}</p>
        <div style="display:flex; justify-content:flex-end; gap:8px;">
          <button type="button" id="dlg-cancel" class="btn btn-outline">ยกเลิก</button>
          <button type="button" id="dlg-ok" class="btn btn-primary">ยืนยัน</button>
        </div>
      `;
      root.classList.remove('hidden');
      const done = val => { root.classList.add('hidden'); resolve(val); };
      document.getElementById('dlg-cancel').onclick = () => done(false);
      document.getElementById('dlg-ok').onclick = () => done(true);
    });
  },

  /* กล่องรับข้อความของระบบเอง (แทน window.prompt) */
  promptDialog(message, title = 'ระบุข้อมูลเพิ่มเติม', placeholder = '') {
    return new Promise(resolve => {
      const root = document.getElementById('dialog-root');
      const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      document.getElementById('dialog-title').textContent = title;
      document.getElementById('dialog-body').innerHTML = `
        <div class="form-group">
          <label style="font-weight:600;">${esc(message)}</label>
          <textarea id="dlg-input" rows="3" class="input-control" placeholder="${esc(placeholder)}"></textarea>
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px;">
          <button type="button" id="dlg-cancel" class="btn btn-outline">ยกเลิก</button>
          <button type="button" id="dlg-ok" class="btn btn-primary">ยืนยัน</button>
        </div>
      `;
      root.classList.remove('hidden');
      const inp = document.getElementById('dlg-input');
      inp.focus();
      const done = val => { root.classList.add('hidden'); resolve(val); };
      document.getElementById('dlg-cancel').onclick = () => done(null);
      document.getElementById('dlg-ok').onclick = () => done(inp.value);
    });
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());
