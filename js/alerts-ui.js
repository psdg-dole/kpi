/**
 * ============================================================================
 * DOLE KPI System - Announcement Banner, Countdown & Province District Tracker
 * ระบบแถบประกาศ กพร. + นับถอยหลังวันปิดระบบ + กล่องติดตามอำเภอค้างส่ง (คัดลอกส่ง LINE)
 * ============================================================================
 */
const AlertsUI = {
  _lastLineText: '',

  esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  getRoot() {
    let root = document.getElementById('alerts-banner-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'alerts-banner-root';
      const anchor = document.querySelector('.tabs, .nav-tabs, .tab-bar, #tab-report, main');
      if (anchor && anchor.parentNode) {
        if (anchor.tagName === 'MAIN') anchor.prepend(root);
        else anchor.parentNode.insertBefore(root, anchor);
      } else {
        const appScreen = document.getElementById('app-screen') || document.body;
        appScreen.prepend(root);
      }
    }
    return root;
  },

  renderAll() {
    const root = this.getRoot();
    if (!root) return;

    const cfg = App.state.config || {};
    const htmlParts = [];

    // 1. แถบนับถอยหลังวันปิดระบบ + ข่าวประชาสัมพันธ์จาก กพร.
    const bannerHtml = this.buildBannerHtml(cfg);
    if (bannerHtml) htmlParts.push(bannerHtml);

    // 2. กล่องติดตามอำเภอค้างส่ง (แสดงเฉพาะระดับจังหวัด)
    if (App.state.user && App.state.user.org_level === 'PROVINCE') {
      const provHtml = this.buildProvinceTrackerHtml();
      if (provHtml) htmlParts.push(provHtml);
    }

    root.innerHTML = htmlParts.join('');

    // 3. เด้ง Popup เฉพาะข่าวระดับ "ด่วนมาก" แค่ 1 ครั้งต่อ 1 ประกาศ (ไม่เด้งชนหน้าบังคับเปลี่ยน PIN)
    this.maybeShowUrgentPopup(cfg);
  },

  buildBannerHtml(cfg) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // ตรวจวันปิดรับรายงาน (Countdown)
    let deadlineBadge = '';
    let countdownUrgency = '';
    if (cfg.deadline_date) {
      const dl = new Date(cfg.deadline_date + 'T00:00:00');
      if (!isNaN(dl.getTime())) {
        const diffDays = Math.ceil((dl - today) / 86400000);
        if (diffDays > 7) {
          deadlineBadge = `<span class="al-dl-badge al-dl-info">กำหนดปิดระบบ: ${this.esc(cfg.deadline_date)} (เหลือ ${diffDays} วัน)</span>`;
        } else if (diffDays > 3) {
          deadlineBadge = `<span class="al-dl-badge al-dl-warn">⏳ เหลือเวลาอีก ${diffDays} วัน (ปิดระบบ ${this.esc(cfg.deadline_date)})</span>`;
          countdownUrgency = 'WARN';
        } else if (diffDays > 0) {
          deadlineBadge = `<span class="al-dl-badge al-dl-urgent">🚨 โค้งสุดท้าย! เหลืออีก ${diffDays} วัน (ปิดระบบ ${this.esc(cfg.deadline_date)})</span>`;
          countdownUrgency = 'URGENT';
        } else if (diffDays === 0) {
          deadlineBadge = `<span class="al-dl-badge al-dl-urgent">🚨 วันสุดท้ายของการส่งรายงาน! (${this.esc(cfg.deadline_date)})</span>`;
          countdownUrgency = 'URGENT';
        } else {
          deadlineBadge = `<span class="al-dl-badge al-dl-closed">🔒 เลยกำหนดปิดรับรายงานแล้ว (${this.esc(cfg.deadline_date)})</span>`;
        }
      }
    }

    // ตรวจประกาศประชาสัมพันธ์
    const enabled = String(cfg.announce_enabled || '').toUpperCase() === 'TRUE';
    let showAnnounce = enabled && (cfg.announce_title || cfg.announce_body);
    if (showAnnounce && cfg.announce_expire) {
      const exp = new Date(cfg.announce_expire + 'T23:59:59');
      if (!isNaN(exp.getTime()) && new Date() > exp) showAnnounce = false;
    }

    if (!deadlineBadge && !showAnnounce) return '';

    const level = showAnnounce ? String(cfg.announce_level || 'INFO').toUpperCase() : (countdownUrgency || 'INFO');
    const levelClass = level === 'URGENT' ? 'al-urgent' : (level === 'WARN' ? 'al-warn' : 'al-info');
    const icon = level === 'URGENT' ? '🚨' : (level === 'WARN' ? '⚠️' : '📢');

    return `
      <div class="al-banner ${levelClass}">
        <div class="al-banner-top">
          <div class="al-banner-title">
            <span>${icon}</span>
            <span>${showAnnounce ? this.esc(cfg.announce_title || 'ประกาศจาก กพร.') : 'แจ้งกำหนดการส่งรายงานผลตัวชี้วัด'}</span>
          </div>
          ${deadlineBadge}
        </div>
        ${showAnnounce && cfg.announce_body ? `<div class="al-banner-body">${this.esc(cfg.announce_body).replace(/\n/g, '<br>')}</div>` : ''}
      </div>
    `;
  },

  maybeShowUrgentPopup(cfg) {
    if (App.state.mustChangePin) return; // ไม่แย่งหน้าต่างบังคับเปลี่ยน PIN
    const enabled = String(cfg.announce_enabled || '').toUpperCase() === 'TRUE';
    if (!enabled || String(cfg.announce_level || '').toUpperCase() !== 'URGENT') return;
    if (!cfg.announce_title && !cfg.announce_body) return;

    if (cfg.announce_expire) {
      const exp = new Date(cfg.announce_expire + 'T23:59:59');
      if (!isNaN(exp.getTime()) && new Date() > exp) return;
    }

    const annId = cfg.announce_id || 'DEFAULT';
    const seenKey = 'DOLE_SEEN_ANN_' + annId;
    if (localStorage.getItem(seenKey)) return;

    localStorage.setItem(seenKey, '1');
    const html = `
      <div style="background:#FEF2F2; border:1px solid #FECACA; border-radius:10px; padding:14px; color:#991B1B; margin-bottom:14px;">
        <div style="font-weight:700; font-size:15px; margin-bottom:6px;">🚨 ${this.esc(cfg.announce_title || 'ประกาศด่วนจาก กพร.')}</div>
        <div style="font-size:14px; line-height:1.6;">${this.esc(cfg.announce_body || '').replace(/\n/g, '<br>')}</div>
      </div>
      <button class="btn btn-primary btn-full" onclick="App.closeModal()">รับทราบ</button>
    `;
    App.openModal('ประกาศสำคัญจากกลุ่มพัฒนาระบบบริหาร (กพร.)', html);
  },

  buildProvinceTrackerHtml() {
    let childOrgs = App.state.childOrgs || App.state.child_orgs || [];
    if (!childOrgs.length && Array.isArray(App.state.orgs) && App.state.user) {
      childOrgs = App.state.orgs.filter(o => o.parent_org_id === App.state.user.org_id);
    }

    const distKpis = (App.state.kpis || []).filter(k =>
      String(k.reporter_scope || '').toUpperCase().split(',').map(s => s.trim()).includes('DISTRICT')
    );
    if (!distKpis.length) return '';

    const subs = App.state.submissions || [];
    const doneStatuses = ['PROVINCE_APPROVED', 'WAIT_REVIEWER', 'WAIT_OPDC', 'CERTIFIED'];

    const waitMaker = [];    // 1. ยังไม่กรอก / ร่าง / ถูกส่งกลับ
    const waitHead = [];     // 2. รอ ผอ.อำเภอเห็นชอบ
    const waitProvince = []; // 3. ส่งมาแล้ว รอจังหวัดตรวจเอง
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

    // เตรียมข้อความพร้อมคัดลอกส่งเข้ากลุ่ม LINE จังหวัด
    const roundLabel = App.state.reportRound === '12M' ? 'รอบ 12 เดือน' : 'รอบ 9 เดือน';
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
  },

  openAdminModal() {
    const cfg = App.state.config || {};
    const enabled = String(cfg.announce_enabled || '').toUpperCase() === 'TRUE';
    const level = String(cfg.announce_level || 'INFO').toUpperCase();

    const html = `
      <form id="al-admin-form">
        <div class="form-group">
          <label>กำหนดวันปิดรับรายงาน (ระบบจะนับถอยหลังให้อัตโนมัติ)</label>
          <input id="al-deadline" type="date" class="input-control" value="${this.esc(cfg.deadline_date || '')}" />
          <small style="color:var(--muted);">เหลือ ≤ 7 วันแถบจะเป็นสีเหลือง | เหลือ ≤ 3 วันแถบจะเป็นสีแดง (เว้นว่างได้หากยังไม่กำหนด)</small>
        </div>
        <hr style="border:none; border-top:1px solid #E2E8F0; margin:14px 0;" />
        <div class="form-group">
          <label style="font-weight:700; cursor:pointer;">
            <input type="checkbox" id="al-enabled" ${enabled ? 'checked' : ''} /> เปิดแสดงข่าวประชาสัมพันธ์หน้าแรก
          </label>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-group">
            <label>ระดับความสำคัญ</label>
            <select id="al-level" class="input-control">
              <option value="INFO" ${level === 'INFO' ? 'selected' : ''}>ทั่วไป (แถบสีฟ้า)</option>
              <option value="WARN" ${level === 'WARN' ? 'selected' : ''}>แจ้งเตือน (แถบสีเหลือง)</option>
              <option value="URGENT" ${level === 'URGENT' ? 'selected' : ''}>ด่วนมาก (แถบสีแดง + เด้ง Popup 1 ครั้ง)</option>
            </select>
          </div>
          <div class="form-group">
            <label>วันหมดอายุประกาศ (ซ่อนเองอัตโนมัติ)</label>
            <input id="al-expire" type="date" class="input-control" value="${this.esc(cfg.announce_expire || '')}" />
          </div>
        </div>
        <div class="form-group">
          <label>หัวข้อประกาศ</label>
          <input id="al-title" class="input-control" placeholder="เช่น แจ้งกำหนดการรายงานผลตัวชี้วัดรอบ 9 เดือน" value="${this.esc(cfg.announce_title || '')}" />
        </div>
        <div class="form-group">
          <label>รายละเอียดข้อความ</label>
          <textarea id="al-body" rows="4" class="input-control" placeholder="พิมพ์รายละเอียดหรือช่องทางติดต่อสอบถาม กพร. ...">${this.esc(cfg.announce_body || '')}</textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-full">บันทึกประกาศและวันปิดระบบ</button>
      </form>
    `;

    App.openModal('จัดการประกาศประชาสัมพันธ์ & วันปิดระบบ', html);
    document.getElementById('al-admin-form').addEventListener('submit', async e => {
      e.preventDefault();
      App.setLoading(true, 'กำลังบันทึกประกาศ...');
      const res = await ApiClient.request('adminSaveAnnouncement', {
        deadline_date: document.getElementById('al-deadline').value,
        announce_enabled: document.getElementById('al-enabled').checked,
        announce_level: document.getElementById('al-level').value,
        announce_expire: document.getElementById('al-expire').value,
        announce_title: document.getElementById('al-title').value.trim(),
        announce_body: document.getElementById('al-body').value.trim()
      });
      App.setLoading(false);
      if (res.ok) {
        App.closeModal();
        App.toast('✅ ' + res.message);
        App.loadInitData();
      } else {
        App.toast('❌ ' + res.error);
      }
    });
  }
};
