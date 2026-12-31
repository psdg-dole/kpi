const KpiEngine = {
  evaluateFormula(formulaStr, inputs) {
    if (!formulaStr) return 0;
    let expr = String(formulaStr);
    const keys = Object.keys(inputs).sort((a, b) => b.length - a.length);
    keys.forEach(k => {
      const val = Number(inputs[k]) || 0;
      expr = expr.replace(new RegExp('\\b' + k + '\\b', 'g'), String(val));
    });
    if (!/^[0-9+\-*/().\s]+$/.test(expr)) return 0;
    try {
      const result = Function('"use strict"; return (' + expr + ');')();
      if (!isFinite(result) || isNaN(result)) return 0;
      return Number(result.toFixed(2));
    } catch {
      return 0;
    }
  },

  calculateScore(x, kpi) {
    const t1 = Number(kpi.t1_basic);
    const t2 = Number(kpi.t2_standard);
    const t3 = Number(kpi.t3_high);
    const weight = Number(kpi.weight) || 0;

    let rawScore = 0;
    let levelText = 'ยังไม่ผ่านขั้นต้น';
    let colorClass = 'badge-red';

    if (x >= t3) {
      rawScore = 100;
      levelText = 'ผ่านเกณฑ์ขั้นสูง';
      colorClass = 'badge-green';
    } else if (x >= t2) {
      rawScore = 75 + ((x - t2) / (t3 - t2)) * 25;
      levelText = 'ผ่านเกณฑ์ขั้นมาตรฐาน';
      colorClass = 'badge-blue';
    } else if (x >= t1) {
      rawScore = 50 + ((x - t1) / (t2 - t1)) * 25;
      levelText = 'ผ่านเกณฑ์ขั้นต้น';
      colorClass = 'badge-amber';
    } else if (x > 0 && t1 > 0) {
      rawScore = (x / t1) * 50;
      levelText = 'ยังไม่ผ่านขั้นต้น';
      colorClass = 'badge-red';
    }

    rawScore = Number(Math.max(0, Math.min(100, rawScore)).toFixed(2));
    const weightedScore = (kpi.kpi_type === 'MONITOR' || weight === 0)
      ? 0
      : Number((rawScore * (weight / 100)).toFixed(2));

    return { rawScore, weightedScore, levelText, colorClass };
  },

  getStatusBadge(status) {
    const key = String(status || '').trim().toUpperCase();
    const map = {
      'DRAFT': { text: 'บันทึกร่าง', cls: 'badge-gray' },
      'WAIT_HEAD': { text: 'รอ ผอ. เห็นชอบ', cls: 'badge-amber' },
      'WAIT_PROVINCE': { text: 'รอจังหวัดเห็นชอบ', cls: 'badge-amber' },
      'PROVINCE_APPROVED': { text: 'จังหวัดเห็นชอบแล้ว', cls: 'badge-green' },
      'WAIT_REVIEWER': { text: 'รอหน่วยกำกับฯ ยืนยัน', cls: 'badge-blue' },
      'WAIT_OPDC': { text: 'รอ กพร. รับรอง', cls: 'badge-blue' },
      'CERTIFIED': { text: 'กพร. รับรองแล้ว', cls: 'badge-green' },
      'RETURNED_TO_MAKER': { text: 'ส่งกลับแก้ไข (จนท.)', cls: 'badge-red' },
      'RETURNED_TO_UNIT': { text: 'ส่งกลับแก้ไข (หน่วย)', cls: 'badge-red' }
    };
    return map[key] || { text: 'ยังไม่รายงาน', cls: 'badge-gray' };
  }
};
