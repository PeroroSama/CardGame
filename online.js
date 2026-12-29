(() => {
  const SESSION_KEY = 'footcard-auth-v1';
  let session = null;
  let pendingSave = null;
  let saveTimer = 0;
  const cfg = () => window.CARD_BACKEND || {};
  const configured = () => Boolean(cfg().url && cfg().anonKey);
  const base = () => String(cfg().url || '').replace(/\/$/, '');

  function readSession() {
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch { session = null; }
  }
  function writeSession() {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
    updateAccountButton();
  }
  function updateAccountButton() {
    const button = document.getElementById('accountButton');
    if (!button) return;
    button.textContent = session?.user?.email ? session.user.email.split('@')[0] + ' · 账号' : '游客游玩 · 登录';
  }
  function messageFor(error) {
    const raw = error?.message || error?.msg || String(error || '请求失败');
    if (/invalid login credentials/i.test(raw)) return '邮箱或密码不正确。';
    if (/email not confirmed/i.test(raw)) return '请先打开邮箱里的验证邮件。';
    if (/already registered/i.test(raw)) return '这个邮箱已经注册，请直接登录。';
    return raw;
  }
  async function request(path, options = {}, requireUser = false) {
    if (!configured()) throw new Error('在线服务尚未配置。');
    const headers = { apikey: cfg().anonKey, 'Content-Type': 'application/json', ...(options.headers || {}) };
    headers.Authorization = 'Bearer ' + (requireUser && session?.access_token ? session.access_token : cfg().anonKey);
    const response = await fetch(base() + path, { ...options, headers });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!response.ok) throw new Error(data?.msg || data?.message || data?.error_description || data?.error || text || ('HTTP ' + response.status));
    return data;
  }
  async function ensureSession() {
    if (!session) return false;
    if (session.expires_at && session.expires_at > Math.floor(Date.now() / 1000) + 60) return true;
    if (!session.refresh_token) { session = null; writeSession(); return false; }
    try {
      const next = await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) });
      session = { ...next, expires_at: next.expires_at || Math.floor(Date.now() / 1000) + (next.expires_in || 3600) };
      writeSession();
      return true;
    } catch { session = null; writeSession(); return false; }
  }
  function setStatus(text) {
    const el = document.getElementById('authStatus');
    if (el) el.textContent = text;
  }
  function openAccount() {
    if (session?.user) {
      showModal('账号', '登录后进度会保存在云端；游客进度也会保存在当前浏览器。', '♙', []);
      document.getElementById('modalShop').innerHTML = '<div class="auth-card"><b>已登录</b><p>' + session.user.email + '</p><p id="authStatus"></p></div>';
      document.getElementById('modalActions').innerHTML = '<button class="btn" id="syncProgress">同步进度</button><button class="btn primary" id="logoutButton">退出登录</button>';
      document.getElementById('syncProgress').onclick = async () => { try { await saveRemote(window.gameApi.snapshot()); setStatus('进度已保存到云端。'); } catch (e) { setStatus(messageFor(e)); } };
      document.getElementById('logoutButton').onclick = () => { session = null; writeSession(); document.getElementById('veil').classList.remove('show'); toast('已退出，游客进度仍保留在本机。'); };
      return;
    }
    showModal('账号登录', configured() ? '登录后可跨设备保存进度并提交本周单局成绩。' : '当前可以游客游玩。配置在线服务后即可注册、登录和同步。', '♙', []);
    document.getElementById('modalShop').innerHTML = '<div class="auth-form"><label>昵称<input id="authName" maxlength="24" autocomplete="nickname" placeholder="排行榜显示名称"></label><label>邮箱<input id="authEmail" type="email" autocomplete="email" placeholder="you@example.com"></label><label>密码<input id="authPassword" type="password" autocomplete="current-password" minlength="8" placeholder="至少 8 位"></label><div id="authStatus" class="auth-status"></div></div>';
    document.getElementById('modalActions').innerHTML = '<button class="btn" id="signupButton" ' + (!configured() ? 'disabled' : '') + '>注册</button><button class="btn primary" id="loginButton" ' + (!configured() ? 'disabled' : '') + '>登录</button><button class="btn ghost" id="guestButton">继续游客游玩</button>';
    const credentials = () => ({ email: document.getElementById('authEmail').value.trim(), password: document.getElementById('authPassword').value, name: document.getElementById('authName').value.trim() });
    document.getElementById('guestButton').onclick = () => document.getElementById('veil').classList.remove('show');
    document.getElementById('loginButton').onclick = async () => {
      const values = credentials(); if (!values.email || !values.password) return setStatus('请填写邮箱和密码。');
      setStatus('正在登录…');
      try { const data = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: values.email, password: values.password }) }); await onSignedIn(data); }
      catch (e) { setStatus(messageFor(e)); }
    };
    document.getElementById('signupButton').onclick = async () => {
      const values = credentials(); if (!values.email || values.password.length < 8) return setStatus('请填写邮箱，密码至少 8 位。');
      setStatus('正在注册…');
      try {
        const data = await request('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email: values.email, password: values.password, data: { display_name: values.name || values.email.split('@')[0] } }) });
        if (data.access_token) await onSignedIn(data); else setStatus('注册成功。请先验证邮箱，再登录。');
      } catch (e) { setStatus(messageFor(e)); }
    };
  }
  async function onSignedIn(data) {
    session = { ...data, expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600) };
    writeSession();
    try {
      const rows = await request('/rest/v1/game_saves?select=state&user_id=eq.' + encodeURIComponent(session.user.id) + '&limit=1', {}, true);
      if (rows?.[0]?.state) {
        window.gameApi.restore(rows[0].state);
        toast('已载入云端进度。');
      } else {
        await saveRemote(window.gameApi.snapshot());
        toast('登录成功，游客进度已同步到云端。');
      }
      document.getElementById('veil').classList.remove('show');
    } catch (e) { setStatus(messageFor(e)); }
  }
  async function saveRemote(snapshot) {
    if (!session || !(await ensureSession())) return;
    await request('/rest/v1/game_saves?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: session.user.id, state: snapshot, updated_at: new Date().toISOString() })
    }, true);
  }
  function queueSave(snapshot) {
    if (!session) return;
    pendingSave = snapshot;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const snapshotToSave = pendingSave; pendingSave = null;
      try { await saveRemote(snapshotToSave); } catch (e) { console.warn('cloud save failed', e); }
    }, 900);
  }
  function weekStartUtc() {
    const date = new Date(); date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return date.toISOString().slice(0, 10);
  }
  async function showLeaderboard() {
    showModal('本周单局榜', '按本周每位玩家的最高单局分数排序。', '▤', []);
    document.getElementById('modalShop').innerHTML = '<div class="auth-status">正在读取本周榜单…</div>';
    document.getElementById('modalActions').innerHTML = '<button class="btn primary" id="closeLeaderboard">关闭</button>';
    document.getElementById('closeLeaderboard').onclick = () => document.getElementById('veil').classList.remove('show');
    if (!configured()) { document.getElementById('modalShop').innerHTML = '<div class="auth-status">在线服务尚未配置；目前可继续单机游玩。</div>'; return; }
    try {
      const rows = await request('/rest/v1/weekly_scores?select=display_name,score,week_start&week_start=eq.' + weekStartUtc() + '&order=score.desc&limit=50');
      document.getElementById('modalShop').innerHTML = rows?.length ? '<table class="type-table leaderboard-table"><thead><tr><th>名次</th><th>玩家</th><th>单局分数</th></tr></thead><tbody>' + rows.map((row, index) => '<tr><td>' + (index + 1) + '</td><td>' + escapeHtml(row.display_name || '玩家') + '</td><td>' + Number(row.score).toLocaleString() + '</td></tr>').join('') + '</tbody></table>' : '<div class="auth-status">本周还没有上榜成绩。</div>';
    } catch (e) { document.getElementById('modalShop').innerHTML = '<div class="auth-status">读取失败：' + escapeHtml(messageFor(e)) + '</div>'; }
  }
  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]); }
  async function submitScore(score) {
    if (!session || !Number.isFinite(Number(score)) || Number(score) <= 0) return;
    try {
      if (!(await ensureSession())) return;
      await request('/rest/v1/rpc/submit_week_score', { method: 'POST', body: JSON.stringify({ p_score: Math.floor(Number(score)) }) }, true);
      toast('本局成绩已提交到本周榜。');
    } catch (e) { console.warn('score submit failed', e); }
  }
  window.cloudQueueSave = queueSave;
  window.cloudSubmitScore = submitScore;
  window.addEventListener('DOMContentLoaded', () => {
    readSession(); updateAccountButton();
    document.getElementById('accountButton')?.addEventListener('click', openAccount);
    document.getElementById('leaderboardButton')?.addEventListener('click', showLeaderboard);
    if (session && configured()) ensureSession().then(ok => ok && request('/rest/v1/game_saves?select=state&user_id=eq.' + encodeURIComponent(session.user.id) + '&limit=1', {}, true).then(rows => { if (rows?.[0]?.state) window.gameApi.restore(rows[0].state); }).catch(e => console.warn('cloud restore failed', e)));
  });
})();
