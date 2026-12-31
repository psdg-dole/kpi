/**
 * ============================================================================
 * DOLE KPI System - System Lock, Scheduled Announcements & Province Tracker
 * ระบบเปิด-ปิดรับรายงาน (อัตโนมัติ+แมนนวล) + ประกาศล่วงหน้า + กล่องติดตามอำเภอ
 * ============================================================================
 */
const AlertsUI = {
  _lastLineText: '',
  _adminSubTab: 'KPI',

  esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  getTodayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  parseLocalDateStr(val) {
    if (!val) return '';
    const s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  formatThaiDate(dateStr) {
    const s = this.parseLocalDateStr(dateStr);
    if (!s) return '-';
    const [y, m, d] = s.split('-').map(Number);
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    return `${d} ${months[m - 1] || ''} ${y + 543}`;
  },

  isSystemClosed() {
    const cfg = (App.state && App.state.config) || {};
    return String(cfg.system_status || 'OPEN').toUpperCase() === 'CLOSED';
  },

  getAnnouncements() {
    const cfg = (App.state && App.state.config) || {};
    if (cfg.announcements_json !== undefined && cfg.announcements_json !== '') {
      try {
        const list = typeof cfg.announcements_json === 'string'
          ? JSON.parse(cfg.announcements_json)
          : cfg.announcements_json;
        if (Array.isArray(list)) return list;
      } catch (e) { /* fallback */ }
    }
    if (cfg.announce_title || cfg.announce_body) {
      return [{
        id: cfg.announce_id || 'ANN_LEGACY',
        title: cfg.announce_title || 'ประกาศจาก กพร.',
        body: cfg.announce_body || '',
        level: String(cfg.announce_level || 'INFO').toUpperCase(),
        start_date: '',
        end_date: this.parseLocalDateStr(cfg.announce_expire),
        is_active: String(cfg.announce_enabled || '').toUpperCase() === 'TRUE'
      }];
    }
    return [];
  },

  getAnnStatus(ann) {
    if (!ann.is_active) return { code: 'DISABLED', label: 'ปิดอยู่', badgeClass: 'al-st-off' };
    const today = this.getTodayStr();
    const start = this.parseLocalDateStr(ann.start_date);
    const end = this.parseLocalDateStr(ann.end_date);
    if (end && today > end) return { code: 'EXPIRED', label: 'หมดอายุแล้ว', badgeClass: 'al-st-off' };
    if (start && today < start) return { code: 'SCHEDULED', label: 'รอถึงกำหนด', badgeClass: 'al-st-sched' };
    return { code: 'ACTIVE', label: 'กำลังแสดงอยู่', badgeClass: 'al-st-live' };
  },

  getActiveAnnouncements() {
    const prio = { URGENT: 3, WARN: 2, INFO: 1 };
    return this.getAnnouncements()
      .filter(a => this.getAnnStatus(a).code === 'ACTIVE')
      .sort((a, b) => (prio[b.level] || 1) - (prio[a.level] || 1));
  },

  getRoot() {
    let root = document.getElementById('alerts-banner-root');
    if (root) return root;

    root = document.createElement('div');
    root.id = 'alerts-banner-root';
    root.style.margin = '0 auto 12px auto';

    const tabBar = document.querySelector('.tabs, .nav-tabs, .tab-bar');
    const tabReport = document.getElementById('tab-report');
    if (tabBar && tabBar.parentNode) {
      tabBar.parentNode.insertBefore(root, tabBar);
    } else if (tabReport && tabReport.parentNode) {
      tabReport.parentNode.insertBefore(root, tabReport);
    } else {
      const main = document.querySelector('main, #app-screen, .container');
      if (main) main.prepend(root);
      else document.body.prepend(root);
    }
    return root;
  },

  renderAll() {
    if (typeof App === 'undefined' || !App.state) return;
    const root = this.getRoot();
    if (!root) return;

    const cfg = App.state.config || {};
    const activeList = this.getActiveAnnouncements();
    const htmlParts = [];

    // 1. แถบแจ้งเตือนปิดระบบ (แสดงเด่นด้านบนสุดหากระบบปิดอยู่)
    if (this.isSystemClosed()) {
      htmlParts.push(`
        <div class="al-banner al-closed-bar">
          <div class="al-banner-top">
            <div class="al-banner-title">
              <span>🔒</span>
              <span>ขณะนี้ปิดระบบรับรายงานผลตัวชี้วัดแล้ว</span>
            </div>
            <span class="al-dl-badge al-dl-closed">โหมดดูข้อมูลอย่างเดียว</span>
          </div>
          <div class="al-banner-body">หน่วยงานสามารถตรวจสอบข้อมูลเดิมได้ตามปกติ แต่ไม่สามารถบันทึกหรือส่งรายงานเพิ่มเติมได้ หากมีเหตุจำเป็นกรุณาติดต่อกลุ่มพัฒนาระบบบริหาร (กพร.)</div>
        </div>
      `);
    }

    // 2. แถบประกาศ + นับถอยหลังวันปิดระบบ
    const bannerHtml = this.buildBannerHtml(cfg, activeList);
    if (bannerHtml) htmlParts.push(bannerHtml);

    // 3. กล่องติดตามอำเภอค้างส่ง (เฉพาะระดับจังหวัด)
    const u = App.state.user || App.state.session || {};
    if (String(u.org_level || '').toUpperCase() === 'PROVINCE') {
      const provHtml = this.buildProvinceTrackerHtml(u);
      if (provHtml) htmlParts.push(provHtml);
    }

    root.innerHTML = htmlParts.join('');
    this.renderAdminSubTabs();
    this.renderPsdgAnnouncementsTab();
    this.maybeShowUrgentPopup(activeList);
  },

  buildBannerHtml(cfg, activeList) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dlStr = this.parseLocalDateStr(cfg.deadline_date);
    let deadlineBadge = '';
    let countdownUrgency = '';
    if (dlStr && !this.isSystemClosed()) {
      const dl = new Date(dlStr + 'T00:00:00');
      if (!isNaN(dl.getTime())) {
        const diffDays = Math.ceil((dl - today) / 86400000);
        const thDate = this.formatThaiDate(dlStr);
        if (diffDays > 7) {
          deadlineBadge = `<span class="al-dl-badge al-dl-info">ปิดระบบ: ${thDate} เวลา 24:00 น. (เหลือ ${diffDays} วัน)</span>`;
        } else if (diffDays > 3) {
          deadlineBadge = `<span class="al-dl-badge al-dl-warn">⏳ เหลืออีก ${diffDays} วัน (ปิดระบบ ${thDate})</span>`;
          countdownUrgency = 'WARN';
        } else if (diffDays > 0) {
          deadlineBadge = `<span class="al-dl-badge al-dl-urgent">🚨 โค้งสุดท้าย! เหลืออีก ${diffDays} วัน (ปิดระบบ ${thDate})</span>`;
          countdownUrgency = 'URGENT';
        } else if (diffDays === 0) {
          deadlineBadge = `<span class="al-dl-badge al-dl-urgent">🚨 วันสุดท้าย! ปิดระบบคืนนี้เวลา 24:00 น. (${thDate})</span>`;
          countdownUrgency = 'URGENT';
        }
      }
    }

    const primary = activeList[0] || null;
    const others = activeList.slice(1);
    if (!deadlineBadge && !primary) return '';

    const level = primary ? String(primary.level || 'INFO').toUpperCase() : (countdownUrgency || 'INFO');
    const levelClass = level === 'URGENT' ? 'al-urgent' : (level === 'WARN' ? 'al-warn' : 'al-info');
    const icon = level === 'URGENT' ? '🚨' : (level === 'WARN' ? '⚠️' : '📢');

    const moreHtml = others.length ? `
      <details class="al-more-details">
        <summary class="al-more-summary">ดูประกาศอื่นเพิ่มเติม (+${others.length} เรื่อง) ▾</summary>
        <div class="al-more-list">
          ${others.map(a => {
            const ic = a.level === 'URGENT' ? '🚨' : (a.level === 'WARN' ? '⚠️' : '📢');
            return `
              <div class="al-more-item">
                <div style="font-weight:700;">${ic} ${this.esc(a.title)}</div>
                ${a.body ? `<div style="margin-top:2px;">${this.esc(a.body).replace(/\n/g, '<br>')}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </details>
    ` : '';

    return `
      <div class="al-banner ${levelClass}">
        <div class="al-banner-top">
          <div class="al-banner-title">
            <span>${icon}</span>
            <span>${primary ? this.esc(primary.title || 'ประกาศจาก กพร.') : 'แจ้งกำหนดการส่งรายงานผลตัวชี้วัด'}</span>
          </div>
          ${deadlineBadge}
        </div>
        ${primary && primary.body ? `<div class="al-banner-body">${this.esc(primary.body).replace(/\n/g, '<br>')}</div>` : ''}
        ${moreHtml}
      </div>
    `;
  },

  maybeShowUrgentPopup(activeList) {
    if (App.state.mustChangePin) return;
    const urgentAnn = activeList.find(a => String(a.level || '').toUpperCase() === 'URGENT');
    if (!urgentAnn) return;

    const seenKey = 'DOLE_SEEN_ANN_' + (urgentAnn.id || 'DEFAULT');
    if (localStorage.getItem(seenKey)) return;

    localStorage.setItem(seenKey, '1');
    const html = `
      <div style="background:#FEF2F2; border:1px solid #FECACA; border-radius:10px; padding:14px; color:#991B1B; margin-bottom:14px;">
        <div style="font-weight:700; font-size:15px; margin-bottom:6px;">🚨 ${this.esc(urgentAnn.title || 'ประกาศด่วนจาก กพร.')}</div>
        <div style="font-size:14px; line-height:1.6;">${this.esc(urgentAnn.body || '').replace(/\n/g, '<br>')}</div>
      </div>
      <button class="btn btn-primary btn-full" onclick="App.closeModal()">รับทราบ</button>
    `;
    App.openModal('ประกาศสำคัญจากกลุ่มพัฒนาระบบบริหาร (กพร.)', html);
  },

  /* =========================================================================
   * แท็บย่อยในหน้า Admin: แยก "ตัวชี้วัดและระบบ" กับ "ประกาศและวันปิดระบบ"
   * ========================================================================= */
  renderAdminSubTabs() {
    const adminTab = document.getElementById('tab-admin');
    if (!adminTab || adminTab.classList.contains('hidden')) return;

    if (!document.getElementById('al-admin-subtabs')) {
      const paneKpi = document.createElement('div');
      paneKpi.id = 'al-admin-pane-kpi';
      while (adminTab.firstChild) paneKpi.appendChild(adminTab.firstChild);

      const subtabs = document.createElement('div');
      subtabs.id = 'al-admin-subtabs';
      subtabs.className = 'al-subtabs';

      const paneSys = document.createElement('div');
      paneSys.id = 'al-admin-pane-sys';

      const paneAnn = document.createElement('div');
      paneAnn.id = 'al-admin-pane-ann';

      adminTab.appendChild(subtabs);
      adminTab.appendChild(paneKpi);
      adminTab.appendChild(paneSys);
      adminTab.appendChild(paneAnn);
    }

    const activeCount = this.getActiveAnnouncements().length;
    const totalCount = this.getAnnouncements().length;
    const closedTag = this.isSystemClosed() ? ' 🔒' : '';

    document.getElementById('al-admin-subtabs').innerHTML = `
      <button type="button" class="al-subtab-btn ${this._adminSubTab === 'KPI' ? 'active' : ''}" onclick="AlertsUI.switchAdminSubTab('KPI')">
        📋 จัดการตัวชี้วัด
      </button>
      <button type="button" class="al-subtab-btn ${this._adminSubTab === 'SYS' ? 'active' : ''}" onclick="AlertsUI.switchAdminSubTab('SYS')">
        ⚙️ ตั้งค่าระบบ${closedTag}
      </button>
      <button type="button" class="al-subtab-btn ${this._adminSubTab === 'ANN' ? 'active' : ''}" onclick="AlertsUI.switchAdminSubTab('ANN')">
        📢 ประกาศประชาสัมพันธ์
        <span class="al-subtab-count">${activeCount}/${totalCount}</span>
      </button>
      <button type="button" class="al-subtab-btn" onclick="App.openResetPinModal()">
        🔑 รีเซ็ต PIN หน่วยงาน
      </button>
    `;

    const paneKpi = document.getElementById('al-admin-pane-kpi');
    const paneSys = document.getElementById('al-admin-pane-sys');
    const paneAnn = document.getElementById('al-admin-pane-ann');

    paneKpi.classList.toggle('hidden', this._adminSubTab !== 'KPI');
    paneSys.classList.toggle('hidden', this._adminSubTab !== 'SYS');
    paneAnn.classList.toggle('hidden', this._adminSubTab !== 'ANN');

    if (this._adminSubTab === 'SYS') {
      this.renderAdminSystemPane();
    } else if (this._adminSubTab === 'ANN') {
      this.renderAdminAnnouncementsPane();
    }
  },

  switchAdminSubTab(tab) {
    this._adminSubTab = tab;
    this.renderAdminSubTabs();
  },

  openAdminModal() {
    this.switchAdminSubTab('ANN');
  },

  /* กล่องตารางประกาศประชาสัมพันธ์ (ใช้ร่วมกันทั้ง ADMIN และ PSDG) */
  buildAnnouncementsCardHtml() {
    const list = this.getAnnouncements();
    const levelMap = {
      INFO: '<span class="al-lvl al-lvl-info">ทั่วไป (ฟ้า)</span>',
      WARN: '<span class="al-lvl al-lvl-warn">แจ้งเตือน (เหลือง)</span>',
      URGENT: '<span class="al-lvl al-lvl-urgent">ด่วนมาก (แดง+Popup)</span>'
    };

    const rowsHtml = list.length ? list.map(a => {
      const st = this.getAnnStatus(a);
      const startTxt = a.start_date ? this.formatThaiDate(a.start_date) : 'ทันที';
      const endTxt = a.end_date ? this.formatThaiDate(a.end_date) : 'ไม่มีกำหนด';
      return `
        <tr>
          <td>
            <div style="font-weight:700; color:var(--navy);">${this.esc(a.title)}</div>
            <div style="font-size:12.5px; color:#475569; margin-top:2px;">${this.esc(a.body || '-').replace(/\n/g, '<br>')}</div>
          </td>
          <td style="white-space:nowrap;">${levelMap[a.level] || levelMap.INFO}</td>
          <td style="font-size:12.5px; white-space:nowrap;">
            <div>เริ่ม: ${startTxt}</div>
            <div>สิ้นสุด: ${endTxt}</div>
          </td>
          <td style="white-space:nowrap;"><span class="al-st-pill ${st.badgeClass}">${st.label}</span></td>
          <td style="white-space:nowrap;">
            <div style="display:flex; gap:4px; flex-wrap:wrap;">
              <button type="button" class="btn btn-outline btn-sm" onclick="AlertsUI.openAnnFormModal('${this.esc(a.id)}')">แก้ไข</button>
              <button type="button" class="btn btn-outline btn-sm" onclick="AlertsUI.toggleAnnouncement('${this.esc(a.id)}')">${a.is_active ? 'ปิด' : 'เปิด'}</button>
              <button type="button" class="btn btn-danger btn-sm" onclick="AlertsUI.deleteAnnouncement('${this.esc(a.id)}')">ลบ</button>
            </div>
          </td>
        </tr>
      `;
    }).join('') : `
      <tr>
        <td colspan="5" style="text-align:center; padding:24px; color:var(--muted);">
          ยังไม่มีรายการประกาศ กดปุ่ม "+ เพิ่มประกาศใหม่" ด้านขวาบนเพื่อสร้างหรือตั้งเวลาล่วงหน้าได้เลยครับ
        </td>
      </tr>
    `;

    return `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
          <div>
            <div style="font-weight:700; color:var(--navy); font-size:15px;">📢 รายการประกาศประชาสัมพันธ์ (${list.length} เรื่อง)</div>
            <small style="color:var(--muted);">สามารถเพิ่มประกาศเตรียมไว้ล่วงหน้าได้ ระบบจะเปิดแสดงและซ่อนอัตโนมัติตามช่วงวันที่</small>
          </div>
          <button type="button" class="btn btn-primary" onclick="AlertsUI.openAnnFormModal()">+ เพิ่มประกาศใหม่</button>
        </div>
        <div style="overflow-x:auto;">
          <table class="al-table">
            <thead>
              <tr>
                <th>หัวข้อและรายละเอียดประกาศ</th>
                <th>ระดับ</th>
                <th>ช่วงเวลาแสดงผล</th>
                <th>สถานะ</th>
                <th>จัดการ</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  },

  /* หน้าจัดการประกาศเฉพาะสำหรับเจ้าหน้าที่ กพร. (PSDG) — ไม่เห็นปุ่มตั้งค่าระบบและ Danger Zone */
  renderPsdgAnnouncementsTab() {
    const el = document.getElementById('tab-announcements');
    if (!el || el.classList.contains('hidden')) return;
    const role = (App.state.user || {}).role;
    if (!['PSDG', 'ADMIN'].includes(role)) return;
    el.innerHTML = this.buildAnnouncementsCardHtml();
  },

  /* แท็บย่อย: ตั้งค่าระบบ (ปี/รอบรายงาน + เปิด-ปิดระบบ + วันปิดอัตโนมัติ + Danger Zone) */
  renderAdminSystemPane() {
    const pane = document.getElementById('al-admin-pane-sys');
    if (!pane) return;

    const cfg = App.state.config || {};
    const dlStr = this.parseLocalDateStr(cfg.deadline_date);
    const isClosed = this.isSystemClosed();
    const activeFy = Number(cfg.active_fiscal_year || App.state.fiscalYear || 2569);
    const activeRr = String(cfg.active_report_round || App.state.reportRound || '9M').trim().toUpperCase();

    pane.innerHTML = `
      <!-- กล่องที่ 1: ตั้งค่าปีงบประมาณและรอบการรายงาน -->
      <div class="card" style="margin-bottom:16px; border-left:4px solid var(--navy);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-weight:700; color:var(--navy); font-size:15px;">🗓️ กำหนดปีงบประมาณและรอบการรายงาน (Active Round)</div>
            <small style="color:var(--muted);">เมื่อเปลี่ยนแล้ว ระบบจะสลับรอบการรายงานของทุกหน่วยงานทั่วประเทศทันที</small>
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <input id="al-pane-fy" type="number" min="2565" max="2590" class="input-control" style="width:100px;" value="${activeFy}" />
            <select id="al-pane-rr" class="input-control" style="width:auto;">
              <option value="6M" ${activeRr === '6M' ? 'selected' : ''}>รอบ 6 เดือน (6M)</option>
              <option value="9M" ${activeRr === '9M' ? 'selected' : ''}>รอบ 9 เดือน (9M)</option>
              <option value="12M" ${activeRr === '12M' ? 'selected' : ''}>รอบ 12 เดือน (12M)</option>
            </select>
            <button type="button" class="btn btn-primary btn-sm" onclick="AlertsUI.saveRoundConfig()">บันทึกรอบรายงาน</button>
          </div>
        </div>
      </div>

      <!-- กล่องที่ 2: ควบคุมการเปิด-ปิดระบบ (แมนนวล + ปิดอัตโนมัติตามวันกำหนด) -->
      <div class="card" style="margin-bottom:16px; border-left:4px solid ${isClosed ? '#DC2626' : '#16A34A'};">
        <div class="al-sys-grid">
          <div>
            <div style="font-weight:700; color:var(--navy); font-size:15px; margin-bottom:6px;">
              สถานะระบบรับรายงาน:
              ${isClosed
                ? '<span class="al-sys-badge al-sys-closed">🔒 ปิดรับรายงานอยู่ (CLOSED)</span>'
                : '<span class="al-sys-badge al-sys-open">🟢 เปิดรับรายงานอยู่ (OPEN)</span>'}
            </div>
            <div style="font-size:12.5px; color:var(--muted); margin-bottom:10px;">
              ${isClosed
                ? 'หน่วยงานทั่วไปดูข้อมูลได้เท่านั้น หากต้องการขยายเวลาให้กดปุ่มเปิดระบบด้านล่าง'
                : 'หน่วยงานสามารถบันทึกและส่งรายงานได้ตามปกติ (กดปิดระบบแมนนวลได้ทุกเมื่อ)'}
            </div>
            ${isClosed
              ? `<button type="button" class="btn btn-primary btn-sm" onclick="AlertsUI.toggleSystemStatus('OPEN')">🔓 เปิดระบบรับรายงาน (แมนนวล)</button>`
              : `<button type="button" class="btn btn-danger btn-sm" onclick="AlertsUI.toggleSystemStatus('CLOSED')">🔒 ปิดระบบรับรายงานทันที (แมนนวล)</button>`}
          </div>

          <div class="al-sys-divider">
            <div style="font-weight:700; color:var(--navy); font-size:14px; margin-bottom:4px;">⏳ ตั้งวันปิดรับรายงานอัตโนมัติ</div>
            <div style="font-size:12.5px; color:var(--muted); margin-bottom:8px;">
              ระบบจะปิดรับรายงานอัตโนมัติเวลา <strong>00:00:01 น. ของวันถัดไป</strong> และล้างวันที่นี้ออกให้เอง
            </div>
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
              <input id="al-pane-deadline" type="date" min="${this.getTodayStr()}" class="input-control" style="width:auto;" value="${this.esc(dlStr)}" />
              <button type="button" class="btn btn-primary btn-sm" onclick="AlertsUI.saveDeadlineOnly()">บันทึกวันปิดระบบ</button>
              ${dlStr ? `<button type="button" class="btn btn-outline btn-sm" onclick="AlertsUI.clearDeadline()">ล้างวันปิด</button>` : ''}
            </div>
          </div>
        </div>
      </div>

      <!-- กล่องที่ 3: Danger Zone สำหรับล้างข้อมูลทดสอบ -->
      <div class="card al-danger-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
          <div>
            <div style="font-weight:700; color:#991B1B; font-size:15px;">⚠️ Danger Zone — ล้างข้อมูลทดสอบระบบ</div>
            <div style="font-size:12.5px; color:#7F1D1D; margin-top:2px;">
              ใช้สำหรับล้างข้อมูลรายงานผล ความเสี่ยง คิวงาน และ Dashboard หลังทดสอบระบบเสร็จสิ้น
              (ไม่กระทบรายชื่อหน่วยงาน, บัญชีผู้ใช้/PIN, ตัวชี้วัด และตั้งค่าระบบ)
            </div>
          </div>
          <button type="button" class="btn btn-danger" onclick="AlertsUI.openDangerClearModal()">🗑️ ล้างข้อมูลทดสอบ...</button>
        </div>
      </div>
    `;
  },

  /* แท็บย่อย: ประกาศประชาสัมพันธ์อย่างเดียว */
  renderAdminAnnouncementsPane() {
    const pane = document.getElementById('al-admin-pane-ann');
    if (!pane) return;
    pane.innerHTML = this.buildAnnouncementsCardHtml();
  },

  async saveRoundConfig() {
    const fy = Number(document.getElementById('al-pane-fy')?.value);
    const rr = document.getElementById('al-pane-rr')?.value || '9M';
    if (!fy || fy < 2560 || fy > 2600) {
      return App.toast('⚠️ กรุณาระบุปีงบประมาณ พ.ศ. ให้ถูกต้องครับ');
    }
    const label = App.getRoundLabel(rr);
    const ok = await App.confirmDialog(`ยืนยันการเปลี่ยนรอบรายงานหลักเป็น "ปีงบประมาณ ${fy} (${label})" ใช่หรือไม่?`, 'ยืนยันเปลี่ยนรอบรายงาน');
    if (!ok) return;

    App.setLoading(true, 'กำลังบันทึกรอบการรายงาน...');
    const res = await ApiClient.request('adminSaveAnnouncement', {
      active_fiscal_year: fy,
      active_report_round: rr
    });
    App.setLoading(false);
    if (res.ok) {
      App.toast(`✅ เปลี่ยนเป็นปีงบประมาณ ${fy} (${label}) เรียบร้อยแล้ว`);
      this._adminSubTab = 'SYS';
      App.loadInitData();
    } else {
      App.toast('❌ ' + res.error);
    }
  },

  async toggleSystemStatus(nextStatus) {
    const isOpening = nextStatus === 'OPEN';
    const msg = isOpening
      ? 'ยืนยันการ "เปิดระบบรับรายงาน" เพื่อให้หน่วยงานส่งข้อมูลได้ใช่หรือไม่?'
      : 'ยืนยันการ "ปิดระบบรับรายงานทันที" ใช่หรือไม่? (หน่วยงานทั่วไปจะไม่สามารถบันทึกหรือส่งข้อมูลได้)';
    const ok = await App.confirmDialog(msg, isOpening ? 'เปิดระบบรับรายงาน' : 'ปิดระบบรับรายงาน');
    if (!ok) return;

    App.setLoading(true, isOpening ? 'กำลังเปิดระบบรับรายงาน...' : 'กำลังปิดระบบรับรายงาน...');
    const res = await ApiClient.request('adminSaveAnnouncement', { system_status: nextStatus });
    App.setLoading(false);
    if (res.ok) {
      App.toast(isOpening ? '🔓 เปิดระบบรับรายงานเรียบร้อยแล้วครับ' : '🔒 ปิดระบบรับรายงานเรียบร้อยแล้วครับ');
      this._adminSubTab = 'SYS';
      App.loadInitData();
    } else {
      App.toast('❌ ' + res.error);
    }
  },

  async saveDeadlineOnly() {
    const dl = document.getElementById('al-pane-deadline')?.value || '';
    if (dl && dl < this.getTodayStr()) {
      return App.toast('⚠️ กรุณาเลือกวันปิดระบบตั้งแต่วันนี้เป็นต้นไปครับ');
    }

    const payload = { deadline_date: dl };
    if (dl && this.isSystemClosed()) {
      const reopen = await App.confirmDialog('ขณะนี้ระบบปิดอยู่ ต้องการ "เปิดระบบรับรายงาน" พร้อมตั้งวันปิดอัตโนมัตินี้เลยหรือไม่?', 'เปิดระบบพร้อมตั้งวันปิด');
      if (reopen) payload.system_status = 'OPEN';
    }

    App.setLoading(true, 'กำลังบันทึกวันปิดระบบ...');
    const res = await ApiClient.request('adminSaveAnnouncement', payload);
    App.setLoading(false);
    if (res.ok) {
      App.toast('✅ บันทึกวันปิดรับรายงานเรียบร้อยแล้ว');
      this._adminSubTab = 'ANN';
      App.loadInitData();
    } else {
      App.toast('❌ ' + res.error);
    }
  },

  async clearDeadline() {
    const ok = await App.confirmDialog('ต้องการล้างค่าวันปิดระบบอัตโนมัติใช่หรือไม่?', 'ล้างวันปิดระบบ');
    if (!ok) return;
    App.setLoading(true, 'กำลังล้างวันปิดระบบ...');
    const res = await ApiClient.request('adminSaveAnnouncement', { deadline_date: '' });
    App.setLoading(false);
    if (res.ok) {
      App.toast('✅ ล้างวันปิดระบบเรียบร้อยแล้ว');
      this._adminSubTab = 'SYS';
      App.loadInitData();
    } else {
      App.toast('❌ ' + res.error);
    }
  },

  openDangerClearModal() {
    const fy = Number(App.state.fiscalYear || 2569);
    const html = `
      <form id="al-danger-form" novalidate autocomplete="off">
        <div style="background:#FEF2F2; border:1px solid #FECACA; border-radius:8px; padding:12px; color:#991B1B; font-size:13px; margin-bottom:14px;">
          <strong>คำเตือน:</strong> ข้อมูลที่ถูกล้างจะไม่สามารถกู้คืนจากหน้าเว็บได้ (แนะนำให้ใช้เฉพาะตอนเคลียร์ข้อมูลทดสอบก่อนเปิดใช้งานจริง)<br/>
          <span style="color:#166534;">✅ ปลอดภัย: รายชื่อหน่วยงาน, บัญชีผู้ใช้/PIN, ตัวชี้วัด และประกาศ จะไม่ถูกลบ</span>
        </div>

        <div class="form-group">
          <label style="font-weight:700;">1. ขอบเขตข้อมูลที่ต้องการล้าง</label>
          <select id="dz-scope" class="input-control">
            <option value="YEAR">ล้างเฉพาะปีงบประมาณปัจจุบัน (พ.ศ. ${fy})</option>
            <option value="ALL">ล้างข้อมูลทดสอบทั้งหมดทุกปีงบประมาณ</option>
          </select>
        </div>

        <div class="form-group">
          <label style="font-weight:700;">2. เลือกรายการชีตที่ต้องการล้าง</label>
          <div style="display:flex; flex-direction:column; gap:6px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:10px; font-size:13.5px;">
            <label style="cursor:pointer;"><input type="checkbox" id="dz-sub" checked /> รายงานผลตัวชี้วัด, ความเสี่ยง และ Dashboard (<code>5_Submissions</code>, <code>6_Risk_Reports</code>, <code>7_Summary_Dashboard</code>)</label>
            <label style="cursor:pointer;"><input type="checkbox" id="dz-queue" checked /> คิวงานรอประมวลผลและคิวเก่า (<code>4_Queue_Inbox</code>, <code>4_Queue_Archive</code>)</label>
            <label style="cursor:pointer;"><input type="checkbox" id="dz-logs" /> ประวัติการใช้งานทั้งหมด (<code>8_Audit_Logs</code>)</label>
          </div>
        </div>

        <div class="form-group">
          <label style="font-weight:700; color:#991B1B;">3. พิมพ์คำว่า <code>RESET</code> (ตัวพิมพ์ใหญ่) เพื่อยืนยัน</label>
          <input id="dz-confirm" type="text" class="input-control" placeholder="พิมพ์คำว่า RESET ที่นี่" autocomplete="off" />
        </div>

        <button type="submit" class="btn btn-danger btn-full">🗑️ ยืนยันล้างข้อมูลทดสอบเดี๋ยวนี้</button>
      </form>
    `;

    App.openModal('⚠️ Danger Zone — ล้างข้อมูลทดสอบระบบ', html);

    document.getElementById('al-danger-form').addEventListener('submit', async e => {
      e.preventDefault();
      const confirmText = document.getElementById('dz-confirm').value.trim().toUpperCase();
      const clearSubmissions = document.getElementById('dz-sub').checked;
      const clearQueue = document.getElementById('dz-queue').checked;
      const clearLogs = document.getElementById('dz-logs').checked;
      const scope = document.getElementById('dz-scope').value;

      if (!clearSubmissions && !clearQueue && !clearLogs) {
        return App.toast('⚠️ กรุณาติ๊กเลือกรายการที่ต้องการล้างอย่างน้อย 1 ข้อครับ');
      }
      if (confirmText !== 'RESET') {
        return App.toast('⚠️ กรุณาพิมพ์คำว่า RESET ให้ถูกต้องเพื่อยืนยันครับ');
      }

      App.setLoading(true, 'กำลังล้างข้อมูลทดสอบระบบ...');
      const res = await ApiClient.request('adminDangerClearData', {
        confirm_text: confirmText,
        scope,
        fiscal_year: fy,
        clear_submissions: clearSubmissions,
        clear_queue: clearQueue,
        clear_logs: clearLogs
      });
      App.setLoading(false);

      if (res.ok) {
        App.closeModal();
        App.toast('✅ ' + res.message);
        this._adminSubTab = 'ANN';
        App.loadInitData();
      } else {
        App.toast('❌ ' + res.error);
      }
    });
  },

  openAnnFormModal(editId = '') {
    const list = this.getAnnouncements();
    const item = editId ? (list.find(x => x.id === editId) || {}) : {};
    const isEdit = Boolean(editId && item.id);
    const level = String(item.level || 'INFO').toUpperCase();
    const isActive = isEdit ? Boolean(item.is_active) : true;

    const html = `
      <form id="al-ann-item-form">
        <div class="form-group">
          <label>หัวข้อประกาศ</label>
          <input id="al-f-title" class="input-control" placeholder="เช่น แจ้งกำหนดการส่งรายงานรอบ 9 เดือน" value="${this.esc(item.title || '')}" required />
        </div>
        <div class="form-group">
          <label>รายละเอียดข้อความ</label>
          <textarea id="al-f-body" rows="4" class="input-control" placeholder="พิมพ์รายละเอียดหรือเบอร์ติดต่อกลุ่ม กพร. ...">${this.esc(item.body || '')}</textarea>
        </div>
        <div class="form-group">
          <label>ระดับความสำคัญ</label>
          <select id="al-f-level" class="input-control">
            <option value="INFO" ${level === 'INFO' ? 'selected' : ''}>ทั่วไป (แถบสีฟ้า)</option>
            <option value="WARN" ${level === 'WARN' ? 'selected' : ''}>แจ้งเตือน (แถบสีเหลือง)</option>
            <option value="URGENT" ${level === 'URGENT' ? 'selected' : ''}>ด่วนมาก (แถบสีแดง + เด้ง Popup 1 ครั้ง)</option>
          </select>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-group">
            <label>วันเริ่มแสดง (เว้นว่าง = แสดงทันที)</label>
            <input id="al-f-start" type="date" class="input-control" value="${this.esc(this.parseLocalDateStr(item.start_date))}" />
          </div>
          <div class="form-group">
            <label>วันสิ้นสุด (เว้นว่าง = ไม่มีกำหนด)</label>
            <input id="al-f-end" type="date" class="input-control" value="${this.esc(this.parseLocalDateStr(item.end_date))}" />
          </div>
        </div>
        <div class="form-group">
          <label style="font-weight:600; cursor:pointer;">
            <input type="checkbox" id="al-f-active" ${isActive ? 'checked' : ''} /> เปิดใช้งานประกาศนี้ (เมื่อถึงวันเริ่มแสดง)
          </label>
        </div>
        <button type="submit" class="btn btn-primary btn-full">${isEdit ? 'บันทึกการแก้ไขประกาศ' : 'เพิ่มประกาศใหม่'}</button>
      </form>
    `;

    App.openModal(isEdit ? 'แก้ไขประกาศประชาสัมพันธ์' : 'เพิ่มประกาศประชาสัมพันธ์ใหม่', html);
    document.getElementById('al-ann-item-form').addEventListener('submit', async e => {
      e.preventDefault();
      const start = document.getElementById('al-f-start').value;
      const end = document.getElementById('al-f-end').value;
      if (start && end && end < start) {
        return App.toast('⚠️ วันสิ้นสุดต้องไม่น้อยกว่าวันเริ่มแสดงครับ');
      }

      const newObj = {
        id: isEdit ? item.id : ('ANN_' + Date.now()),
        title: document.getElementById('al-f-title').value.trim(),
        body: document.getElementById('al-f-body').value.trim(),
        level: document.getElementById('al-f-level').value,
        start_date: start,
        end_date: end,
        is_active: document.getElementById('al-f-active').checked
      };

      const nextList = isEdit
        ? list.map(x => x.id === item.id ? newObj : x)
        : [newObj, ...list];

      await this.saveAnnouncementsList(nextList, isEdit ? 'แก้ไขประกาศเรียบร้อยแล้ว' : 'เพิ่มประกาศใหม่เรียบร้อยแล้ว');
    });
  },

  async toggleAnnouncement(id) {
    const list = this.getAnnouncements();
    const nextList = list.map(x => x.id === id ? { ...x, is_active: !x.is_active } : x);
    await this.saveAnnouncementsList(nextList, 'อัปเดตสถานะประกาศเรียบร้อยแล้ว');
  },

  async deleteAnnouncement(id) {
    const ok = await App.confirmDialog('ต้องการลบประกาศนี้ใช่หรือไม่?', 'ยืนยันการลบประกาศ');
    if (!ok) return;
    const list = this.getAnnouncements().filter(x => x.id !== id);
    await this.saveAnnouncementsList(list, 'ลบประกาศเรียบร้อยแล้ว');
  },

  async saveAnnouncementsList(list, successMsg) {
    App.setLoading(true, 'กำลังบันทึกรายการประกาศ...');
    const res = await ApiClient.request('adminSaveAnnouncement', {
      announcements_json: JSON.stringify(list)
    });
    App.setLoading(false);
    if (res.ok) {
      App.closeModal();
      App.toast('✅ ' + successMsg);
      this._adminSubTab = 'ANN';
      App.loadInitData();
    } else {
      App.toast('❌ ' + res.error);
    }
  },

  buildProvinceTrackerHtml(userObj) {
    let childOrgs = App.state.childOrgs || App.state.child_orgs || [];
    if (!childOrgs.length && Array.isArray(App.state.orgs) && userObj && userObj.org_id) {
      childOrgs = App.state.orgs.filter(o => o.parent_org_id === userObj.org_id);
    }
    if (!childOrgs.length) return '';

    const distKpis = (App.state.kpis || []).filter(k =>
      String(k.reporter_scope || '').toUpperCase().split(',').map(s => s.trim()).includes('DISTRICT')
    );
    if (!distKpis.length) return '';

    const subs = App.state.submissions || [];
    const doneStatuses = ['PROVINCE_APPROVED', 'WAIT_REVIEWER', 'WAIT_OPDC', 'CERTIFIED'];

    const waitMaker = [];
    const waitHead = [];
    const waitProvince = [];
    let completedCount = 0;

    childOrgs.forEach(org => {
      const orgSubs = subs.filter(s => s.org_id === org.org_id);
      const pendingMakerKpis = [];
      const pendingHeadKpis = [];
      const pendingProvKpis = [];

      distKpis.forEach(k => {
        const sub = orgSubs.find(s => s.kpi_id === k.kpi_id);
        const st = sub ? String(sub.status || '').trim() : 'MISSING';
        if (doneStatuses.includes(st)) return;
        if (st === 'WAIT_PROVINCE') pendingProvKpis.push(k.kpi_id);
        else if (st === 'WAIT_HEAD') pendingHeadKpis.push(k.kpi_id);
        else pendingMakerKpis.push(k.kpi_id);
      });

      if (!pendingMakerKpis.length && !pendingHeadKpis.length && !pendingProvKpis.length) {
        completedCount++;
      } else {
        if (pendingMakerKpis.length) waitMaker.push({ name: org.org_name, kpis: pendingMakerKpis });
        if (pendingHeadKpis.length) waitHead.push({ name: org.org_name, kpis: pendingHeadKpis });
        if (pendingProvKpis.length) waitProvince.push({ name: org.org_name, kpis: pendingProvKpis });
      }
    });

    const total = childOrgs.length;
    const pendingTotal = total - completedCount;

    const roundLabel = App.getRoundLabel(App.state.reportRound);
    const lines = [
      `📢 ติดตามการรายงานผล KPI ปีงบประมาณ ${App.state.fiscalYear} (${roundLabel})`,
      `✅ ส่งและผ่านการตรวจครบแล้ว: ${completedCount}/${total} อำเภอ`
    ];
    if (waitMaker.length) {
      lines.push(`\n🔴 ยังไม่ส่ง/บันทึกร่างไว้ (${waitMaker.length} แห่ง — ฝาก จนท.อำเภอเร่งส่ง):`);
      waitMaker.forEach((x, i) => lines.push(`${i + 1}. ${x.name} (${x.kpis.join(', ')})`));
    }
    if (waitHead.length) {
      lines.push(`\n🟠 รอ ผอ.อำเภอเห็นชอบ (${waitHead.length} แห่ง — ฝากเรียน ผอ.กดเห็นชอบ):`);
      waitHead.forEach((x, i) => lines.push(`${i + 1}. ${x.name} (${x.kpis.join(', ')})`));
    }
    if (waitProvince.length) {
      lines.push(`\n🟡 ส่งมาแล้ว อยู่ระหว่างจังหวัดตรวจรับรอง (${waitProvince.length} แห่ง):`);
      waitProvince.forEach((x, i) => lines.push(`${i + 1}. ${x.name} (${x.kpis.join(', ')})`));
    }
    this._lastLineText = lines.join('\n');

    return `
      <details class="al-prov-card">
        <summary class="al-prov-summary">
          <div>
            <strong>ติดตามสถานะอำเภอในสังกัด:</strong>
            ส่งครบแล้ว <span class="badge badge-green">${completedCount}/${total} แห่ง</span>
            ${pendingTotal > 0 ? `| ค้างดำเนินการ <span class="badge badge-amber">${pendingTotal} แห่ง</span>` : '| <strong style="color:#166534;">ครบทุกอำเภอแล้ว 🎉</strong>'}
            ${waitProvince.length ? ` (รอจังหวัดตรวจเอง <strong>${waitProvince.length}</strong> แห่ง)` : ''}
          </div>
          <span class="al-prov-toggle">คลิกดูรายชื่ออำเภอ ▾</span>
        </summary>
        <div class="al-prov-body">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <small style="color:var(--muted);">แยกกลุ่มตามจุดที่งานค้าง เพื่อให้ติดตามได้ถูกคน</small>
            <button type="button" class="btn btn-primary btn-sm" onclick="AlertsUI.copyLineSummary()">📋 คัดลอกรายชื่อค้างส่ง ไปวางใน LINE</button>
          </div>
          <div class="al-prov-grid">
            <div class="al-prov-col">
              <div class="al-prov-col-head" style="color:#991B1B;">🔴 ตาม จนท.อำเภอ (${waitMaker.length})</div>
              ${waitMaker.length ? waitMaker.map(x => `<div class="al-prov-item">${this.esc(x.name)} <small>(${x.kpis.join(', ')})</small></div>`).join('') : '<div class="al-prov-empty">ไม่มีรายการค้าง</div>'}
            </div>
            <div class="al-prov-col">
              <div class="al-prov-col-head" style="color:#9A3412;">🟠 ตาม ผอ.อำเภอ (${waitHead.length})</div>
              ${waitHead.length ? waitHead.map(x => `<div class="al-prov-item">${this.esc(x.name)} <small>(${x.kpis.join(', ')})</small></div>`).join('') : '<div class="al-prov-empty">ไม่มีรายการค้าง</div>'}
            </div>
            <div class="al-prov-col">
              <div class="al-prov-col-head" style="color:#1E40AF;">🟡 ค้างโต๊ะจังหวัดตรวจ (${waitProvince.length})</div>
              ${waitProvince.length ? waitProvince.map(x => `<div class="al-prov-item">${this.esc(x.name)} <small>(${x.kpis.join(', ')})</small></div>`).join('') : '<div class="al-prov-empty">ตรวจครบแล้ว</div>'}
            </div>
          </div>
        </div>
      </details>
    `;
  },

  async copyLineSummary() {
    if (!this._lastLineText) return;
    try {
      await navigator.clipboard.writeText(this._lastLineText);
      App.toast('✅ คัดลอกรายชื่ออำเภอค้างส่งแล้ว นำไปกดวางในกลุ่ม LINE ได้เลยครับ');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = this._lastLineText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      App.toast('✅ คัดลอกรายชื่ออำเภอค้างส่งแล้ว นำไปกดวางในกลุ่ม LINE ได้เลยครับ');
    }
  }
};

window.AlertsUI = AlertsUI;
(function hookAlertsToApp() {
  const bind = () => {
    if (typeof App !== 'undefined' && typeof App.renderActiveTab === 'function' && !App._alertsHooked) {
      const origRender = App.renderActiveTab.bind(App);
      App.renderActiveTab = function(...args) {
        origRender(...args);
        AlertsUI.renderAll();
      };
      App._alertsHooked = true;
    }
  };
  bind();
  document.addEventListener('DOMContentLoaded', bind);
})();
