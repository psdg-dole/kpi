/**
 * ============================================================================
 * DOLE KPI System - Executive Dashboard & Thai-Safe CSV Export
 * หน้าจอ Dashboard ผู้บริหาร (กราฟสรุปราย KPI + ตัวกรอง + ส่งออก CSV ภาษาไทยไม่เพี้ยน)
 * ============================================================================
 */
const DashboardUI = {
  filters: {
    search: '',
    kpiId: '',
    orgLevel: '',
    region: '',
    status: ''
  },
  showAllRows: false,

  esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  /* รวมข้อมูลสดจาก submissions + รายชื่อหน่วยงาน + ตัวชี้วัด + ความเสี่ยง */
  getEnrichedRows() {
    const subs = App.state.submissions || [];
    const dash = App.state.dashboard || [];
    const kpis = App.state.kpis || [];
    const risks = App.state.risks || [];
    const childOrgs = App.state.childOrgs || [];

    const orgMap = {};
    if (App.state.org && App.state.org.org_id) {
      orgMap[String(App.state.org.org_id).trim()] = App.state.org;
    }
    childOrgs.forEach(o => {
      if (o && o.org_id) orgMap[String(o.org_id).trim()] = o;
    });

    const kpiMap = {};
    kpis.forEach(k => {
      if (k && k.kpi_id) kpiMap[String(k.kpi_id).trim()] = k;
    });

    const riskSet = new Set(
      risks.map(r => `${String(r.org_id).trim()}_${String(r.kpi_id).trim()}`)
    );

    const source = subs.length ? subs : dash;
    return source.map(r => {
      const orgId = String(r.org_id || '').trim();
      const kpiId = String(r.kpi_id || '').trim();
      const org = orgMap[orgId] || {};
      const kpi = kpiMap[kpiId] || {};
      return {
        org_id: orgId,
        org_name: r.org_name || org.org_name || orgId,
        org_level: String(r.org_level || org.org_level || '').trim().toUpperCase(),
        region_zone: String(r.region_zone || org.region_zone || '').trim(),
        kpi_id: kpiId,
        kpi_name: r.kpi_name || kpi.kpi_name || kpiId,
        kpi_type: kpi.kpi_type || 'FUNCTION',
        weight: Number(r.weight ?? kpi.weight ?? 0),
        unit_label: kpi.unit_label || '',
        result_value: r.result_value ?? '',
        raw_score: Number(r.raw_score) || 0,
        weighted_score: Number(r.weighted_score) || 0,
        achievement_level: r.achievement_level || '-',
        status: String(r.status || '').trim(),
        has_risk: Boolean(r.has_risk || r.hasRisk || riskSet.has(`${orgId}_${kpiId}`)),
        evidence_url: r.evidence_url || '',
        updated_at: r.updated_at || ''
      };
    });
  },

  getFilteredRows(allRows) {
    const f = this.filters;
    const q = f.search.trim().toLowerCase();
    return allRows.filter(r => {
      if (q && !r.org_name.toLowerCase().includes(q) && !r.org_id.toLowerCase().includes(q)) return false;
      if (f.kpiId && r.kpi_id !== f.kpiId) return false;
      if (f.orgLevel && r.org_level !== f.orgLevel) return false;
      if (f.region && r.region_zone !== f.region) return false;
      if (f.status) {
        if (f.status === 'PENDING') {
          if (!['WAIT_HEAD', 'WAIT_PROVINCE', 'WAIT_REVIEWER', 'WAIT_OPDC'].includes(r.status)) return false;
        } else if (f.status === 'RETURNED') {
          if (!['RETURNED_TO_MAKER', 'RETURNED_TO_UNIT'].includes(r.status)) return false;
        } else if (r.status !== f.status) {
          return false;
        }
      }
      return true;
    });
  },

  render() {
    const el = document.getElementById('tab-dashboard');
    if (!el) return;

    const allRows = this.getEnrichedRows();
    const rows = this.getFilteredRows(allRows);

    // คำนวณตัวเลขการ์ดสรุป
    const total = rows.length;
    const certified = rows.filter(r => r.status === 'CERTIFIED').length;
    const pending = rows.filter(r => ['WAIT_HEAD', 'WAIT_PROVINCE', 'WAIT_REVIEWER', 'WAIT_OPDC'].includes(r.status)).length;
    const returnedOrRisk = rows.filter(r => ['RETURNED_TO_MAKER', 'RETURNED_TO_UNIT'].includes(r.status) || r.has_risk).length;
    const certPct = total ? ((certified / total) * 100).toFixed(1) : '0.0';

    const scoredRows = rows.filter(r => r.kpi_type !== 'MONITOR');
    const avgRaw = scoredRows.length
      ? (scoredRows.reduce((sum, r) => sum + r.raw_score, 0) / scoredRows.length).toFixed(2)
      : '0.00';

    // ตัวเลือกในแถบกรอง
    const kpiOptions = (App.state.kpis || []).map(k => ({ id: k.kpi_id, name: k.kpi_name }));
    const levelSet = Array.from(new Set(allRows.map(r => r.org_level).filter(Boolean))).sort();
    const regionSet = Array.from(new Set(allRows.map(r => r.region_zone).filter(Boolean))).sort();

    // สรุปรายตัวชี้วัดสำหรับกราฟแท่งแนวนอน
    const kpiSummaryHtml = this.buildKpiBarsHtml(rows);

    // ตารางรายละเอียด (จำกัดแสดง 100 แถวแรกเพื่อความลื่นไหลเมื่อมีข้อมูลหลักพันแถว)
    const displayLimit = this.showAllRows ? rows.length : 100;
    const visibleRows = rows.slice(0, displayLimit);
    const levelLabelMap = { CENTRAL: 'ส่วนกลาง', REGION: 'ภาค', PROVINCE: 'จังหวัด', DISTRICT: 'อำเภอ' };

    el.innerHTML = `
      <!-- ส่วนหัว + ปุ่มส่งออก CSV -->
      <div class="db-header">
        <div>
          <h3 style="margin:0; color:var(--navy);">ภาพรวมผลการดำเนินงานตามตัวชี้วัด (Executive Dashboard)</h3>
          <small style="color:var(--muted);">ปีงบประมาณ ${App.state.fiscalYear} | ${App.state.reportRound === '12M' ? 'รอบ 12 เดือน' : 'รอบ 9 เดือน'} | ข้อมูลที่แสดง ${total.toLocaleString()} รายการ</small>
        </div>
        <div class="db-export-bar">
          <button type="button" class="btn btn-outline btn-sm" onclick="DashboardUI.exportSummaryByOrgCsv()">📊 สรุปรายหน่วยงาน (CSV)</button>
          <button type="button" class="btn btn-primary btn-sm" onclick="DashboardUI.exportFilteredCsv()">📥 ส่งออกรายการที่กรอง (CSV)</button>
        </div>
      </div>

      <!-- การ์ดสรุป 4 ใบ -->
      <div class="db-stat-grid">
        <div class="db-stat-card">
          <div class="db-stat-lbl">รายการรายงานทั้งหมด</div>
          <div class="db-stat-num">${total.toLocaleString()}</div>
          <div class="db-stat-sub">คะแนนเฉลี่ยดิบ: <strong>${avgRaw}</strong> / 100</div>
        </div>
        <div class="db-stat-card db-card-green">
          <div class="db-stat-lbl">กพร. รับรองผลแล้ว</div>
          <div class="db-stat-num" style="color:var(--green);">${certified.toLocaleString()}</div>
          <div class="db-stat-sub">คิดเป็น <strong>${certPct}%</strong> ของรายการที่แสดง</div>
        </div>
        <div class="db-stat-card db-card-amber">
          <div class="db-stat-lbl">อยู่ระหว่างรอตรวจ / เห็นชอบ</div>
          <div class="db-stat-num" style="color:var(--amber);">${pending.toLocaleString()}</div>
          <div class="db-stat-sub">รอ ผอ. / จังหวัด / หน่วยกำกับฯ / กพร.</div>
        </div>
        <div class="db-stat-card db-card-red">
          <div class="db-stat-lbl">ส่งกลับแก้ไข / มีความเสี่ยง</div>
          <div class="db-stat-num" style="color:var(--red);">${returnedOrRisk.toLocaleString()}</div>
          <div class="db-stat-sub">ต้องติดตามเร่งรัดหรือจัดทำแผนควบคุม</div>
        </div>
      </div>

      <!-- แถบตัวกรองข้อมูล -->
      <div class="db-filter-box">
        <input type="text" id="db-f-search" class="input-control" placeholder="🔍 ค้นหาชื่อ หรือรหัสหน่วยงาน..." value="${this.esc(this.filters.search)}" oninput="DashboardUI.setFilter('search', this.value)" />
        <select class="input-control" onchange="DashboardUI.setFilter('kpiId', this.value)">
          <option value="">ทุกตัวชี้วัด (${kpiOptions.length})</option>
          ${kpiOptions.map(k => `<option value="${this.esc(k.id)}" ${this.filters.kpiId === k.id ? 'selected' : ''}>${this.esc(k.id)}: ${this.esc(k.name).slice(0, 38)}</option>`).join('')}
        </select>
        ${levelSet.length > 1 ? `
          <select class="input-control" onchange="DashboardUI.setFilter('orgLevel', this.value)">
            <option value="">ทุกระดับหน่วยงาน</option>
            ${levelSet.map(lv => `<option value="${this.esc(lv)}" ${this.filters.orgLevel === lv ? 'selected' : ''}>${levelLabelMap[lv] || lv}</option>`).join('')}
          </select>
        ` : ''}
        ${regionSet.length > 0 ? `
          <select class="input-control" onchange="DashboardUI.setFilter('region', this.value)">
            <option value="">ทุกภาค / เขตตรวจราชการ</option>
            ${regionSet.map(rg => `<option value="${this.esc(rg)}" ${this.filters.region === rg ? 'selected' : ''}>${this.esc(rg)}</option>`).join('')}
          </select>
        ` : ''}
        <select class="input-control" onchange="DashboardUI.setFilter('status', this.value)">
          <option value="">ทุกสถานะ</option>
          <option value="CERTIFIED" ${this.filters.status === 'CERTIFIED' ? 'selected' : ''}>กพร. รับรองแล้ว</option>
          <option value="PENDING" ${this.filters.status === 'PENDING' ? 'selected' : ''}>รอตรวจ / เห็นชอบ</option>
          <option value="PROVINCE_APPROVED" ${this.filters.status === 'PROVINCE_APPROVED' ? 'selected' : ''}>จังหวัดรับรองแล้ว</option>
          <option value="RETURNED" ${this.filters.status === 'RETURNED' ? 'selected' : ''}>ส่งกลับแก้ไข</option>
          <option value="DRAFT" ${this.filters.status === 'DRAFT' ? 'selected' : ''}>บันทึกร่าง</option>
        </select>
        <button type="button" class="btn btn-outline btn-sm" onclick="DashboardUI.resetFilters()">ล้างตัวกรอง</button>
      </div>

      <!-- กราฟแท่งแนวนอนสรุปรายตัวชี้วัด -->
      ${kpiSummaryHtml}

      <!-- ตารางรายละเอียด -->
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>หน่วยงาน</th>
              <th>ระดับ</th>
              <th>ตัวชี้วัด</th>
              <th>ผลงาน</th>
              <th>คะแนนดิบ</th>
              <th>ถ่วงน้ำหนัก</th>
              <th>ระดับผล</th>
              <th>สถานะ</th>
              <th>หลักฐาน</th>
            </tr>
          </thead>
          <tbody>
            ${visibleRows.length ? visibleRows.map(r => {
              const st = KpiEngine.getStatusBadge(r.status);
              return `
                <tr>
                  <td>
                    <div style="font-weight:600; color:var(--navy);">${this.esc(r.org_name)}</div>
                    <small style="color:var(--muted);">${this.esc(r.org_id)}${r.region_zone ? ' • ' + this.esc(r.region_zone) : ''}</small>
                  </td>
                  <td style="white-space:nowrap;">${this.esc(levelLabelMap[r.org_level] || r.org_level || '-')}</td>
                  <td style="white-space:nowrap;"><strong>${this.esc(r.kpi_id)}</strong></td>
                  <td style="white-space:nowrap;">${this.esc(r.result_value)} <small style="color:var(--muted);">${this.esc(r.unit_label)}</small></td>
                  <td>${r.raw_score.toFixed(2)}</td>
                  <td><strong>${r.weighted_score.toFixed(2)}</strong></td>
                  <td style="font-size:12.5px;">${this.esc(r.achievement_level)}</td>
                  <td style="white-space:nowrap;">
                    <span class="badge ${st.cls}">${st.text}</span>
                    ${r.has_risk ? '<span class="badge badge-red" style="margin-left:4px;">มีความเสี่ยง</span>' : ''}
                  </td>
                  <td style="white-space:nowrap;">
                    ${r.evidence_url ? `<a href="${this.esc(r.evidence_url)}" target="_blank" class="btn btn-outline btn-sm" style="text-decoration:none;">ดูไฟล์</a>` : '<span style="color:var(--muted);">-</span>'}
                  </td>
                </tr>
              `;
            }).join('') : '<tr><td colspan="9" style="text-align:center; padding:28px; color:var(--muted);">ไม่พบข้อมูลตามเงื่อนไขที่เลือก</td></tr>'}
          </tbody>
        </table>
      </div>

      ${rows.length > displayLimit ? `
        <div style="text-align:center; margin-top:12px;">
          <button type="button" class="btn btn-outline" onclick="DashboardUI.showAllRows=true; DashboardUI.render();">
            แสดงทั้งหมดอีก ${(rows.length - displayLimit).toLocaleString()} รายการ (รวม ${rows.length.toLocaleString()} รายการ)
          </button>
        </div>
      ` : ''}
    `;

    // คงตำแหน่งเคอร์เซอร์ในช่องค้นหาไม่ให้หลุดตอนพิมพ์
    if (document.activeElement && document.activeElement.id === 'db-f-search') {
      const inp = document.getElementById('db-f-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
  },

  buildKpiBarsHtml(rows) {
    const kpis = App.state.kpis || [];
    if (!kpis.length || !rows.length) return '';

    const items = kpis.map(k => {
      const list = rows.filter(r => r.kpi_id === k.kpi_id);
      if (!list.length) return null;
      const avg = list.reduce((s, r) => s + r.raw_score, 0) / list.length;
      const certCount = list.filter(r => r.status === 'CERTIFIED').length;
      const barColor = avg >= 75 ? '#16A34A' : (avg >= 50 ? '#D97706' : '#DC2626');
      return `
        <div class="db-kpi-bar-item">
          <div class="db-kpi-bar-top">
            <div style="font-weight:600; font-size:13px; color:var(--navy);">
              ${this.esc(k.kpi_id)}: ${this.esc(k.kpi_name)}
            </div>
            <div style="font-size:12.5px; white-space:nowrap;">
              เฉลี่ย <strong>${avg.toFixed(2)}</strong> คะแนน
              <span style="color:var(--muted);">(ส่งแล้ว ${list.length} | รับรอง ${certCount})</span>
            </div>
          </div>
          <div class="db-bar-track">
            <div class="db-bar-fill" style="width:${Math.min(100, Math.max(0, avg)).toFixed(1)}%; background:${barColor};"></div>
          </div>
        </div>
      `;
    }).filter(Boolean);

    if (!items.length) return '';
    return `
      <div class="card" style="margin-bottom:16px;">
        <div style="font-weight:700; color:var(--navy); font-size:14.5px; margin-bottom:10px;">
          📈 คะแนนเฉลี่ยดิบแยกตามตัวชี้วัด (0 – 100 คะแนน)
        </div>
        <div class="db-kpi-bars">${items.join('')}</div>
      </div>
    `;
  },

  setFilter(key, val) {
    this.filters[key] = val;
    this.showAllRows = false;
    this.render();
  },

  resetFilters() {
    this.filters = { search: '', kpiId: '', orgLevel: '', region: '', status: '' };
    this.showAllRows = false;
    this.render();
  },

  /* ==================== ระบบส่งออก CSV ภาษาไทยไม่เพี้ยน (UTF-8 BOM) ==================== */
  csvCell(val, protectDigits = false) {
    const s = String(val ?? '').replace(/\r?\n/g, ' ').trim();
    // ป้องกัน Excel แปลงรหัสหน่วยงาน 10 หลักเป็น 1.27E+09
    if (protectDigits && /^\d{8,}$/.test(s)) {
      return `"=""${s}"""`;
    }
    return `"${s.replace(/"/g, '""')}"`;
  },

  downloadCsv(filename, headers, dataRows) {
    const lines = [
      headers.map(h => this.csvCell(h)).join(','),
      ...dataRows.map(row => row.join(','))
    ];
    // ใส่ \uFEFF (UTF-8 BOM) ไว้ต้นไฟล์เพื่อให้ Microsoft Excel อ่านภาษาไทยได้ถูกต้อง 100%
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  /* ปุ่มที่ 1: ส่งออกรายละเอียดตามที่กรองอยู่บนหน้าจอ */
  exportFilteredCsv() {
    const rows = this.getFilteredRows(this.getEnrichedRows());
    if (!rows.length) return App.toast('⚠️ ไม่มีข้อมูลสำหรับส่งออกครับ');

    const headers = [
      'ปีงบประมาณ', 'รอบรายงาน', 'รหัสหน่วยงาน', 'ชื่อหน่วยงาน', 'ระดับหน่วยงาน', 'ภาค/เขต',
      'รหัสตัวชี้วัด', 'ชื่อตัวชี้วัด', 'น้ำหนัก (%)', 'ผลดำเนินงาน', 'หน่วยวัด',
      'คะแนนดิบ', 'คะแนนถ่วงน้ำหนัก', 'ระดับความสำเร็จ', 'สถานะ', 'รายงานความเสี่ยง', 'ลิงก์หลักฐาน', 'อัปเดตล่าสุด'
    ];

    const dataRows = rows.map(r => {
      const st = KpiEngine.getStatusBadge(r.status);
      return [
        this.csvCell(App.state.fiscalYear),
        this.csvCell(App.state.reportRound),
        this.csvCell(r.org_id, true),
        this.csvCell(r.org_name),
        this.csvCell(App.getOrgLevelLabel(r.org_level)),
        this.csvCell(r.region_zone),
        this.csvCell(r.kpi_id),
        this.csvCell(r.kpi_name),
        this.csvCell(r.weight),
        this.csvCell(r.result_value),
        this.csvCell(r.unit_label),
        this.csvCell(r.raw_score.toFixed(2)),
        this.csvCell(r.weighted_score.toFixed(2)),
        this.csvCell(r.achievement_level),
        this.csvCell(st.text),
        this.csvCell(r.has_risk ? 'มี' : 'ไม่มี'),
        this.csvCell(r.evidence_url),
        this.csvCell(r.updated_at)
      ];
    });

    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    this.downloadCsv(`DOLE_KPI_${App.state.fiscalYear}_${App.state.reportRound}_${today}.csv`, headers, dataRows);
    App.toast(`✅ ส่งออกไฟล์ CSV เรียบร้อย (${rows.length.toLocaleString()} รายการ)`);
  },

  /* ปุ่มที่ 2: ส่งออกสรุปคะแนนรวมรายหน่วยงาน (1 แถว = 1 หน่วยงาน) */
  exportSummaryByOrgCsv() {
    const rows = this.getFilteredRows(this.getEnrichedRows());
    if (!rows.length) return App.toast('⚠️ ไม่มีข้อมูลสำหรับส่งออกครับ');

    const orgSummaryMap = {};
    rows.forEach(r => {
      if (!orgSummaryMap[r.org_id]) {
        orgSummaryMap[r.org_id] = {
          org_id: r.org_id,
          org_name: r.org_name,
          org_level: r.org_level,
          region_zone: r.region_zone,
          total_kpis: 0,
          certified_kpis: 0,
          risk_kpis: 0,
          total_weighted: 0
        };
      }
      const item = orgSummaryMap[r.org_id];
      item.total_kpis += 1;
      if (r.status === 'CERTIFIED') item.certified_kpis += 1;
      if (r.has_risk) item.risk_kpis += 1;
      item.total_weighted += r.weighted_score;
    });

    const summaryList = Object.values(orgSummaryMap).sort((a, b) => b.total_weighted - a.total_weighted);
    const headers = [
      'ลำดับ', 'ปีงบประมาณ', 'รอบรายงาน', 'รหัสหน่วยงาน', 'ชื่อหน่วยงาน', 'ระดับหน่วยงาน', 'ภาค/เขต',
      'จำนวนตัวชี้วัดที่รายงาน', 'รับรองผลแล้ว (ข้อ)', 'มีรายงานความเสี่ยง (ข้อ)', 'คะแนนถ่วงน้ำหนักรวม'
    ];

    const dataRows = summaryList.map((o, idx) => [
      this.csvCell(idx + 1),
      this.csvCell(App.state.fiscalYear),
      this.csvCell(App.state.reportRound),
      this.csvCell(o.org_id, true),
      this.csvCell(o.org_name),
      this.csvCell(App.getOrgLevelLabel(o.org_level)),
      this.csvCell(o.region_zone),
      this.csvCell(o.total_kpis),
      this.csvCell(o.certified_kpis),
      this.csvCell(o.risk_kpis),
      this.csvCell(o.total_weighted.toFixed(2))
    ]);

    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    this.downloadCsv(`DOLE_KPI_SummaryByOrg_${App.state.fiscalYear}_${App.state.reportRound}_${today}.csv`, headers, dataRows);
    App.toast(`✅ ส่งออกสรุปรายหน่วยงานเรียบร้อย (${summaryList.length.toLocaleString()} แห่ง)`);
  }
};

window.DashboardUI = DashboardUI;
