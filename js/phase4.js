/**
 * ============================================================================
 * DOLE KPI System - Phase 4 Module
 * 1) ระบบรวมยอดระดับอำเภอขึ้นจังหวัด (Raw Sum Roll-up)
 * 2) ฟอร์มรายงานความเสี่ยงตัวชี้วัด (ส่วนที่ 4)
 * 3) ระบบพิมพ์แบบรับรองผลการดำเนินงาน PDF (ส่วนที่ 5)
 * ============================================================================
 */

const Phase4 = {
  /* ==================== 1. จังหวัดตรวจและรวมยอดอำเภอ ==================== */
  renderProvinceRollupTab() {
    const el = document.getElementById('tab-rollup');
    const rollupKpis = App.state.kpis.filter(k =>
      (k.rollup_mode && k.rollup_mode !== 'NONE') ||
      String(k.reporter_scope || '').toUpperCase().split(',').map(s => s.trim()).includes('DISTRICT')
    );
    const districts = App.state.childOrgs || [];
    const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    if (!rollupKpis.length || !districts.length) {
      el.innerHTML = '<div class="kpi-card">ไม่มีตัวชี้วัดที่ต้องเห็นชอบหรือรวมยอดจากระดับอำเภอในขณะนี้ครับ</div>';
      return;
    }

    const provTools = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
        <h3 style="margin:0; color:var(--navy);">เห็นชอบและรวมยอดระดับอำเภอ / สถาบันเฉพาะด้าน</h3>
        <button class="btn btn-outline btn-sm" onclick="App.openResetPinModal(true)">รีเซ็ต PIN อำเภอในสังกัด</button>
      </div>
    `;

    el.innerHTML = provTools + rollupKpis.map(kpi => {
      const hasRollup = kpi.rollup_mode && kpi.rollup_mode !== 'NONE';
      const distRows = districts.map(d => {
        const dId = String(d.org_id || '').trim();
        const sub = App.state.submissions.find(s => String(s.org_id || '').trim() === dId && s.kpi_id === kpi.kpi_id);
        const st = KpiEngine.getStatusBadge(sub ? sub.status : '');
        const canReview = sub && sub.status === 'WAIT_PROVINCE';
        return `
          <tr>
            <td>
              ${sub
                ? `<a href="javascript:void(0)" onclick="App.openSubmissionDetailModal('${esc(sub.sub_id)}')" style="font-weight:700; color:var(--navy); text-decoration:none;" title="คลิกเพื่อดูข้อมูลดิบที่กรอก">${esc(d.org_name)}</a>`
                : `<strong>${esc(d.org_name)}</strong>`}
              <div style="font-size:11.5px; color:var(--muted);">${esc(dId)}</div>
            </td>
            <td>${sub ? `${esc(sub.result_value)} ${esc(kpi.unit_label)}` : '-'}</td>
            <td><span class="badge ${st.cls}">${st.text}</span></td>
            <td style="white-space:nowrap;">
              <div style="display:flex; gap:4px; flex-wrap:wrap; align-items:center;">
                ${sub ? `<button class="btn btn-outline btn-sm" onclick="App.openSubmissionDetailModal('${esc(sub.sub_id)}')">🔍 ดูข้อมูล</button>` : '-'}
                ${canReview ? (App.isSubPending(sub.sub_id)
                  ? '<span class="badge badge-amber">⏳ กำลังประมวลผล...</span>'
                  : `<button class="btn btn-success btn-sm" onclick="App.decideSubmission('${esc(sub.sub_id)}', 'APPROVE')">เห็นชอบ</button>
                     <button class="btn btn-danger btn-sm" onclick="App.decideSubmission('${esc(sub.sub_id)}', 'REJECT')">ส่งกลับ</button>`
                ) : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('');

      const approvedCount = districts.filter(d => {
        const dId = String(d.org_id || '').trim();
        const s = App.state.submissions.find(x => String(x.org_id || '').trim() === dId && x.kpi_id === kpi.kpi_id);
        return s && s.status === 'PROVINCE_APPROVED';
      }).length;
      const allApproved = districts.length > 0 && approvedCount === districts.length;

      return `
        <div class="kpi-card" style="margin-bottom:18px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
            <div>
              <strong style="color:var(--navy);">${esc(kpi.kpi_id)}: ${esc(kpi.kpi_name)}</strong>
              <div style="font-size:13px; color:var(--muted);">จังหวัดเห็นชอบแล้ว ${approvedCount} / ${districts.length} แห่ง</div>
            </div>
            ${hasRollup ? `
              <button class="btn ${allApproved ? 'btn-primary' : 'btn-outline'} btn-sm" ${allApproved ? '' : 'disabled'} onclick="Phase4.applyRollupToProvince('${esc(kpi.kpi_id)}')">
                ${allApproved ? '✅ รวมยอดดิบจากอำเภอขึ้นรายงานจังหวัด' : `🔒 รอเห็นชอบครบทุกอำเภอ (${approvedCount}/${districts.length})`}
              </button>
            ` : ''}
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>สถานศึกษา / อำเภอ</th><th>ผลลัพธ์</th><th>สถานะ</th><th>พิจารณา</th></tr></thead>
              <tbody>${distRows}</tbody>
            </table>
          </div>
        </div>
      `;
    }).join('');
  },

  /**
   * รวมตัวตั้ง-ตัวหารดิบของทุกอำเภอที่จังหวัดเห็นชอบครบทุกแห่งแล้ว แล้วเปิดหน้าต่างกรอกผลของจังหวัดทันที
   */
  applyRollupToProvince(kpiId) {
    const kpi = App.state.kpis.find(k => k.kpi_id === kpiId);
    const districts = App.state.childOrgs || [];
    const fields = JSON.parse(kpi.input_config_json || '[]');

    const approvedSubs = districts
      .map(d => App.state.submissions.find(s => String(s.org_id || '').trim() === String(d.org_id || '').trim() && s.kpi_id === kpiId && s.status === 'PROVINCE_APPROVED'))
      .filter(Boolean);

    if (approvedSubs.length < districts.length) {
      return App.toast(`⚠️ ยังเห็นชอบอำเภอไม่ครบทุกแห่ง (${approvedSubs.length}/${districts.length} แห่ง) กรุณาตรวจสอบให้ครบก่อนรวมยอดครับ`);
    }

    // รวมตัวเลขดิบแต่ละฟิลด์ (ไม่นำค่าร้อยละมาเฉลี่ยเด็ดขาด)
    const summedInputs = {};
    fields.forEach(f => {
      if (f.type === 'number') {
        const total = approvedSubs.reduce((acc, s) => {
          const inp = JSON.parse(s.inputs_json || '{}');
          return acc + (Number(inp[f.key]) || 0);
        }, 0);
        summedInputs[f.key] = kpi.rollup_mode === 'AVG' ? Number((total / approvedSubs.length).toFixed(2)) : total;
      }
    });

    // เปิดหน้าต่างกรอกรายงานของจังหวัด แล้วหยอดตัวเลขรวมดิบใส่ช่องให้ทันที
    App.openReportModal(kpiId);
    setTimeout(() => {
      document.querySelectorAll('.kpi-input').forEach(el => {
        if (summedInputs[el.dataset.key] !== undefined) {
          el.value = summedInputs[el.dataset.key];
          el.dispatchEvent(new Event('input'));
        }
      });
      App.toast(`✅ ดึงยอดรวมดิบครบทั้ง ${approvedSubs.length} อำเภอเรียบร้อย ตรวจสอบแล้วกดส่งเสนอ ผอ.จังหวัด ได้เลยครับ`);
    }, 80);
  },

  /* ==================== 2. ฟอร์มรายงานความเสี่ยง (ส่วนที่ 4) ==================== */
  renderRiskTab() {
    const el = document.getElementById('tab-risk');
    const myOrgId = App.state.user.org_id;
    const myRisks = (App.state.risks || []).filter(r => r.org_id === myOrgId);
    const org = App.state.org || {};

    el.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
        <div>
          <h3 style="margin:0; color:var(--navy);">ส่วนที่ 4: รายงานความเสี่ยงตัวชี้วัด (ถ้ามี)</h3>
          <small style="color:var(--muted);">บันทึกเฉพาะตัวชี้วัดที่คาดว่าไม่สามารถบรรลุค่าเป้าหมายขั้นต้นในรอบ 12 เดือน</small>
        </div>
        <button class="btn btn-primary" onclick="Phase4.openRiskModal()">+ บันทึกความเสี่ยงตัวชี้วัด</button>
      </div>
      <div class="grid-cards">
        ${myRisks.length ? myRisks.map(r => `
          <div class="kpi-card">
            <div>
              <div class="kpi-meta"><strong>${r.kpi_id}</strong><span class="badge badge-red">มีความเสี่ยง</span></div>
              <p style="font-size:14px; margin:8px 0;"><strong>สาเหตุ:</strong> ${r.risk_cause}</p>
              <p style="font-size:14px; margin:6px 0;"><strong>ผลกระทบ:</strong> ${r.risk_impact}</p>
              <p style="font-size:14px; margin:6px 0;"><strong>มาตรการควบคุม:</strong> ${r.control_measure}</p>
              <small style="color:var(--muted);">ผู้บริหารความเสี่ยง: ${r.risk_owner_name} | ระยะเวลา: ${r.action_period}</small>
            </div>
            <button class="btn btn-outline btn-sm btn-full" style="margin-top:12px;" onclick="Phase4.openRiskModal('${r.kpi_id}')">แก้ไขข้อมูลความเสี่ยง</button>
          </div>
        `).join('') : '<div class="kpi-card">ยังไม่มีรายการความเสี่ยงตัวชี้วัดที่บันทึกไว้</div>'}
      </div>
    `;
  },

  openRiskModal(editKpiId = '') {
    const org = App.state.org || {};
    const existing = (App.state.risks || []).find(r => r.org_id === App.state.user.org_id && r.kpi_id === editKpiId) || {};

    const kpiOptions = App.state.kpis.map(k =>
      `<option value="${k.kpi_id}" ${k.kpi_id === editKpiId ? 'selected' : ''}>${k.kpi_id}: ${k.kpi_name}</option>`
    ).join('');

    const html = `
      <form id="risk-form">
        <div class="form-group"><label>เลือกตัวชี้วัดที่มีความเสี่ยง</label><select id="rk-kpi" class="input-control">${kpiOptions}</select></div>
        <div class="form-group"><label>สาเหตุความเสี่ยง</label><textarea id="rk-cause" rows="2" class="input-control" required>${existing.risk_cause || ''}</textarea></div>
        <div class="form-group"><label>ผลกระทบที่อาจเกิดขึ้น</label><textarea id="rk-impact" rows="2" class="input-control" required>${existing.risk_impact || ''}</textarea></div>
        <div class="form-group"><label>มาตรการควบคุม</label><textarea id="rk-measure" rows="2" class="input-control" required>${existing.control_measure || ''}</textarea></div>
        <div class="form-group"><label>ผู้บริหารความเสี่ยง (ดึงจากโปรไฟล์ ผอ. อัตโนมัติ)</label><input id="rk-owner" class="input-control" value="${existing.risk_owner_name || org.director_name || ''}" required /></div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-group"><label>ตำแหน่ง</label><input id="rk-pos" class="input-control" value="${existing.risk_owner_position || org.director_position || ''}" required /></div>
          <div class="form-group"><label>มือถือ</label><input id="rk-phone" class="input-control" value="${existing.risk_owner_phone || org.director_phone || ''}" required /></div>
        </div>
        <div class="form-group"><label>ระยะเวลาดำเนินการ</label><input id="rk-period" class="input-control" placeholder="เช่น 1 มิ.ย. 2569 - 30 ก.ย. 2569" value="${existing.action_period || ''}" required /></div>
        <button type="submit" class="btn btn-primary btn-full">บันทึกรายงานความเสี่ยง</button>
      </form>
    `;

    App.openModal('บันทึกความเสี่ยงตัวชี้วัด (ส่วนที่ 4)', html);
    document.getElementById('risk-form').addEventListener('submit', async e => {
      e.preventDefault();
      App.setLoading(true, 'กำลังส่งข้อมูลความเสี่ยงเข้าคิว...');
      const res = await ApiClient.request('saveRiskReport', {
        fiscal_year: App.state.fiscalYear,
        report_round: App.state.reportRound,
        kpi_id: document.getElementById('rk-kpi').value,
        risk_cause: document.getElementById('rk-cause').value.trim(),
        risk_impact: document.getElementById('rk-impact').value.trim(),
        control_measure: document.getElementById('rk-measure').value.trim(),
        risk_owner_name: document.getElementById('rk-owner').value.trim(),
        risk_owner_position: document.getElementById('rk-pos').value.trim(),
        risk_owner_phone: document.getElementById('rk-phone').value.trim(),
        action_period: document.getElementById('rk-period').value.trim()
      });
      App.setLoading(false);
      if (res.ok) {
        App.closeModal();
        const rkKpi = document.getElementById('rk-kpi').value;
        App.trackQueuedAction({
          queue_id: res.queue_id,
          action_type: 'SAVE_RISK',
          kpi_id: rkKpi,
          label: 'บันทึกความเสี่ยงตัวชี้วัด ' + rkKpi
        });
        App.toast('✅ บันทึกความเสี่ยงเข้าคิวเรียบร้อยแล้ว (อัปเดตภายใน 1 นาที)');
      } else App.toast('❌ ' + res.error);
    });
  },

  /* ==================== 3. พิมพ์แบบรับรองผล PDF (ส่วนที่ 5) ==================== */
  printOfficialReport() {
    const u = App.state.user;
    const org = App.state.org || {};
    const mySubs = App.state.submissions.filter(s => s.org_id === u.org_id);
    const myRisks = (App.state.risks || []).filter(r => r.org_id === u.org_id);
    const roundText = App.getRoundLabel(App.state.reportRound, true);

    let totalWeighted = 0;
    const tableRows = App.state.kpis.map(kpi => {
      const sub = mySubs.find(s => s.kpi_id === kpi.kpi_id);
      const wScore = sub ? Number(sub.weighted_score || 0) : 0;
      totalWeighted += wScore;
      return `
        <tr>
          <td style="text-align:center;">${kpi.kpi_id}</td>
          <td>${kpi.kpi_name}</td>
          <td style="text-align:center;">${kpi.kpi_type === 'MONITOR' ? 'ติดตามผล' : kpi.weight}</td>
          <td style="text-align:center;">${sub ? sub.result_value + ' ' + kpi.unit_label : '-'}</td>
          <td style="text-align:center;">${sub ? sub.achievement_level : 'ยังไม่รายงาน'}</td>
          <td style="text-align:right;"><strong>${kpi.kpi_type === 'MONITOR' ? '-' : wScore.toFixed(2)}</strong></td>
        </tr>
      `;
    }).join('');

    const riskHtml = myRisks.length ? `
      <h4 style="margin:18px 0 6px;">ส่วนที่ 4 ความเสี่ยงตัวชี้วัด</h4>
      <table class="print-table">
        <thead><tr><th>รหัส</th><th>สาเหตุความเสี่ยง</th><th>มาตรการควบคุม</th><th>ระยะเวลา</th></tr></thead>
        <tbody>${myRisks.map(r => `<tr><td>${r.kpi_id}</td><td>${r.risk_cause}</td><td>${r.control_measure}</td><td>${r.action_period}</td></tr>`).join('')}</tbody>
      </table>
    ` : '';

    const todayTh = new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
    const printArea = document.getElementById('print-area');
    printArea.innerHTML = `
      <div class="print-sheet">
        <div style="text-align:center; margin-bottom:14px;">
          <h2 style="margin:0; font-size:18px;">แบบรายงานผลการดำเนินงานตามตัวชี้วัดการประเมินการปฏิบัติราชการระดับหน่วยงาน</h2>
          <p style="margin:4px 0;">กรมส่งเสริมการเรียนรู้ ประจำปีงบประมาณ พ.ศ. ${App.state.fiscalYear} | ${roundText}</p>
        </div>

        <h4 style="margin:12px 0 6px;">ส่วนที่ 1 ข้อมูลพื้นฐาน</h4>
        <table class="print-table">
          <tr><td style="width:28%;"><strong>ชื่อหน่วยงาน</strong></td><td>${org.org_name || u.org_name}</td></tr>
          <tr><td><strong>ผู้บันทึก/พิมพ์รายงาน</strong></td><td>${u.full_name} (${u.position || '-'})</td></tr>
          <tr><td><strong>วันที่พิมพ์เอกสาร</strong></td><td>${todayTh}</td></tr>
        </table>

        <h4 style="margin:16px 0 6px;">ส่วนที่ 3 สรุปผลการดำเนินงาน</h4>
        <table class="print-table">
          <thead>
            <tr>
              <th style="width:10%;">รหัส</th><th>ชื่อตัวชี้วัด</th><th style="width:10%;">น้ำหนัก</th>
              <th style="width:14%;">ผลงาน</th><th style="width:18%;">สรุปผล</th><th style="width:12%;">คะแนนถ่วงน้ำหนัก</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
            <tr>
              <td colspan="5" style="text-align:right;"><strong>คะแนนรวมทั้งสิ้น (เต็ม 100 คะแนน)</strong></td>
              <td style="text-align:right;"><strong>${totalWeighted.toFixed(2)}</strong></td>
            </tr>
          </tbody>
        </table>

        ${riskHtml}

        <div class="print-cert-box">
          <h4 style="margin:0 0 8px;">ส่วนที่ 5 การรับรองข้อมูล (คำรับรองของหัวหน้าส่วนราชการ)</h4>
          <p style="text-indent:36px; margin:0 0 28px; line-height:1.8;">
            ข้าพเจ้า <strong>${org.director_name || '.....................................................'}</strong>
            ตำแหน่ง <strong>${org.director_position || '.....................................................'}</strong>
            ขอรับรองว่าข้อมูลทุกตัวชี้วัดมีหลักฐานอ้างอิงสามารถตรวจสอบได้ ไม่มีการบิดเบือนหรือปรับแก้ข้อมูลภายหลังครบกำหนด
            และยินยอมให้ตรวจสอบเพิ่มเติมได้ทุกกรณี
          </p>
          <div style="width:320px; margin-left:auto; text-align:center; line-height:2;">
            <div>ลงชื่อ ....................................................................</div>
            <div>( ${org.director_name || '.....................................................'} )</div>
            <div>ตำแหน่ง ${org.director_position || '.....................................................'}</div>
            <div>วันที่ ......... / ......................... / ...............</div>
          </div>
        </div>
      </div>
    `;

    window.print();
  }
};
