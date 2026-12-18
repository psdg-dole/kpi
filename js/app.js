const App = {
  state: {
    user: null,
    org: null,
    config: {},
    fiscalYear: 2569,
    reportRound: '9M',
    kpis: [],
    submissions: [],
    childOrgs: [],
    dashboard: [],
    activeTab: ''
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
  },

  async handleLogin(e) {
    e.preventDefault();
    const username = document.getElementById('login-user').value.trim();
    const pin = document.getElementById('login-pin').value.trim();
    const errEl = document.getElementById('login-error');
    errEl.textContent = '';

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
      ADMIN: 'แอดมิน กพร.',
      EXECUTIVE: 'ผู้บริหาร'
    };

    document.getElementById('hdr-org-name').textContent = u.org_name || APP_CONFIG.ORG_HEADER;
    document.getElementById('hdr-user-badge').textContent = `${u.full_name} (${roleLabel[u.role] || u.role})`;
    this.buildNavTabs(u.role);
  },

  buildNavTabs(role) {
    const tabs = [];
    if (role === 'MAKER') tabs.push({ id: 'tab-report', label: 'รายงานผลตัวชี้วัด' });
    if (['CHECKER', 'REVIEWER', 'ADMIN'].includes(role)) {
      tabs.push({ id: 'tab-approve', label: role === 'CHECKER' ? 'รอ ผอ. เห็นชอบ' : 'ตรวจรับรองรายงาน' });
    }
    if (['EXECUTIVE', 'ADMIN', 'CHECKER', 'MAKER'].includes(role)) {
      tabs.push({ id: 'tab-dashboard', label: 'ภาพรวม Dashboard' });
    }
    if (this.state.user.org_level === 'PROVINCE') {
      tabs.push({ id: 'tab-rollup', label: 'รวมยอดระดับอำเภอ' });
    }
    if (['MAKER', 'CHECKER'].includes(role)) {
      tabs.push({ id: 'tab-risk', label: 'ความเสี่ยง (ส่วนที่ 4)' });
    }
    if (role === 'ADMIN') tabs.push({ id: 'tab-admin', label: 'จัดการระบบ (Admin)' });

    const nav = document.getElementById('nav-tabs');
    nav.innerHTML = tabs.map((t, i) =>
      `<button class="nav-tab ${i === 0 ? 'active' : ''}" data-tab="${t.id}" onclick="App.switchTab('${t.id}')">${t.label}</button>`
    ).join('');

    if (tabs.length) this.switchTab(tabs[0].id);
  },

  switchTab(tabId) {
    this.state.activeTab = tabId;
    document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('hidden', p.id !== tabId));
    this.renderActiveTab();
  },

  async loadInitData() {
    this.setLoading(true, 'กำลังโหลดข้อมูลตัวชี้วัด...');
    const res = await ApiClient.request('getInitData', {});
    this.setLoading(false);

    if (!res.ok) return this.toast(res.error || 'โหลดข้อมูลไม่สำเร็จ');

    this.state.config = res.config || {};
    this.state.fiscalYear = res.fiscal_year;
    this.state.reportRound = res.report_round;
    this.state.kpis = res.kpis || [];
    this.state.submissions = res.submissions || [];
    this.state.risks = res.risks || [];
    this.state.childOrgs = res.child_orgs || [];
    this.state.dashboard = res.dashboard || [];

    const roundText = res.report_round === '12M' ? 'รอบ 12 เดือน' : 'รอบ 9 เดือน';
    document.getElementById('hdr-round-info').textContent = `ปีงบประมาณ ${res.fiscal_year} | ${roundText}`;
    this.renderActiveTab();
  },

  renderActiveTab() {
    if (this.state.activeTab === 'tab-report') this.renderReportTab();
    if (this.state.activeTab === 'tab-approve') this.renderApproveTab();
    if (this.state.activeTab === 'tab-dashboard') this.renderDashboardTab();
    if (this.state.activeTab === 'tab-admin') this.renderAdminTab();
    if (this.state.activeTab === 'tab-rollup') Phase4.renderProvinceRollupTab();
    if (this.state.activeTab === 'tab-risk') Phase4.renderRiskTab();
  },

  /* ==================== 1. หน้าจอรายงานผล (MAKER) ==================== */
  renderReportTab() {
    const el = document.getElementById('tab-report');
    const myOrgId = this.state.user.org_id;

    if (!this.state.kpis.length) {
      el.innerHTML = '<div class="kpi-card">ไม่พบตัวชี้วัดที่เปิดให้หน่วยงานระดับนี้รายงาน</div>';
      return;
    }

    const cards = this.state.kpis.map(kpi => {
      const sub = this.state.submissions.find(s => s.org_id === myOrgId && s.kpi_id === kpi.kpi_id);
      const st = KpiEngine.getStatusBadge(sub ? sub.status : '');
      const locked = sub && !['DRAFT', 'RETURNED_TO_MAKER', 'RETURNED_TO_UNIT'].includes(sub.status);

      return `
        <div class="kpi-card">
          <div>
            <div class="kpi-meta">
              <strong>${kpi.kpi_id} (${kpi.kpi_type === 'MONITOR' ? 'ติดตามผล' : 'น้ำหนัก ' + kpi.weight + '%'})</strong>
              <span class="badge ${st.cls}">${st.text}</span>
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
          <button class="btn ${locked ? 'btn-outline' : 'btn-primary'} btn-full" onclick="App.openReportModal('${kpi.kpi_id}')">
            ${locked ? 'ดูรายละเอียดที่ส่งแล้ว' : (sub ? 'แก้ไข / ส่งรายงาน' : 'บันทึกรายงานผล')}
          </button>
        </div>
      `;
    }).join('');

    el.innerHTML = `<div class="grid-cards">${cards}</div>`;
  },

  openReportModal(kpiId) {
    const kpi = this.state.kpis.find(k => k.kpi_id === kpiId);
    const sub = this.state.submissions.find(s => s.org_id === this.state.user.org_id && s.kpi_id === kpiId);
    const prevInputs = sub && sub.inputs_json ? JSON.parse(sub.inputs_json) : {};
    const fields = JSON.parse(kpi.input_config_json || '[]');
    const locked = sub && !['DRAFT', 'RETURNED_TO_MAKER', 'RETURNED_TO_UNIT'].includes(sub.status);

    const fieldsHtml = fields.map(f => {
      if (f.round === '12M' && this.state.reportRound === '9M') return '';
      const val = prevInputs[f.key] ?? '';
      if (f.type === 'milestone_5') {
        return `
          <div class="form-group">
            <label>${f.label}</label>
            <select class="input-control kpi-input" data-key="${f.key}" ${locked ? 'disabled' : ''}>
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
        return `<div class="form-group"><label>${f.label}</label><textarea rows="3" class="input-control kpi-input" data-key="${f.key}" ${locked ? 'disabled' : ''}>${val}</textarea></div>`;
      }
      return `<div class="form-group"><label>${f.label}</label><input type="${f.type === 'number' ? 'number' : 'text'}" step="any" class="input-control kpi-input" data-key="${f.key}" value="${val}" ${locked ? 'disabled' : ''} /></div>`;
    }).join('');

    const html = `
      <form id="kpi-submit-form">
        <p style="margin-top:0; font-weight:600;">${kpi.kpi_name}</p>
        ${fieldsHtml}
        <div class="score-box" id="live-preview-box">
          <div><small>ผลคำนวณอัตโนมัติ</small><div id="live-res" style="font-weight:700; font-size:20px;">0</div></div>
          <div style="text-align:right;"><small>คะแนนดิบ / ถ่วงน้ำหนัก</small><div id="live-score" style="font-weight:700; color:var(--navy);">0 / 0</div></div>
        </div>
        <div class="form-group">
          <label>ลิงก์หลักฐานอ้างอิง (Google Drive / URL)</label>
          <input type="url" id="inp-ev-url" class="input-control" value="${sub ? (sub.evidence_url || '') : ''}" placeholder="https://drive.google.com/..." ${locked ? 'disabled' : ''} />
        </div>
        ${(!locked && kpi.allow_file_upload) ? `
          <div class="form-group">
            <label>หรืออัปโหลดไฟล์ PDF/รูปภาพ (ไม่เกิน ${this.state.config.max_file_size_mb || 5} MB)</label>
            <input type="file" id="inp-ev-file" class="input-control" accept=".pdf,image/*" onchange="App.uploadFile('${kpi.kpi_id}')" />
            <small id="upload-status" style="color:var(--blue);"></small>
          </div>` : ''}
        <input type="hidden" id="inp-ev-name" value="${sub ? (sub.evidence_file_name || '') : ''}" />
        ${!locked ? `
          <div style="display:flex; gap:10px; margin-top:16px;">
            <button type="button" class="btn btn-outline btn-full" onclick="App.submitKpi('${kpi.kpi_id}', true)">บันทึกร่าง</button>
            <button type="button" class="btn btn-primary btn-full" onclick="App.submitKpi('${kpi.kpi_id}', false)">ส่งเสนอ ผอ. เห็นชอบ</button>
          </div>` : ''}
      </form>
    `;

    this.openModal(`รายงานผล: ${kpi.kpi_id}`, html);

    const updateLive = () => {
      const inputs = {};
      document.querySelectorAll('.kpi-input').forEach(el => inputs[el.dataset.key] = el.value);
      const formula = this.state.reportRound === '12M' ? kpi.formula_12m : kpi.formula_9m;
      const resVal = KpiEngine.evaluateFormula(formula, inputs);
      const sc = KpiEngine.calculateScore(resVal, kpi);
      document.getElementById('live-res').textContent = `${resVal} ${kpi.unit_label}`;
      document.getElementById('live-score').textContent = `${sc.rawScore} / ${sc.weightedScore} (${sc.levelText})`;
    };
    document.querySelectorAll('.kpi-input').forEach(el => el.addEventListener('input', updateLive));
    updateLive();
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
        fiscal_year: this.state.fiscalYear, kpi_id: kpiId,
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
    const inputs = {};
    document.querySelectorAll('.kpi-input').forEach(el => inputs[el.dataset.key] = el.value);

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
      this.toast(`✅ ${res.message} (เลขคิว: ${res.queue_id})`);
    } else {
      this.toast('❌ ' + (res.error || 'ส่งข้อมูลไม่สำเร็จ'));
    }
  },

  /* ==================== 2. หน้าจอ ผอ. เห็นชอบ / ตรวจรับรอง ==================== */
  renderApproveTab() {
    const el = document.getElementById('tab-approve');
    const role = this.state.user.role;
    const targetStatus = role === 'CHECKER' ? 'WAIT_HEAD' : (role === 'REVIEWER' ? 'WAIT_REVIEWER' : 'WAIT_OPDC');
    const list = this.state.submissions.filter(s => s.status === targetStatus);

    if (!list.length) {
      el.innerHTML = '<div class="kpi-card" style="text-align:center; padding:40px;">ไม่มีรายการค้างรอตรวจสอบในขณะนี้ครับ</div>';
      return;
    }

    el.innerHTML = `<div class="grid-cards">${list.map(sub => {
      const kpi = this.state.kpis.find(k => k.kpi_id === sub.kpi_id) || {};
      return `
        <div class="kpi-card">
          <div>
            <div class="kpi-meta"><strong>${sub.kpi_id} | ${sub.org_id}</strong><span class="badge badge-amber">รอพิจารณา</span></div>
            <h3>${kpi.kpi_name || sub.kpi_id}</h3>
            <div style="font-size:13px; color:var(--muted);">ผู้รายงาน: ${sub.maker_name || '-'}</div>
            <div class="score-box">
              <div><small>ผลดำเนินงาน</small><div style="font-weight:700; font-size:18px;">${sub.result_value} ${kpi.unit_label || ''}</div></div>
              <div style="text-align:right;"><small>คะแนนถ่วงน้ำหนัก</small><div style="font-weight:700; font-size:18px; color:var(--navy);">${sub.weighted_score}</div></div>
            </div>
            ${sub.evidence_url ? `<a href="${sub.evidence_url}" target="_blank" class="btn btn-outline btn-sm btn-full" style="margin-bottom:10px; text-decoration:none;">เปิดดูหลักฐานอ้างอิง</a>` : ''}
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-danger btn-full" onclick="App.decideSubmission('${sub.sub_id}', 'REJECT')">ส่งกลับแก้ไข</button>
            <button class="btn btn-success btn-full" onclick="App.decideSubmission('${sub.sub_id}', 'APPROVE')">เห็นชอบ / อนุมัติ</button>
          </div>
        </div>
      `;
    }).join('')}</div>`;
  },

  async decideSubmission(subId, decision) {
    let remark = '';
    if (decision === 'REJECT') {
      remark = prompt('กรุณาระบุเหตุผลที่ส่งกลับแก้ไข:');
      if (!remark) return;
    }
    this.setLoading(true, 'กำลังบันทึกผลการพิจารณาเข้าคิว...');
    const res = await ApiClient.request('updateStatus', { sub_id: subId, decision, remark });
    this.setLoading(false);
    if (res.ok) this.toast('✅ บันทึกผลการพิจารณาเข้าคิวเรียบร้อย (อัปเดตภายใน 1 นาที)');
    else this.toast('❌ ' + res.error);
  },

  /* ==================== 3. หน้าจอ Dashboard ผู้บริหาร ==================== */
  renderDashboardTab() {
    const el = document.getElementById('tab-dashboard');
    const rows = this.state.dashboard.length ? this.state.dashboard : this.state.submissions;
    const total = rows.length;
    const certified = rows.filter(r => r.status === 'CERTIFIED').length;
    const pending = rows.filter(r => ['WAIT_HEAD', 'WAIT_PROVINCE', 'WAIT_REVIEWER', 'WAIT_OPDC'].includes(r.status)).length;

    el.innerHTML = `
      <div class="stat-grid">
        <div class="stat-card"><div class="lbl">รายการรายงานทั้งหมด</div><div class="num">${total}</div></div>
        <div class="stat-card"><div class="lbl">รอตรวจ/เห็นชอบ</div><div class="num" style="color:var(--amber);">${pending}</div></div>
        <div class="stat-card"><div class="lbl">กพร. รับรองผลแล้ว</div><div class="num" style="color:var(--green);">${certified}</div></div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>หน่วยงาน</th><th>ตัวชี้วัด</th><th>ผลลัพธ์</th><th>คะแนนดิบ</th><th>ถ่วงน้ำหนัก</th><th>สถานะ</th></tr></thead>
          <tbody>
            ${rows.map(r => {
              const st = KpiEngine.getStatusBadge(r.status);
              return `<tr>
                <td>${r.org_name || r.org_id}</td>
                <td>${r.kpi_id}</td>
                <td>${r.result_value}</td>
                <td>${r.raw_score}</td>
                <td><strong>${r.weighted_score}</strong></td>
                <td><span class="badge ${st.cls}">${st.text}</span></td>
              </tr>`;
            }).join('') || '<tr><td colspan="6" style="text-align:center;">ยังไม่มีข้อมูลรายงานผล</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  },

  /* ==================== 4. หน้าจอ Admin จัดการ KPI รายปี ==================== */
  renderAdminTab() {
    const el = document.getElementById('tab-admin');
    el.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
        <h3 style="margin:0;">จัดการตัวชี้วัดปีงบประมาณ ${this.state.fiscalYear}</h3>
        <div style="display:flex; gap:8px;">
          <button class="btn btn-outline" onclick="App.forceQueue()">ประมวลผลคิวทันที</button>
          <button class="btn btn-primary" onclick="App.openAdminKpiModal()">+ เพิ่มตัวชี้วัดใหม่</button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>รหัส</th><th>ชื่อตัวชี้วัด</th><th>น้ำหนัก</th><th>เกณฑ์ (ต้น/กลาง/สูง)</th><th>ผู้รายงาน</th><th>สูตร (9M)</th></tr></thead>
          <tbody>
            ${this.state.kpis.map(k => `<tr>
              <td><strong>${k.kpi_id}</strong></td>
              <td>${k.kpi_name}</td>
              <td>${k.weight}%</td>
              <td>${k.t1_basic} / ${k.t2_standard} / ${k.t3_high}</td>
              <td>${k.reporter_scope}</td>
              <td><code>${k.formula_9m}</code></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
  },

  openAdminKpiModal() {
    const html = `
      <form id="admin-kpi-form">
        <div class="form-group"><label>รหัสตัวชี้วัด (เช่น KPI-8)</label><input id="ak-id" class="input-control" required /></div>
        <div class="form-group"><label>ชื่อตัวชี้วัด</label><input id="ak-name" class="input-control" required /></div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-group"><label>น้ำหนัก (%)</label><input id="ak-weight" type="number" class="input-control" value="10" required /></div>
          <div class="form-group"><label>หน่วยวัด</label><input id="ak-unit" class="input-control" value="ร้อยละ" required /></div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px;">
          <div class="form-group"><label>เกณฑ์ขั้นต้น</label><input id="ak-t1" type="number" step="any" class="input-control" value="50" required /></div>
          <div class="form-group"><label>ขั้นมาตรฐาน</label><input id="ak-t2" type="number" step="any" class="input-control" value="75" required /></div>
          <div class="form-group"><label>ขั้นสูง</label><input id="ak-t3" type="number" step="any" class="input-control" value="100" required /></div>
        </div>
        <div class="form-group"><label>ระดับผู้รายงาน (คั่นด้วยลูกน้ำ)</label><input id="ak-scope" class="input-control" value="PROVINCE,REGION,CENTRAL" /></div>
        <div class="form-group"><label>สูตรคำนวณ (เช่น (a / b) * 100)</label><input id="ak-formula" class="input-control" value="(a / b) * 100" required /></div>
        <div class="form-group"><label>โครงสร้างช่องกรอก (JSON)</label><textarea id="ak-json" rows="3" class="input-control">[{"key":"a","label":"ผลงาน (ตัวตั้ง)","type":"number"},{"key":"b","label":"เป้าหมาย (ตัวหาร)","type":"number"}]</textarea></div>
        <button type="submit" class="btn btn-primary btn-full">บันทึกตัวชี้วัด</button>
      </form>
    `;
    this.openModal('เพิ่ม/แก้ไขตัวชี้วัดใหม่', html);
    document.getElementById('admin-kpi-form').addEventListener('submit', async e => {
      e.preventDefault();
      this.setLoading(true, 'กำลังบันทึกตัวชี้วัด...');
      const res = await ApiClient.request('adminSaveKpi', {
        fiscal_year: this.state.fiscalYear,
        kpi_id: document.getElementById('ak-id').value.trim(),
        kpi_name: document.getElementById('ak-name').value.trim(),
        weight: Number(document.getElementById('ak-weight').value),
        unit_label: document.getElementById('ak-unit').value.trim(),
        t1_basic: Number(document.getElementById('ak-t1').value),
        t2_standard: Number(document.getElementById('ak-t2').value),
        t3_high: Number(document.getElementById('ak-t3').value),
        reporter_scope: document.getElementById('ak-scope').value.trim(),
        formula_9m: document.getElementById('ak-formula').value.trim(),
        formula_12m: document.getElementById('ak-formula').value.trim(),
        input_config_json: document.getElementById('ak-json').value.trim(),
        allow_file_upload: true
      });
      this.setLoading(false);
      if (res.ok) {
        this.closeModal();
        this.toast('✅ ' + res.message);
        this.loadInitData();
      } else this.toast('❌ ' + res.error);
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
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());
