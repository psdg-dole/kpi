/**
 * ============================================================================
 * DOLE KPI System - Visual KPI Builder + AI Auto-Generator
 * หน้าจอสร้าง/แก้ไขตัวชี้วัดแบบไม่ต้องพิมพ์โค้ด JSON
 * ============================================================================
 */
const KpiBuilder = {
  fields: [],
  activeFormulaId: 'kb-f9',
  isEdit: false,

  esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  open(editKpiId = '', targetYear = null) {
    const fy = Number(targetYear || App.state.adminFilterYear || App.state.fiscalYear || 2569);
    const pool = (App.state.allKpis && App.state.allKpis.length) ? App.state.allKpis : (App.state.kpis || []);
    const k = editKpiId
      ? (pool.find(x => String(x.kpi_id) === String(editKpiId) && Number(x.fiscal_year) === fy)
        || pool.find(x => String(x.kpi_id) === String(editKpiId))
        || {})
      : {};
    const formYear = Number(k.fiscal_year || fy);
    this.isEdit = Boolean(editKpiId);
    const isActive = this.isEdit ? (k.is_active === true || String(k.is_active).toUpperCase() === 'TRUE') : true;

    try {
      this.fields = JSON.parse(k.input_config_json || '[]');
    } catch {
      this.fields = [];
    }
    if (!this.fields.length) {
      this.fields = [
        { key: 'passed', label: 'ผลงานที่ทำได้ (ตัวตั้ง)', type: 'number', required: true },
        { key: 'total', label: 'กลุ่มเป้าหมายทั้งหมด (ตัวหาร)', type: 'number', required: true }
      ];
    }

    const scopes = String(k.reporter_scope || 'PROVINCE,REGION,CENTRAL')
      .split(',').map(s => s.trim().toUpperCase());

    const allOrgs = App.state.childOrgs || App.state.child_orgs || [];
    const centralOrgs = allOrgs
      .filter(o => String(o.org_level || '').trim().toUpperCase() === 'CENTRAL')
      .sort((a, b) => String(a.org_name || '').localeCompare(String(b.org_name || ''), 'th'));
    const curRev = String(k.reviewer_unit_code || '').trim();
    const hasCurInCentral = !curRev || centralOrgs.some(o => String(o.org_id || '').trim() === curRev);
    const revOptionsHtml = `
      <option value="">-- ไม่มีหน่วยกำกับฯ (ส่งตรง กพร.) --</option>
      ${!hasCurInCentral ? `<option value="${this.esc(curRev)}" selected>${this.esc(curRev)} (รหัสเดิม)</option>` : ''}
      ${centralOrgs.map(o => {
        const oid = String(o.org_id || '').trim();
        return `<option value="${this.esc(oid)}" ${curRev === oid ? 'selected' : ''}>${this.esc(o.org_name)} (${this.esc(oid)})</option>`;
      }).join('')}
    `;

    const html = `
      <form id="kb-form" class="kb-wrap">
        <!-- กล่อง AI สร้างโครงสร้างอัตโนมัติ -->
        <div class="kb-ai-box">
          <div class="kb-ai-title">✨ สร้างโครงสร้างอัตโนมัติจากคำอธิบาย (AI)</div>
          <textarea id="kb-ai-desc" rows="2" class="input-control" placeholder="วางคำอธิบายตัวชี้วัด สูตรคำนวณ และเกณฑ์คะแนนจากไฟล์ Word/PDF ที่นี่ แล้วกดปุ่มด้านล่าง..."></textarea>
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-top:8px;">
            <small style="color:var(--muted);">หรือเลือกแม่แบบสำเร็จรูปด้านล่างได้ทันทีโดยไม่ต้องใช้ AI</small>
            <button type="button" class="btn btn-primary btn-sm" onclick="KpiBuilder.generateWithAI()">✨ แกะโครงสร้างด้วย AI</button>
          </div>
          <div class="kb-tpl-bar">
            <span style="font-size:12px; color:var(--muted); align-self:center;">แม่แบบลัด:</span>
            <button type="button" class="kb-tpl-btn" onclick="KpiBuilder.applyTemplate('RATIO')">ร้อยละทั่วไป</button>
            <button type="button" class="kb-tpl-btn" onclick="KpiBuilder.applyTemplate('RATIO_2TERM')">ร้อยละ 2 ภาคเรียน</button>
            <button type="button" class="kb-tpl-btn" onclick="KpiBuilder.applyTemplate('AVG')">ค่าเฉลี่ย (2 รอบ)</button>
            <button type="button" class="kb-tpl-btn" onclick="KpiBuilder.applyTemplate('MONITOR_5')">ติดตามผล ระดับ 1–5</button>
          </div>
        </div>

        <!-- ส่วนที่ 1: ข้อมูลพื้นฐานและเกณฑ์คะแนน -->
        <div class="kb-section">
          <div class="kb-sec-head">1. ข้อมูลพื้นฐานและเกณฑ์คะแนน</div>
          <div class="kb-grid-3">
            <div class="form-group">
              <label>ปีงบประมาณ (พ.ศ.)</label>
              <input id="kb-year" type="number" min="2560" max="2600" class="input-control" value="${formYear}" ${this.isEdit ? 'readonly style="background:#F1F5F9;"' : ''} required />
            </div>
            <div class="form-group">
              <label>รหัสตัวชี้วัด (เช่น KPI-8)</label>
              <input id="kb-id" class="input-control" value="${this.esc(k.kpi_id || '')}" ${this.isEdit ? 'readonly style="background:#F1F5F9;"' : ''} required />
            </div>
            <div class="form-group">
              <label>รหัสตัวชี้วัดแม่ (ถ้ามี เช่น KPI-3)</label>
              <input id="kb-parent" class="input-control" value="${this.esc(k.parent_kpi_id || '')}" placeholder="เว้นว่างได้" />
            </div>
          </div>
          <div class="form-group">
            <label>ชื่อตัวชี้วัด</label>
            <input id="kb-name" class="input-control" value="${this.esc(k.kpi_name || '')}" required />
          </div>
          <div class="kb-grid-3">
            <div class="form-group">
              <label>ประเภท</label>
              <select id="kb-type" class="input-control" onchange="KpiBuilder.updatePreview()">
                <option value="FUNCTION" ${k.kpi_type !== 'MONITOR' ? 'selected' : ''}>คิดคะแนน (FUNCTION)</option>
                <option value="MONITOR" ${k.kpi_type === 'MONITOR' ? 'selected' : ''}>ติดตามผล (MONITOR)</option>
              </select>
            </div>
            <div class="form-group">
              <label>น้ำหนัก (%)</label>
              <input id="kb-weight" type="number" step="any" class="input-control" value="${k.weight ?? 10}" oninput="KpiBuilder.updatePreview()" required />
            </div>
            <div class="form-group">
              <label>หน่วยวัด</label>
              <input id="kb-unit" class="input-control" value="${this.esc(k.unit_label || 'ร้อยละ')}" oninput="KpiBuilder.updatePreview()" required />
            </div>
          </div>
          <div class="kb-grid-3">
            <div class="form-group">
              <label>เกณฑ์ขั้นต้น (50 คะแนน)</label>
              <input id="kb-t1" type="number" step="any" class="input-control" value="${k.t1_basic ?? 50}" oninput="KpiBuilder.updatePreview()" required />
            </div>
            <div class="form-group">
              <label>ขั้นมาตรฐาน (75 คะแนน)</label>
              <input id="kb-t2" type="number" step="any" class="input-control" value="${k.t2_standard ?? 75}" oninput="KpiBuilder.updatePreview()" required />
            </div>
            <div class="form-group">
              <label>ขั้นสูง (100 คะแนน)</label>
              <input id="kb-t3" type="number" step="any" class="input-control" value="${k.t3_high ?? 100}" oninput="KpiBuilder.updatePreview()" required />
            </div>
          </div>
        </div>

        <!-- ส่วนที่ 2: สายการรายงานและผู้ตรวจ -->
        <div class="kb-section">
          <div class="kb-sec-head">2. หน่วยงานที่ต้องรายงานและสายการตรวจ</div>
          <div class="form-group">
            <label>ระดับหน่วยงานที่เห็นตัวชี้วัดนี้</label>
            <div class="kb-scope-group">
              <label class="kb-check-pill"><input type="checkbox" class="kb-scope" value="CENTRAL" ${scopes.includes('CENTRAL') ? 'checked' : ''} /> ส่วนกลาง</label>
              <label class="kb-check-pill"><input type="checkbox" class="kb-scope" value="REGION" ${scopes.includes('REGION') ? 'checked' : ''} /> ภาค</label>
              <label class="kb-check-pill"><input type="checkbox" class="kb-scope" value="PROVINCE" ${scopes.includes('PROVINCE') ? 'checked' : ''} /> จังหวัด</label>
              <label class="kb-check-pill"><input type="checkbox" class="kb-scope" value="DISTRICT" ${scopes.includes('DISTRICT') ? 'checked' : ''} /> อำเภอ</label>
            </div>
          </div>
          <div class="kb-grid-2">
            <div class="form-group">
              <label>หน่วยงานกำกับติดตาม (Reviewer)</label>
              <select id="kb-rev" class="input-control">
                ${revOptionsHtml}
              </select>
            </div>
            <div class="form-group">
              <label>รูปแบบการรวมยอดจากอำเภอ</label>
              <select id="kb-rollup" class="input-control">
                <option value="NONE" ${(k.rollup_mode || 'NONE') === 'NONE' ? 'selected' : ''}>ไม่ต้องรวมยอด (NONE)</option>
                <option value="SUM_RATIO" ${k.rollup_mode === 'SUM_RATIO' ? 'selected' : ''}>รวมตัวตั้ง–ตัวหารดิบ (SUM_RATIO)</option>
                <option value="SUM_RATIO_2TERM" ${k.rollup_mode === 'SUM_RATIO_2TERM' ? 'selected' : ''}>รวมยอด 2 ภาคเรียน (SUM_RATIO_2TERM)</option>
                <option value="AVG" ${k.rollup_mode === 'AVG' ? 'selected' : ''}>หาค่าเฉลี่ย (AVG)</option>
              </select>
            </div>
          </div>
        </div>

        <!-- ส่วนที่ 3: ตัวต่อช่องกรอกข้อมูลและสูตรคำนวณ -->
        <div class="kb-section">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <div class="kb-sec-head" style="margin:0;">3. ช่องกรอกข้อมูลและสูตรคำนวณ</div>
            <button type="button" class="btn btn-outline btn-sm" onclick="KpiBuilder.addField()">+ เพิ่มช่องกรอก</button>
          </div>

          <div id="kb-fields-list"></div>

          <div class="form-group" style="margin-top:12px;">
            <label>คลิกชื่อตัวแปรเพื่อหยอดลงในสูตรคำนวณ:</label>
            <div id="kb-chips" class="kb-chips-bar"></div>
          </div>

          <div class="kb-grid-2">
            <div class="form-group">
              <label>สูตรคำนวณระหว่างปี (รอบ 6M / 9M)</label>
              <input id="kb-f9" class="input-control" value="${this.esc(k.formula_9m || '(passed / total) * 100')}" onfocus="KpiBuilder.activeFormulaId='kb-f9'" oninput="KpiBuilder.updatePreview()" required />
            </div>
            <div class="form-group">
              <label style="display:flex; justify-content:space-between;">
                <span>สูตรคำนวณรอบ 12 เดือน</span>
                <a href="javascript:void(0)" style="font-size:12px;" onclick="KpiBuilder.copyFormula9to12()">คัดลอกสูตรระหว่างปี</a>
              </label>
              <input id="kb-f12" class="input-control" value="${this.esc(k.formula_12m || k.formula_9m || '(passed / total) * 100')}" onfocus="KpiBuilder.activeFormulaId='kb-f12'" oninput="KpiBuilder.updatePreview()" required />
            </div>
          </div>

          <!-- กล่องทดลองคำนวณสด -->
          <div class="kb-preview-box">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <strong style="font-size:13px; color:var(--navy);">ทดลองคำนวณก่อนบันทึก</strong>
              <select id="kb-prev-round" class="input-control" style="width:auto; padding:3px 8px; font-size:12px;" onchange="KpiBuilder.renderPreviewInputs()">
                <option value="9M">จำลองรอบ 6M / 9M</option>
                <option value="12M">จำลองรอบ 12 เดือน</option>
              </select>
            </div>
            <div id="kb-prev-inputs" class="kb-grid-2"></div>
            <div id="kb-prev-result" class="kb-prev-res">กรอกตัวเลขตัวอย่างเพื่อตรวจสูตร</div>
          </div>

          <!-- ดู JSON ขั้นสูง (ซ่อนไว้) -->
          <details style="margin-top:10px;">
            <summary style="font-size:12px; color:var(--muted); cursor:pointer;">ดูโครงสร้าง JSON (สำหรับผู้ดูแลขั้นสูง)</summary>
            <textarea id="kb-json-raw" rows="3" class="input-control" style="margin-top:6px; font-family:monospace; font-size:12px;" readonly></textarea>
          </details>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-top:14px;">
          <label style="font-weight:600; cursor:pointer;"><input type="checkbox" id="kb-active" ${isActive ? 'checked' : ''} /> เปิดใช้งานตัวชี้วัดนี้</label>
          <button type="submit" class="btn btn-primary">${this.isEdit ? 'บันทึกการแก้ไขตัวชี้วัด' : 'เพิ่มตัวชี้วัดใหม่'}</button>
        </div>
      </form>
    `;

    App.openModal(this.isEdit ? `แก้ไขตัวชี้วัด: ${editKpiId}` : 'เพิ่มตัวชี้วัดใหม่', html);
    const modalBox = document.querySelector('#modal-root > div');
    if (modalBox) modalBox.classList.add('kb-modal-wide');

    this.renderFields();
    document.getElementById('kb-form').addEventListener('submit', e => this.save(e));
  },

  renderFields() {
    const listEl = document.getElementById('kb-fields-list');
    listEl.innerHTML = this.fields.map((f, idx) => `
      <div class="kb-field-row">
        <input class="input-control" placeholder="ชื่อช่องภาษาไทย" value="${this.esc(f.label)}" oninput="KpiBuilder.updateField(${idx}, 'label', this.value)" required />
        <input class="input-control" placeholder="ตัวแปรอังกฤษ" value="${this.esc(f.key)}" oninput="KpiBuilder.updateField(${idx}, 'key', this.value)" style="font-family:monospace;" required />
        <select class="input-control" onchange="KpiBuilder.updateField(${idx}, 'type', this.value)">
          <option value="number" ${f.type === 'number' ? 'selected' : ''}>ตัวเลข</option>
          <option value="text" ${f.type === 'text' ? 'selected' : ''}>ข้อความ</option>
          <option value="select" ${f.type === 'select' ? 'selected' : ''}>ตัวเลือก</option>
        </select>
        <select class="input-control" onchange="KpiBuilder.updateField(${idx}, 'round', this.value)">
          <option value="ALL" ${f.round !== '12M' ? 'selected' : ''}>ทุกรอบ</option>
          <option value="12M" ${f.round === '12M' ? 'selected' : ''}>เฉพาะ 12M</option>
        </select>
        <label style="font-size:12px; white-space:nowrap; display:flex; align-items:center; gap:4px;">
          <input type="checkbox" ${f.required !== false ? 'checked' : ''} onchange="KpiBuilder.updateField(${idx}, 'required', this.checked)" /> บังคับ
        </label>
        <button type="button" class="btn btn-danger btn-sm" onclick="KpiBuilder.removeField(${idx})" title="ลบช่องนี้">×</button>
      </div>
    `).join('');

    this.syncChipsAndJson();
    this.renderPreviewInputs();
  },

  updateField(idx, prop, val) {
    if (prop === 'key') val = val.replace(/[^a-zA-Z0-9_]/g, '');
    if (prop === 'round' && val === 'ALL') delete this.fields[idx].round;
    else this.fields[idx][prop] = val;
    this.syncChipsAndJson();
    if (prop === 'key' || prop === 'round' || prop === 'type') this.renderPreviewInputs();
  },

  addField() {
    const nextNum = this.fields.length + 1;
    this.fields.push({ key: 'v' + nextNum, label: 'ข้อมูลที่ ' + nextNum, type: 'number', required: true });
    this.renderFields();
  },

  removeField(idx) {
    if (this.fields.length <= 1) return App.toast('ต้องมีช่องกรอกอย่างน้อย 1 ช่องครับ');
    this.fields.splice(idx, 1);
    this.renderFields();
  },

  syncChipsAndJson() {
    const chipsEl = document.getElementById('kb-chips');
    chipsEl.innerHTML = this.fields.map(f =>
      `<button type="button" class="kb-chip" onclick="KpiBuilder.insertVar('${this.esc(f.key)}')">+ ${this.esc(f.key)} (${this.esc(f.label).slice(0, 18)})</button>`
    ).join('');
    const rawEl = document.getElementById('kb-json-raw');
    if (rawEl) rawEl.value = JSON.stringify(this.fields);
  },

  insertVar(key) {
    const input = document.getElementById(this.activeFormulaId) || document.getElementById('kb-f9');
    const start = input.selectionStart || input.value.length;
    input.value = input.value.slice(0, start) + key + input.value.slice(input.selectionEnd || start);
    input.focus();
    this.updatePreview();
  },

  copyFormula9to12() {
    document.getElementById('kb-f12').value = document.getElementById('kb-f9').value;
    this.updatePreview();
  },

  applyTemplate(type) {
    if (type === 'RATIO') {
      this.fields = [
        { key: 'passed', label: 'จำนวนที่ผ่านเกณฑ์ (ตัวตั้ง)', type: 'number', required: true },
        { key: 'total', label: 'จำนวนกลุ่มเป้าหมายทั้งหมด (ตัวหาร)', type: 'number', required: true }
      ];
      document.getElementById('kb-type').value = 'FUNCTION';
      document.getElementById('kb-unit').value = 'ร้อยละ';
      document.getElementById('kb-f9').value = '(passed / total) * 100';
      document.getElementById('kb-f12').value = '(passed / total) * 100';
      document.getElementById('kb-rollup').value = 'SUM_RATIO';
    } else if (type === 'RATIO_2TERM') {
      this.fields = [
        { key: 'passed_t1', label: 'ผลงานภาคเรียนที่ 1 (รอบ 9 เดือน)', type: 'number', required: true },
        { key: 'total_t1', label: 'เป้าหมายภาคเรียนที่ 1 (รอบ 9 เดือน)', type: 'number', required: true },
        { key: 'passed_t2', label: 'ผลงานภาคเรียนที่ 2 (รอบ 12 เดือน)', type: 'number', required: true, round: '12M' },
        { key: 'total_t2', label: 'เป้าหมายภาคเรียนที่ 2 (รอบ 12 เดือน)', type: 'number', required: true, round: '12M' }
      ];
      document.getElementById('kb-type').value = 'FUNCTION';
      document.getElementById('kb-unit').value = 'ร้อยละ';
      document.getElementById('kb-f9').value = '(passed_t1 / total_t1) * 100';
      document.getElementById('kb-f12').value = '((passed_t1 + passed_t2) / (total_t1 + total_t2)) * 100';
      document.getElementById('kb-rollup').value = 'SUM_RATIO_2TERM';
    } else if (type === 'AVG') {
      this.fields = [
        { key: 'score_t1', label: 'คะแนนเฉลี่ยรอบ 9 เดือน', type: 'number', required: true },
        { key: 'score_t2', label: 'คะแนนเฉลี่ยรอบ 12 เดือน', type: 'number', required: true, round: '12M' }
      ];
      document.getElementById('kb-type').value = 'FUNCTION';
      document.getElementById('kb-unit').value = 'คะแนน';
      document.getElementById('kb-f9').value = 'score_t1';
      document.getElementById('kb-f12').value = '(score_t1 + score_t2) / 2';
      document.getElementById('kb-rollup').value = 'AVG';
    } else if (type === 'MONITOR_5') {
      this.fields = [
        {
          key: 'level', label: 'ระดับผลการดำเนินงาน', type: 'select', required: true,
          options: [
            { value: 1, label: 'ระดับ 1' }, { value: 2, label: 'ระดับ 2' },
            { value: 3, label: 'ระดับ 3' }, { value: 4, label: 'ระดับ 4' }, { value: 5, label: 'ระดับ 5' }
          ]
        },
        { key: 'detail', label: 'รายละเอียดผลการดำเนินงาน', type: 'text', required: false }
      ];
      document.getElementById('kb-type').value = 'MONITOR';
      document.getElementById('kb-weight').value = 0;
      document.getElementById('kb-unit').value = 'ระดับ';
      document.getElementById('kb-t1').value = 3;
      document.getElementById('kb-t2').value = 4;
      document.getElementById('kb-t3').value = 5;
      document.getElementById('kb-f9').value = 'level';
      document.getElementById('kb-f12').value = 'level';
      document.getElementById('kb-rollup').value = 'NONE';
    }
    this.renderFields();
    App.toast('✅ โหลดแม่แบบเรียบร้อย ปรับชื่อและเกณฑ์ต่อได้เลยครับ');
  },

  async generateWithAI() {
    const desc = document.getElementById('kb-ai-desc').value.trim();
    if (desc.length < 10) return App.toast('⚠️ กรุณาวางคำอธิบายตัวชี้วัดก่อนกดปุ่มครับ');

    App.setLoading(true, 'AI กำลังวิเคราะห์คำอธิบายและสร้างโครงสร้างตัวชี้วัด...');
    const res = await ApiClient.request('adminGenerateKpiAI', { description: desc });
    App.setLoading(false);

    if (!res.ok) return App.toast('❌ ' + res.error);
    const d = res.data || {};
    if (d.kpi_name) document.getElementById('kb-name').value = d.kpi_name;
    if (d.kpi_type) document.getElementById('kb-type').value = d.kpi_type;
    if (d.weight !== undefined) document.getElementById('kb-weight').value = d.weight;
    if (d.unit_label) document.getElementById('kb-unit').value = d.unit_label;
    if (d.t1_basic !== undefined) document.getElementById('kb-t1').value = d.t1_basic;
    if (d.t2_standard !== undefined) document.getElementById('kb-t2').value = d.t2_standard;
    if (d.t3_high !== undefined) document.getElementById('kb-t3').value = d.t3_high;
    if (d.rollup_mode) document.getElementById('kb-rollup').value = d.rollup_mode;
    if (d.formula_9m) document.getElementById('kb-f9').value = d.formula_9m;
    if (d.formula_12m) document.getElementById('kb-f12').value = d.formula_12m;

    if (Array.isArray(d.reporter_scope) && d.reporter_scope.length) {
      const upper = d.reporter_scope.map(s => String(s).toUpperCase());
      document.querySelectorAll('.kb-scope').forEach(cb => cb.checked = upper.includes(cb.value));
    }
    if (Array.isArray(d.fields) && d.fields.length) {
      this.fields = d.fields.map(f => {
        const clean = { key: f.key, label: f.label, type: f.type || 'number', required: f.required !== false };
        if (f.round === '12M') clean.round = '12M';
        return clean;
      });
    }
    this.renderFields();
    App.toast('✨ AI สร้างโครงสร้างให้เรียบร้อย กรุณาตรวจสอบและทดลองคำนวณก่อนบันทึกครับ');
  },

  renderPreviewInputs() {
    const round = document.getElementById('kb-prev-round')?.value || '9M';
    const box = document.getElementById('kb-prev-inputs');
    if (!box) return;
    box.innerHTML = this.fields
      .filter(f => f.type !== 'text' && !(round === '9M' && f.round === '12M'))
      .map(f => `
        <div style="margin-bottom:6px;">
          <label style="font-size:12px; color:var(--muted);">${this.esc(f.label)} (${this.esc(f.key)})</label>
          <input type="number" step="any" class="input-control kb-prev-val" data-key="${this.esc(f.key)}" value="10" style="padding:5px 8px; font-size:13px;" oninput="KpiBuilder.updatePreview()" />
        </div>
      `).join('');
    this.updatePreview();
  },

  updatePreview() {
    const resEl = document.getElementById('kb-prev-result');
    if (!resEl) return;
    const round = document.getElementById('kb-prev-round').value;
    const formula = round === '12M' ? document.getElementById('kb-f12').value : document.getElementById('kb-f9').value;
    const inputs = {};
    document.querySelectorAll('.kb-prev-val').forEach(el => inputs[el.dataset.key] = el.value);

    const val = KpiEngine.evaluateFormula(formula, inputs);
    const mockKpi = {
      kpi_type: document.getElementById('kb-type').value,
      weight: Number(document.getElementById('kb-weight').value) || 0,
      t1_basic: Number(document.getElementById('kb-t1').value) || 0,
      t2_standard: Number(document.getElementById('kb-t2').value) || 0,
      t3_high: Number(document.getElementById('kb-t3').value) || 0
    };
    const unit = document.getElementById('kb-unit').value || '';
    const sc = KpiEngine.calculateScore(val, mockKpi);
    resEl.innerHTML = `ผลลัพธ์จำลอง: <strong>${val} ${this.esc(unit)}</strong> | คะแนนดิบ: <strong>${sc.rawScore}</strong> | คะแนนถ่วงน้ำหนัก: <strong>${sc.weightedScore}</strong> (${sc.levelText})`;
  },

  async save(e) {
    e.preventDefault();
    const fy = Number(document.getElementById('kb-year')?.value || App.state.fiscalYear);
    if (!fy || fy < 2560 || fy > 2600) return App.toast('⚠️ กรุณาระบุปีงบประมาณ (พ.ศ.) ให้ถูกต้องครับ');

    const scopes = Array.from(document.querySelectorAll('.kb-scope:checked')).map(cb => cb.value);
    if (!scopes.length) return App.toast('⚠️ กรุณาเลือกระดับหน่วยงานที่ต้องรายงานอย่างน้อย 1 ระดับครับ');

    App.setLoading(true, 'กำลังบันทึกตัวชี้วัด...');
    const res = await ApiClient.request('adminSaveKpi', {
      fiscal_year: fy,
      kpi_id: document.getElementById('kb-id').value.trim(),
      parent_kpi_id: document.getElementById('kb-parent').value.trim(),
      kpi_name: document.getElementById('kb-name').value.trim(),
      kpi_type: document.getElementById('kb-type').value,
      weight: Number(document.getElementById('kb-weight').value),
      unit_label: document.getElementById('kb-unit').value.trim(),
      t1_basic: Number(document.getElementById('kb-t1').value),
      t2_standard: Number(document.getElementById('kb-t2').value),
      t3_high: Number(document.getElementById('kb-t3').value),
      reviewer_unit_code: document.getElementById('kb-rev').value.trim(),
      rollup_mode: document.getElementById('kb-rollup').value,
      reporter_scope: scopes.join(','),
      formula_9m: document.getElementById('kb-f9').value.trim(),
      formula_12m: document.getElementById('kb-f12').value.trim(),
      input_config_json: JSON.stringify(this.fields),
      allow_file_upload: true,
      is_active: document.getElementById('kb-active').checked
    });
    App.setLoading(false);

    if (res.ok) {
      App.state.adminFilterYear = fy;
      App.closeModal();
      App.toast('✅ ' + res.message);
      App.loadInitData();
    } else {
      App.toast('❌ ' + res.error);
    }
  }
};
