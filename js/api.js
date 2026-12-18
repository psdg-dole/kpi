const ApiClient = {
  async request(action, payload = {}, retryCount = 0) {
    const token = sessionStorage.getItem('dole_kpi_token') || '';
    const body = JSON.stringify({
      action,
      token,
      ...(action === 'login' ? payload : { payload, ...payload })
    });

    try {
      const res = await fetch(APP_CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body
      });

      const data = await res.json();

      // หากหลังบ้านคิวเต็ม (BUSY) ให้หน่วงเวลาสุ่มแล้วส่งซ้ำอัตโนมัติ
      if (!data.ok && data.code === 'BUSY' && retryCount < APP_CONFIG.MAX_RETRY) {
        const waitMs = 1200 + Math.floor(Math.random() * 1600);
        await new Promise(r => setTimeout(r, waitMs));
        return this.request(action, payload, retryCount + 1);
      }

      if (!data.ok && data.code === 'UNAUTHORIZED') {
        sessionStorage.clear();
        window.location.reload();
      }

      return data;
    } catch (err) {
      if (retryCount < APP_CONFIG.MAX_RETRY) {
        const waitMs = 1200 + Math.floor(Math.random() * 1600);
        await new Promise(r => setTimeout(r, waitMs));
        return this.request(action, payload, retryCount + 1);
      }
      return { ok: false, error: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง' };
    }
  }
};