/**
 * Delete Guard for DeepSeek Harness (DSH) — Browser Client Module.
 *
 * Mounts natively into:
 * - Left rail (`sidebar.panellist` + `main`)
 * - Settings dialog (`settings.section` + `settings.section.icon`)
 * - Plugins detail view (`plugins.bundle.config` + `plugins.row.config`)
 * - Composer right toolbar (`conversation.input.right`) for instant toggling
 *
 * Safe React DOM construction only (no raw HTML injection or dynamic evaluation),
 * strictly bound to DSH `--dsw-*` semantic tokens.
 */

const React = require('react');
const { createPortal } = require('react-dom');

const h = React.createElement;

const NS = 'dshDeleteGuard';
const STYLE_ID = 'dsh-delete-guard/styles';
const ROUTE_PREFIX = '/dsh-delete-guard';
const CLIENT_CSS = /* __INLINE_STYLES__ */ '';

const zh = {
  'nav.label': '防误删',
  'nav.title': 'Delete Guard',
  'nav.subtitle': '双层删除防护 · 非删除命令零耗时直通，不覆盖 DSH 原生权限与审批规则',
  'posture.armed': '双层防护已就绪',
  'posture.fuseOnly': '仅硬熔断开启',
  'posture.reviewOnly': '仅模型审查开启',
  'posture.off': '防护已暂停',
  'stat.fuse': '今日硬熔断',
  'stat.allow': '审查放行',
  'stat.ask': '转人工确认',
  'stat.unattended': '无人值守拒绝',
  'interlock.title': '安全联锁开关',
  'interlock.desc': '独立控制本地零 Token 硬熔断、删除操作模型审查与无人值守策略',
  'sw.fuse.title': '高危递归删除硬熔断',
  'sw.fuse.desc': '本地 <5ms 零 Token 直接拦截 cmd /c rd|del /s、动态变量递归删除、盘符/共享根目录或 ~ 递归删除。',
  'sw.review.title': '涉及删除一律交审查模型',
  'sw.review.desc': '覆盖 bash / pwsh / terminal_send 中的删除命令及 apply_patch 的 Delete File 操作；放行后仍沿用 DSH 原生规则，拒绝默认触发原生人工确认。',
  'sw.unattended.title': '无人值守模式（拒绝不弹窗）',
  'sw.unattended.desc': '开启后，审查模型拒绝或不可用时直接返回 deny，不弹人工确认框，并提示代理跳过受阻步骤。',
  'reviewer.title': 'Layer 2 审查模型路由',
  'reviewer.desc': '可选直接调用 DSH 已配置的任意供应商模型，或使用 Codex Native Guardian',
  'backend.dsh': 'DSH 供应商模型',
  'backend.codex': 'Codex 原生引擎',
  'dshMode.follow': '跟随当前会话模型',
  'dshMode.custom': '指定 DSH 供应商与模型',
  'dshMode.followHint': '零配置即用：自动复用当前对话所选的 DSH 供应商与模型，无需重复填 Key；仅覆盖可选思考强度。',
  'dshCatalog.search': '搜索 DSH 供应商或模型…',
  'dshCatalog.empty': '未发现已连接的 DSH 供应商模型，请先在 DSH「模型」设置中配置供应商，或刷新目录。',
  'dshCatalog.effort': '推理思考强度（可选）',
  'dshCatalog.effortDefault': '模型默认',
  'dshCatalog.fallbackCodex': 'DSH 模型调用失败时回退到 Codex 原生引擎',
  'dshCatalog.fallbackCodexDesc': '仅当 DSH 供应商超时或报错时尝试本地 ag-guardian-host.exe，失败仍 fail-closed。',
  'codex.authOk': 'Codex 凭证就绪',
  'codex.authMissing': '未找到 ag-guardian-host.exe',
  'codex.authFail': 'Codex 未登录或不可用',
  'codex.refreshAuth': '检测认证与模型',
  'codex.model': 'Codex 审查模型',
  'codex.customModel': '自定义模型 ID（可选）',
  'codex.effort': '推理力度 (Effort)',
  'codex.binaryPath': '审查引擎路径（留空自动发现）',
  'common.timeout': '审查超时（秒，10–90）',
  'common.proxy': 'Codex 代理地址（可选）',
  'common.save': '保存审查配置',
  'common.saving': '保存中…',
  'common.saved': '配置已保存并即时生效。',
  'common.refresh': '刷新',
  'test.title': '词法规则试测台',
  'test.desc': '纯本地静态检测，不执行命令、不消耗 Token',
  'test.placeholder': '输入 bash / pwsh 命令或 apply_patch 内容进行试测…',
  'test.run': '检测',
  'ledger.title': '审计记录账本',
  'ledger.all': '全部',
  'ledger.blocked': '拦截/确认',
  'ledger.allowed': '放行',
  'ledger.clear': '清空',
  'ledger.empty': '暂无删除拦截或审查记录。',
  'update.title': '版本更新与校验',
  'update.desc': '平时零联网；仅手动点击时查询 GitHub Releases，并强制校验 SHA256SUMS.txt 与 API digest，保留配置与日志',
  'update.check': '检查更新',
  'update.checking': '检查中…',
  'update.install': '校验并安装',
  'quick.label': '防误删',
  'quick.routeFollow': 'DSH · 跟随会话',
};

const en = {
  'nav.label': 'Delete Guard',
  'nav.title': 'Delete Guard',
  'nav.subtitle': 'Two-layer delete protection · Zero-overhead passthrough for non-deletes; preserves native DSH policies',
  'posture.armed': 'Dual-Layer Armed',
  'posture.fuseOnly': 'Hard Fuse Only',
  'posture.reviewOnly': 'Model Review Only',
  'posture.off': 'Protection Paused',
  'stat.fuse': 'Fuse Blocked',
  'stat.allow': 'Model Allowed',
  'stat.ask': 'Escalated',
  'stat.unattended': 'Auto Denied',
  'interlock.title': 'Safety Interlocks',
  'interlock.desc': 'Independently control local hard fuse, model delete review, and unattended behavior',
  'sw.fuse.title': 'Destructive Recursive-Delete Hard Fuse',
  'sw.fuse.desc': 'Blocks cmd /c rd|del /s, dynamic-variable recursive deletes, and drive/UNC/root/~ recursive deletes locally in <5ms.',
  'sw.review.title': 'Review All Other Delete Operations',
  'sw.review.desc': 'Covers bash / pwsh / terminal_send deletes and apply_patch Delete File; allows preserve native rules, denials prompt human confirmation.',
  'sw.unattended.title': 'Unattended Mode (Auto Deny)',
  'sw.unattended.desc': 'When enabled, reviewer denials or errors return deny immediately without prompting.',
  'reviewer.title': 'Layer 2 Reviewer Routing',
  'reviewer.desc': 'Use any configured DSH provider model or the optional Codex Native Guardian',
  'backend.dsh': 'DSH Provider Model',
  'backend.codex': 'Codex Native Guardian',
  'dshMode.follow': 'Follow Active Session Model',
  'dshMode.custom': 'Select Specific DSH Model',
  'dshMode.followHint': 'Zero-config: reuses the active conversation provider and model automatically.',
  'dshCatalog.search': 'Search DSH providers or models…',
  'dshCatalog.empty': 'No connected DSH provider models found. Configure a provider in DSH Models settings or refresh.',
  'dshCatalog.effort': 'Reasoning Effort (optional)',
  'dshCatalog.effortDefault': 'Model Default',
  'dshCatalog.fallbackCodex': 'Fallback to Codex Guardian on DSH error',
  'dshCatalog.fallbackCodexDesc': 'Only invoked if the primary DSH provider fails or times out; still fails closed.',
  'codex.authOk': 'Codex Credentials Ready',
  'codex.authMissing': 'ag-guardian-host.exe Missing',
  'codex.authFail': 'Codex Auth Unavailable',
  'codex.refreshAuth': 'Check Auth & Catalog',
  'codex.model': 'Codex Reviewer Model',
  'codex.customModel': 'Custom Model ID (optional)',
  'codex.effort': 'Reasoning Effort',
  'codex.binaryPath': 'ag-guardian-host.exe Path (blank = auto)',
  'common.timeout': 'Review Timeout (sec, 10–90)',
  'common.proxy': 'Codex Proxy URL (optional)',
  'common.save': 'Save Reviewer Config',
  'common.saving': 'Saving…',
  'common.saved': 'Configuration saved and active.',
  'common.refresh': 'Refresh',
  'test.title': 'Static Lexer Workbench',
  'test.desc': 'Pure local dry-run — never executes commands or spends tokens',
  'test.placeholder': 'Enter a bash/pwsh command or apply_patch snippet…',
  'test.run': 'Inspect',
  'ledger.title': 'Audit Ledger',
  'ledger.all': 'All',
  'ledger.blocked': 'Blocked/Ask',
  'ledger.allowed': 'Allowed',
  'ledger.clear': 'Clear',
  'ledger.empty': 'No delete guard events recorded yet.',
  'update.title': 'Updates & Verification',
  'update.desc': 'Zero background requests; checks GitHub Releases only on click and verifies SHA256SUMS.txt + API digest',
  'update.check': 'Check Update',
  'update.checking': 'Checking…',
  'update.install': 'Verify & Install',
  'quick.label': 'Guard',
  'quick.routeFollow': 'DSH · Follow Session',
};

const TEST_SAMPLES = [
  { label: 'cmd /c rd /s', tool: 'pwsh', cmd: 'cmd /c rd /s /q C:\\temp\\stale' },
  { label: 'Remove-Item $dir -Recurse', tool: 'pwsh', cmd: 'Remove-Item $targetDir -Recurse -Force' },
  { label: 'git clean -fd', tool: 'bash', cmd: 'git clean -fd' },
  { label: 'apply_patch Delete', tool: 'apply_patch', cmd: '*** Begin Patch\n*** Delete File: src/legacy.ts\n*** End Patch' },
];

const VERDICT_LABELS = {
  fuse_denied: { zh: 'Layer 1 硬熔断', en: 'L1 Fuse Denied', tone: 'trip' },
  model_allowed: { zh: '审查放行', en: 'Allowed', tone: 'armed' },
  model_denied_ask: { zh: '拒绝 → 人工确认', en: 'Denied → Ask', tone: 'caution' },
  model_denied_unattended: { zh: '无人值守拒绝', en: 'Auto Denied', tone: 'trip' },
  review_error_ask: { zh: '审查异常 → 人工', en: 'Error → Ask', tone: 'caution' },
  review_error_unattended: { zh: '异常 → 自动拒绝', en: 'Error → Deny', tone: 'trip' },
};

function installStyles() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('style[data-plugin-css=' + JSON.stringify(STYLE_ID) + ']')) return;
  const tag = document.createElement('style');
  tag.dataset.plugin = 'dsh-delete-guard';
  tag.dataset.pluginCss = STYLE_ID;
  tag.textContent = CLIENT_CSS;
  document.head.appendChild(tag);
}

function apiUrl(pathname) {
  try {
    const page = new URL(window.location.href || window.location.origin + '/');
    const declared = typeof document !== 'undefined' && document.baseURI ? new URL(document.baseURI, page) : null;
    const base = declared && declared.origin === page.origin ? new URL(declared.href) : new URL(page.origin + '/');
    if (!base.pathname.endsWith('/')) base.pathname += '/';
    base.search = '';
    base.hash = '';
    return new URL(pathname.replace(/^\/+/, ''), base).toString();
  } catch {
    return pathname;
  }
}

async function apiJson(pathname, init) {
  const res = await fetch(apiUrl(ROUTE_PREFIX + pathname), {
    cache: 'no-store',
    credentials: 'same-origin',
    ...(init || {}),
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    throw new Error(data?.error || (`HTTP ${res.status}`));
  }
  return data;
}

function ShieldIcon({ size = 18 }) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  },
    h('path', { d: 'M12 3L5 6v5.5c0 4.6 3 8.1 7 9.5 4-1.4 7-4.9 7-9.5V6l-7-3z' }),
    h('path', { d: 'M9.2 12.1l2 2 3.8-4.2' })
  );
}

function CheckIcon() {
  return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
    h('path', {
      d: 'M3.5 8.5 6.5 11.5 12.5 4.5',
      stroke: 'currentColor',
      strokeWidth: 1.6,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    })
  );
}

function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    getSnapshot: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    set(next) {
      state = next;
      for (const fn of [...listeners]) fn();
    },
    patch(partial) {
      this.set({ ...state, ...partial });
    },
  };
}

function mergeCatalogGroups(hostProviders, remoteCatalog) {
  const byProvider = new Map();
  const ingest = (groups) => {
    if (!Array.isArray(groups)) return;
    for (const g of groups) {
      if (!g || typeof g.id !== 'string') continue;
      const existing = byProvider.get(g.id);
      const models = Array.isArray(g.models) ? g.models : [];
      if (!existing || models.length > existing.models.length) {
        byProvider.set(g.id, {
          id: g.id,
          name: g.name || g.id,
          models: models.map((m) => ({
            id: m.id,
            name: m.name || m.id,
            description: m.description || '',
            reasoning: m.reasoning || null,
          })),
        });
      }
    }
  };
  ingest(hostProviders?.groups);
  ingest(remoteCatalog?.groups);
  return [...byProvider.values()].sort((a, b) => {
    const rank = (id) => (id === 'deepseek-account' ? 0 : id === 'deepseek-official' ? 1 : 2);
    return rank(a.id) - rank(b.id) || a.name.localeCompare(b.name);
  });
}

function summarizeRoute(cfg, t) {
  if (!cfg) return '…';
  if (cfg.reviewerBackend === 'codex') {
    return `Codex · ${cfg.codexModel || 'codex-auto-review'}`;
  }
  if (cfg.dshModelMode === 'custom' && cfg.dshProvider && cfg.dshModel) {
    return `DSH · ${cfg.dshProvider}/${cfg.dshModel}`;
  }
  return t('quick.routeFollow');
}

function computePosture(cfg, t) {
  if (!cfg) return { tone: 'off', label: '…' };
  if (cfg.enableDestructiveFuse && cfg.reviewOnAnyDelete) {
    return { tone: 'armed', label: t('posture.armed') };
  }
  if (cfg.enableDestructiveFuse) {
    return { tone: 'caution', label: t('posture.fuseOnly') };
  }
  if (cfg.reviewOnAnyDelete) {
    return { tone: 'caution', label: t('posture.reviewOnly') };
  }
  return { tone: 'off', label: t('posture.off') };
}

function InterlockSwitch({ title, layerTag, desc, checked, disabled, onToggle }) {
  return h('button', {
    type: 'button',
    role: 'switch',
    'aria-checked': Boolean(checked),
    className: 'dg-switch-row',
    disabled: Boolean(disabled),
    onClick: onToggle,
  },
    h('span', { className: 'dg-switch-copy' },
      h('span', { className: 'dg-switch-title-row' },
        h('span', { className: 'dg-switch-title' }, title),
        layerTag ? h('span', { className: 'dg-layer-tag' }, layerTag) : null
      ),
      h('span', { className: 'dg-switch-desc' }, desc)
    ),
    h('span', { className: 'dg-track', 'data-checked': checked ? 'true' : 'false', 'aria-hidden': true },
      h('span', { className: 'dg-thumb' })
    )
  );
}

function DeleteGuardPanel({ store, actions, t, embedded = false }) {
  const snap = React.useSyncExternalStore(
    (fn) => store.subscribe(fn),
    () => store.getSnapshot(),
    () => store.getSnapshot()
  );

  const cfg = snap.status?.config;
  const stats = snap.status?.stats || {};
  const recent = Array.isArray(snap.status?.recent) ? snap.status.recent : [];
  const codexAuth = snap.status?.codexAuth || null;
  const codexBinary = snap.status?.codexBinary || null;
  const codexPresets = Array.isArray(snap.status?.codexPresets) ? snap.status.codexPresets : [
    { id: 'codex-auto-review', label: 'codex-auto-review' },
    { id: 'gpt-6-luna', label: 'gpt-6-luna' },
    { id: 'gpt-5.4-mini', label: 'gpt-5.4-mini' },
  ];
  const codexEfforts = Array.isArray(snap.status?.codexEfforts)
    ? snap.status.codexEfforts
    : ['low', 'medium', 'high', 'xhigh', 'max'];

  const catalogGroups = React.useMemo(
    () => mergeCatalogGroups(snap.status?.providers, snap.remoteCatalog),
    [snap.status?.providers, snap.remoteCatalog]
  );

  // Local draft for reviewer form (switches save immediately)
  const [draft, setDraft] = React.useState(null);
  const [dirty, setDirty] = React.useState(false);
  const [savingSwitch, setSavingSwitch] = React.useState(false);
  const [savingForm, setSavingForm] = React.useState(false);
  const [checkingAuth, setCheckingAuth] = React.useState(false);
  const [notice, setNotice] = React.useState(null);
  const [search, setSearch] = React.useState('');
  const [testTool, setTestTool] = React.useState('pwsh');
  const [testCmd, setTestCmd] = React.useState('');
  const [testOut, setTestOut] = React.useState(null);
  const [testing, setTesting] = React.useState(false);
  const [ledgerFilter, setLedgerFilter] = React.useState('all');
  const [checkingUpdate, setCheckingUpdate] = React.useState(false);
  const [installingUpdate, setInstallingUpdate] = React.useState(false);
  const [updateInfo, setUpdateInfo] = React.useState(null);
  const [updateNotice, setUpdateNotice] = React.useState(null);

  React.useEffect(() => {
    void actions.refresh();
  }, [actions]);

  React.useEffect(() => {
    if (cfg && !dirty) {
      setDraft({
        reviewerBackend: cfg.reviewerBackend,
        dshModelMode: cfg.dshModelMode,
        dshProvider: cfg.dshProvider || '',
        dshModel: cfg.dshModel || '',
        dshReasoningEffort: cfg.dshReasoningEffort || '',
        codexModel: cfg.codexModel || 'codex-auto-review',
        codexEffort: cfg.codexEffort || 'low',
        codexGuardianPath: cfg.codexGuardianPath || '',
        fallbackToCodex: Boolean(cfg.fallbackToCodex),
        reviewTimeoutSeconds: cfg.reviewTimeoutSeconds || 60,
        proxy: cfg.proxy || '',
      });
    }
  }, [cfg, dirty]);

  const form = draft || {
    reviewerBackend: 'dsh',
    dshModelMode: 'follow_session',
    dshProvider: '',
    dshModel: '',
    dshReasoningEffort: '',
    codexModel: 'codex-auto-review',
    codexEffort: 'low',
    codexGuardianPath: '',
    fallbackToCodex: false,
    reviewTimeoutSeconds: 60,
    proxy: '',
  };

  const updateDraft = (patch) => {
    setDirty(true);
    setNotice(null);
    setDraft((prev) => ({ ...(prev || form), ...patch }));
  };

  const toggleSwitch = async (key, nextVal) => {
    setSavingSwitch(true);
    setNotice(null);
    try {
      await actions.patchConfig({ [key]: nextVal });
    } catch (err) {
      setNotice({ tone: 'trip', text: String(err?.message || err) });
    } finally {
      setSavingSwitch(false);
    }
  };

  const saveReviewerForm = async () => {
    setSavingForm(true);
    setNotice(null);
    try {
      const payload = {
        reviewerBackend: form.reviewerBackend,
        dshModelMode: form.dshModelMode,
        dshProvider: form.dshProvider.trim(),
        dshModel: form.dshModel.trim(),
        dshReasoningEffort: form.dshReasoningEffort.trim(),
        codexModel: form.codexModel.trim() || 'codex-auto-review',
        codexEffort: form.codexEffort,
        codexGuardianPath: form.codexGuardianPath.trim(),
        fallbackToCodex: Boolean(form.fallbackToCodex),
        reviewTimeoutSeconds: Number(form.reviewTimeoutSeconds) || 60,
        proxy: form.proxy.trim(),
      };
      await actions.patchConfig(payload);
      setDirty(false);
      setNotice({ tone: 'armed', text: t('common.saved') });
    } catch (err) {
      setNotice({ tone: 'trip', text: String(err?.message || err) });
    } finally {
      setSavingForm(false);
    }
  };

  const runDryTest = async (toolOverride, cmdOverride) => {
    const useTool = toolOverride || testTool;
    const useCmd = (cmdOverride !== undefined ? cmdOverride : testCmd).trim();
    if (!useCmd) {
      setTestOut({ tone: 'caution', title: '请输入命令', detail: '请先输入一条命令或点击上方示例。' });
      return;
    }
    setTesting(true);
    try {
      const res = await actions.testRule(useTool, useCmd);
      const r = res?.result || {};
      if (r.action === 'fuse_deny') {
        setTestOut({ tone: 'trip', title: `Layer 1 硬熔断拦截 · ${r.code}`, detail: r.reason });
      } else if (r.action === 'review_delete') {
        const routeDesc = summarizeRoute(cfg, t);
        setTestOut({
          tone: 'caution',
          title: `Layer 2 触发模型审查 · ${r.code}`,
          detail: `${r.detail || ''} — 将送交 ${routeDesc} 判定。`,
        });
      } else {
        setTestOut({
          tone: 'armed',
          title: '快速直通（非删除操作）',
          detail: '不消耗 Token，零延迟放行并保留 DSH 原生权限规则。',
        });
      }
    } catch (err) {
      setTestOut({ tone: 'trip', title: '试测失败', detail: String(err?.message || err) });
    } finally {
      setTesting(false);
    }
  };

  const onCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateNotice({ tone: 'caution', title: '正在查询 GitHub Releases…', detail: 'k08255-lxm/dsh-delete-guard' });
    try {
      const data = await actions.checkUpdate();
      setUpdateInfo(data);
      if (data.status === 'current') {
        setUpdateNotice({
          tone: 'armed',
          title: `当前已是最新版本 v${data.currentVersion}`,
          detail: `远端最新 Release：v${data.latestVersion}`,
        });
      } else if (data.status === 'available') {
        const sizeKb = typeof data.provenance?.packageSizeBytes === 'number'
          ? `${Math.max(1, Math.round(data.provenance.packageSizeBytes / 1024))} KB`
          : '未知大小';
        setUpdateNotice({
          tone: 'caution',
          title: `发现新版本 v${data.latestVersion}（当前 v${data.currentVersion}）`,
          detail: `${data.packageName || 'release.zip'} · ${sizeKb} · 校验方式：${data.provenance?.verifySource || 'SHA-256'}`,
        });
      } else {
        setUpdateNotice({
          tone: 'trip',
          title: '检查更新未完成',
          detail: data.error || data.status || '未知状态',
        });
      }
    } catch (err) {
      setUpdateNotice({ tone: 'trip', title: '检查更新失败', detail: String(err?.message || err) });
    } finally {
      setCheckingUpdate(false);
    }
  };

  const onInstallUpdate = async () => {
    if (!updateInfo?.tag) return;
    setInstallingUpdate(true);
    setUpdateNotice({ tone: 'caution', title: `正在下载并校验 ${updateInfo.tag}…`, detail: '校验 SHA256SUMS.txt 与 GitHub API digest' });
    try {
      await actions.installUpdate(updateInfo.tag, updateInfo.latestVersion);
      let attempts = 0;
      const poll = async () => {
        attempts++;
        const st = await actions.updateStatus();
        if (st?.status === 'completed') {
          setInstallingUpdate(false);
          setUpdateNotice({
            tone: 'armed',
            title: `更新完成：v${st.targetVersion}`,
            detail: `已通过 SHA-256 校验（${String(st.verifiedSha256 || '').slice(0, 16)}…），请重启 DSH 加载新版。`,
          });
          setUpdateInfo(null);
          return;
        }
        if (st?.status === 'failed') {
          setInstallingUpdate(false);
          setUpdateNotice({ tone: 'trip', title: '更新已安全中止（原文件未改动）', detail: st.error || '校验失败' });
          return;
        }
        if (attempts < 60) setTimeout(() => { void poll(); }, 700);
        else setInstallingUpdate(false);
      };
      setTimeout(() => { void poll(); }, 600);
    } catch (err) {
      setInstallingUpdate(false);
      setUpdateNotice({ tone: 'trip', title: '启动更新失败', detail: String(err?.message || err) });
    }
  };

  const filteredGroups = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalogGroups
      .map((g) => ({
        ...g,
        models: q
          ? g.models.filter((m) =>
              g.name.toLowerCase().includes(q)
              || g.id.toLowerCase().includes(q)
              || m.name.toLowerCase().includes(q)
              || m.id.toLowerCase().includes(q))
          : g.models,
      }))
      .filter((g) => g.models.length > 0);
  }, [catalogGroups, search]);

  const selectedDshModelMeta = React.useMemo(() => {
    for (const g of catalogGroups) {
      if (g.id !== form.dshProvider) continue;
      const found = g.models.find((m) => m.id === form.dshModel);
      if (found) return found;
    }
    return null;
  }, [catalogGroups, form.dshProvider, form.dshModel]);

  const advertisedEfforts = selectedDshModelMeta?.reasoning?.efforts || [];
  const posture = computePosture(cfg, t);
  const filteredLedger = React.useMemo(() => {
    if (ledgerFilter === 'blocked') {
      return recent.filter((item) => item.decision !== 'allow');
    }
    if (ledgerFilter === 'allowed') {
      return recent.filter((item) => item.decision === 'allow');
    }
    return recent;
  }, [recent, ledgerFilter]);

  const codexStatusTone = codexAuth?.ok ? 'armed' : (codexBinary?.found ? 'caution' : 'trip');
  const codexStatusText = codexAuth?.ok
    ? `${t('codex.authOk')}（${codexBinary?.origin || 'local'}）`
    : (!codexBinary?.found ? t('codex.authMissing') : `${t('codex.authFail')} (${codexAuth?.status || 'unverified'})`);

  return h('div', { className: embedded ? 'dg-root dg-embedded' : 'dg-root' },
    h('div', { className: 'dg-shell' },
      // ── Focal Header: Safety Interlock + Telemetry Strip ──
      h('section', { className: 'dg-interlock' },
        h('div', { className: 'dg-interlock-top' },
          h('div', { className: 'dg-brand-col' },
            h('div', {
              className: 'dg-emblem',
              'data-posture': posture.tone === 'armed' ? 'armed' : (posture.tone === 'caution' ? 'partial' : 'off'),
            }, h(ShieldIcon, { size: 19 })),
            h('div', { className: 'dg-heading-wrap' },
              h('div', { className: 'dg-title-row' },
                h('h1', { className: 'dg-title' }, t('nav.title')),
                h('span', { className: 'dg-ver' }, 'v' + (snap.status?.version || '1.0.0'))
              ),
              h('p', { className: 'dg-subtitle' }, t('nav.subtitle'))
            )
          ),
          h('div', { className: 'dg-posture-col' },
            h('span', { className: 'dg-pill' },
              h('span', { className: 'dg-dot', 'data-tone': posture.tone }),
              h('span', { className: 'dg-pill-text' }, posture.label)
            ),
            h('span', { className: 'dg-pill', title: summarizeRoute(cfg, t) },
              h('span', { className: 'dg-dot', 'data-tone': 'accent' }),
              h('span', { className: 'dg-pill-text' }, summarizeRoute(cfg, t))
            ),
            h('button', {
              type: 'button',
              className: 'dg-btn dg-btn-sm',
              disabled: snap.loading,
              onClick: () => void actions.refresh(),
            }, t('common.refresh'))
          )
        ),
        h('div', { className: 'dg-telemetry' },
          h('div', { className: 'dg-metric' },
            h('span', { className: 'dg-metric-label' }, t('stat.fuse')),
            h('span', { className: 'dg-metric-value', 'data-tone': (stats.fuseBlocked || 0) > 0 ? 'trip' : undefined }, String(stats.fuseBlocked || 0))
          ),
          h('div', { className: 'dg-metric' },
            h('span', { className: 'dg-metric-label' }, t('stat.allow')),
            h('span', { className: 'dg-metric-value', 'data-tone': (stats.modelAllowed || 0) > 0 ? 'armed' : undefined }, String(stats.modelAllowed || 0))
          ),
          h('div', { className: 'dg-metric' },
            h('span', { className: 'dg-metric-label' }, t('stat.ask')),
            h('span', { className: 'dg-metric-value', 'data-tone': (stats.modelEscalated || 0) > 0 ? 'caution' : undefined }, String(stats.modelEscalated || 0))
          ),
          h('div', { className: 'dg-metric' },
            h('span', { className: 'dg-metric-label' }, t('stat.unattended')),
            h('span', { className: 'dg-metric-value', 'data-tone': (stats.unattendedDenied || 0) > 0 ? 'trip' : undefined }, String(stats.unattendedDenied || 0))
          )
        )
      ),

      snap.error
        ? h('div', { className: 'dg-banner', 'data-tone': 'trip' },
            h('span', { className: 'dg-banner-title' }, '无法连接到 Delete Guard 宿主接口'),
            h('span', null, snap.error)
          )
        : null,

      // ── Asymmetric Two-Column Workbench ──
      h('div', { className: 'dg-grid' },
        // Primary Column: Interlocks + Reviewer Bus
        h('div', { className: 'dg-col' },
          h('section', { className: 'dg-panel' },
            h('div', { className: 'dg-panel-head' },
              h('div', { className: 'dg-panel-title-group' },
                h('h2', { className: 'dg-panel-title' }, t('interlock.title')),
                h('p', { className: 'dg-panel-desc' }, t('interlock.desc'))
              )
            ),
            h('div', { className: 'dg-switch-list' },
              h(InterlockSwitch, {
                title: t('sw.fuse.title'),
                layerTag: 'L1',
                desc: t('sw.fuse.desc'),
                checked: Boolean(cfg?.enableDestructiveFuse ?? true),
                disabled: savingSwitch || !cfg,
                onToggle: () => void toggleSwitch('enableDestructiveFuse', !cfg?.enableDestructiveFuse),
              }),
              h(InterlockSwitch, {
                title: t('sw.review.title'),
                layerTag: 'L2',
                desc: t('sw.review.desc'),
                checked: Boolean(cfg?.reviewOnAnyDelete ?? true),
                disabled: savingSwitch || !cfg,
                onToggle: () => void toggleSwitch('reviewOnAnyDelete', !cfg?.reviewOnAnyDelete),
              }),
              h(InterlockSwitch, {
                title: t('sw.unattended.title'),
                desc: t('sw.unattended.desc'),
                checked: Boolean(cfg?.unattendedMode ?? false),
                disabled: savingSwitch || !cfg,
                onToggle: () => void toggleSwitch('unattendedMode', !cfg?.unattendedMode),
              })
            )
          ),

          h('section', { className: 'dg-panel' },
            h('div', { className: 'dg-panel-head' },
              h('div', { className: 'dg-panel-title-group' },
                h('h2', { className: 'dg-panel-title' }, t('reviewer.title')),
                h('p', { className: 'dg-panel-desc' }, t('reviewer.desc'))
              ),
              h('button', {
                type: 'button',
                className: 'dg-btn dg-btn-sm',
                disabled: checkingAuth,
                onClick: async () => {
                  setCheckingAuth(true);
                  try { await actions.checkAuth(); } finally { setCheckingAuth(false); }
                },
              }, t('codex.refreshAuth'))
            ),

            // Signature Segmented Control: DSH Provider vs Codex Guardian
            h('div', { className: 'dg-segmented', role: 'group', 'aria-label': t('reviewer.title') },
              h('button', {
                type: 'button',
                className: 'dg-seg-btn',
                'aria-pressed': form.reviewerBackend === 'dsh',
                onClick: () => updateDraft({ reviewerBackend: 'dsh' }),
              }, t('backend.dsh')),
              h('button', {
                type: 'button',
                className: 'dg-seg-btn',
                'aria-pressed': form.reviewerBackend === 'codex',
                onClick: () => updateDraft({ reviewerBackend: 'codex' }),
              }, t('backend.codex'))
            ),

            form.reviewerBackend === 'dsh'
              ? h(React.Fragment, null,
                  h('div', { className: 'dg-segmented', role: 'group' },
                    h('button', {
                      type: 'button',
                      className: 'dg-seg-btn',
                      'aria-pressed': form.dshModelMode === 'follow_session',
                      onClick: () => updateDraft({ dshModelMode: 'follow_session' }),
                    }, t('dshMode.follow')),
                    h('button', {
                      type: 'button',
                      className: 'dg-seg-btn',
                      'aria-pressed': form.dshModelMode === 'custom',
                      onClick: () => updateDraft({ dshModelMode: 'custom' }),
                    }, t('dshMode.custom'))
                  ),

                  form.dshModelMode === 'follow_session'
                    ? h('div', { className: 'dg-banner' }, t('dshMode.followHint'))
                    : h(React.Fragment, null,
                        h('div', { className: 'dg-catalog' },
                          h('input', {
                            type: 'text',
                            className: 'dg-input dg-catalog-search',
                            placeholder: t('dshCatalog.search'),
                            value: search,
                            onChange: (e) => setSearch(e.target.value),
                          }),
                          h('div', { className: 'dg-catalog-scroll', role: 'listbox' },
                            filteredGroups.length === 0
                              ? h('div', { className: 'dg-empty', style: { border: 'none', padding: '14px 8px' } }, t('dshCatalog.empty'))
                              : filteredGroups.map((group) =>
                                  h('div', { key: group.id },
                                    h('div', { className: 'dg-provider-label' }, `${group.name} (${group.id})`),
                                    group.models.map((m) => {
                                      const selected = form.dshProvider === group.id && form.dshModel === m.id;
                                      return h('button', {
                                        key: m.id,
                                        type: 'button',
                                        role: 'option',
                                        'aria-selected': selected,
                                        className: 'dg-model-opt',
                                        onClick: () => updateDraft({
                                          dshProvider: group.id,
                                          dshModel: m.id,
                                          dshReasoningEffort: '',
                                        }),
                                      },
                                        h('div', { style: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1px' } },
                                          h('span', { className: 'dg-model-opt-name' }, m.name),
                                          m.name !== m.id ? h('span', { className: 'dg-model-opt-id' }, m.id) : null
                                        ),
                                        selected ? h('span', { className: 'dg-model-check' }, h(CheckIcon)) : null
                                      );
                                    })
                                  )
                                )
                          )
                        ),
                        h('div', { className: 'dg-field-grid' },
                          h('label', { className: 'dg-field' },
                            h('span', { className: 'dg-field-label' }, 'Provider ID'),
                            h('input', {
                              type: 'text',
                              className: 'dg-input dg-input-mono',
                              placeholder: '例如 deepseek-official',
                              value: form.dshProvider,
                              onChange: (e) => updateDraft({ dshProvider: e.target.value }),
                            })
                          ),
                          h('label', { className: 'dg-field' },
                            h('span', { className: 'dg-field-label' }, 'Model ID'),
                            h('input', {
                              type: 'text',
                              className: 'dg-input dg-input-mono',
                              placeholder: '例如 deepseek-v4-flash',
                              value: form.dshModel,
                              onChange: (e) => updateDraft({ dshModel: e.target.value }),
                            })
                          )
                        )
                      ),

                  // Optional DSH reasoning effort pills (auto-populated from selected model or standard quick options)
                  h('div', { className: 'dg-field' },
                    h('span', { className: 'dg-field-label' }, t('dshCatalog.effort')),
                    h('div', { className: 'dg-chips' },
                      h('button', {
                        type: 'button',
                        className: 'dg-chip',
                        'aria-pressed': !form.dshReasoningEffort,
                        onClick: () => updateDraft({ dshReasoningEffort: '' }),
                      }, t('dshCatalog.effortDefault')),
                      (advertisedEfforts.length > 0
                        ? advertisedEfforts
                        : [{ id: 'low', name: 'low' }, { id: 'medium', name: 'medium' }, { id: 'high', name: 'high' }]
                      ).map((ef) =>
                        h('button', {
                          key: ef.id,
                          type: 'button',
                          className: 'dg-chip',
                          'aria-pressed': form.dshReasoningEffort === ef.id,
                          onClick: () => updateDraft({ dshReasoningEffort: ef.id }),
                        }, ef.name || ef.id)
                      )
                    )
                  ),

                  h(InterlockSwitch, {
                    title: t('dshCatalog.fallbackCodex'),
                    desc: t('dshCatalog.fallbackCodexDesc'),
                    checked: Boolean(form.fallbackToCodex),
                    disabled: false,
                    onToggle: () => updateDraft({ fallbackToCodex: !form.fallbackToCodex }),
                  })
                )
              : h(React.Fragment, null,
                  h('div', { className: 'dg-banner', 'data-tone': codexStatusTone },
                    h('span', { className: 'dg-banner-title' }, codexStatusText),
                    codexBinary?.exePath ? h('span', { style: { fontFamily: 'var(--dg-mono)', fontSize: '11px' } }, codexBinary.exePath) : null
                  ),
                  h('div', { className: 'dg-field' },
                    h('span', { className: 'dg-field-label' }, t('codex.model')),
                    h('div', { className: 'dg-chips' },
                      codexPresets.map((p) =>
                        h('button', {
                          key: p.id,
                          type: 'button',
                          className: 'dg-chip dg-chip-mono',
                          'aria-pressed': form.codexModel === p.id,
                          onClick: () => updateDraft({ codexModel: p.id }),
                        }, p.id)
                      )
                    )
                  ),
                  h('div', { className: 'dg-field-grid' },
                    h('label', { className: 'dg-field' },
                      h('span', { className: 'dg-field-label' }, t('codex.customModel')),
                      h('input', {
                        type: 'text',
                        className: 'dg-input dg-input-mono',
                        value: form.codexModel,
                        onChange: (e) => updateDraft({ codexModel: e.target.value }),
                      })
                    ),
                    h('label', { className: 'dg-field' },
                      h('span', { className: 'dg-field-label' }, t('codex.binaryPath')),
                      h('input', {
                        type: 'text',
                        className: 'dg-input dg-input-mono',
                        placeholder: '留空自动复用本地二进制',
                        value: form.codexGuardianPath,
                        onChange: (e) => updateDraft({ codexGuardianPath: e.target.value }),
                      })
                    )
                  ),
                  h('div', { className: 'dg-field' },
                    h('span', { className: 'dg-field-label' }, t('codex.effort')),
                    h('div', { className: 'dg-chips' },
                      codexEfforts.map((ef) =>
                        h('button', {
                          key: ef,
                          type: 'button',
                          className: 'dg-chip dg-chip-mono',
                          'aria-pressed': form.codexEffort === ef,
                          onClick: () => updateDraft({ codexEffort: ef }),
                        }, ef)
                      )
                    )
                  )
                ),

            h('div', { className: 'dg-field-grid' },
              h('label', { className: 'dg-field' },
                h('span', { className: 'dg-field-label' }, t('common.timeout')),
                h('input', {
                  type: 'number',
                  min: 10,
                  max: 90,
                  className: 'dg-input',
                  value: form.reviewTimeoutSeconds,
                  onChange: (e) => updateDraft({ reviewTimeoutSeconds: Number(e.target.value) }),
                })
              ),
              form.reviewerBackend === 'codex' || form.fallbackToCodex
                ? h('label', { className: 'dg-field' },
                    h('span', { className: 'dg-field-label' }, t('common.proxy')),
                    h('input', {
                      type: 'text',
                      className: 'dg-input dg-input-mono',
                      placeholder: 'http://127.0.0.1:7890',
                      value: form.proxy,
                      onChange: (e) => updateDraft({ proxy: e.target.value }),
                    })
                  )
                : h('div')
            ),

            notice ? h('div', { className: 'dg-banner', 'data-tone': notice.tone }, notice.text) : null,

            h('div', { className: 'dg-actions' },
              h('span', { className: 'dg-panel-desc' }, dirty ? '有未保存的审查路由改动' : '配置已与宿主同步'),
              h('button', {
                type: 'button',
                className: 'dg-btn dg-btn-primary',
                disabled: savingForm || !cfg,
                onClick: () => void saveReviewerForm(),
              }, savingForm ? t('common.saving') : t('common.save'))
            )
          )
        ),

        // Secondary Column: Static Lexer Workbench + Audit Ledger
        h('div', { className: 'dg-col' },
          h('section', { className: 'dg-panel' },
            h('div', { className: 'dg-panel-head' },
              h('div', { className: 'dg-panel-title-group' },
                h('h2', { className: 'dg-panel-title' }, t('test.title')),
                h('p', { className: 'dg-panel-desc' }, t('test.desc'))
              ),
              h('select', {
                className: 'dg-select dg-input-mono',
                style: { width: 'auto', padding: '4px 8px', height: '26px' },
                value: testTool,
                onChange: (e) => setTestTool(e.target.value),
                'aria-label': 'Tool type',
              },
                h('option', { value: 'pwsh' }, 'pwsh'),
                h('option', { value: 'bash' }, 'bash'),
                h('option', { value: 'terminal_send' }, 'terminal_send'),
                h('option', { value: 'apply_patch' }, 'apply_patch')
              )
            ),
            h('div', { className: 'dg-chips' },
              TEST_SAMPLES.map((s) =>
                h('button', {
                  key: s.label,
                  type: 'button',
                  className: 'dg-chip dg-chip-mono',
                  onClick: () => {
                    setTestTool(s.tool);
                    setTestCmd(s.cmd);
                    void runDryTest(s.tool, s.cmd);
                  },
                }, s.label)
              )
            ),
            h('textarea', {
              className: 'dg-textarea dg-textarea-mono',
              placeholder: t('test.placeholder'),
              value: testCmd,
              onChange: (e) => setTestCmd(e.target.value),
              onKeyDown: (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void runDryTest();
                }
              },
            }),
            h('div', { className: 'dg-actions' },
              h('span', { className: 'dg-panel-desc' }, 'Ctrl + Enter 快速试测'),
              h('button', {
                type: 'button',
                className: 'dg-btn',
                disabled: testing,
                onClick: () => void runDryTest(),
              }, t('test.run'))
            ),
            testOut
              ? h('div', { className: 'dg-banner', 'data-tone': testOut.tone },
                  h('span', { className: 'dg-banner-title' }, testOut.title),
                  h('span', null, testOut.detail)
                )
              : null
          ),

          h('section', { className: 'dg-panel' },
            h('div', { className: 'dg-panel-head' },
              h('h2', { className: 'dg-panel-title' }, t('ledger.title')),
              h('div', { className: 'dg-btn-group' },
                h('div', { className: 'dg-filter-tabs', role: 'group' },
                  ['all', 'blocked', 'allowed'].map((f) =>
                    h('button', {
                      key: f,
                      type: 'button',
                      className: 'dg-filter-tab',
                      'aria-pressed': ledgerFilter === f,
                      onClick: () => setLedgerFilter(f),
                    }, t('ledger.' + f))
                  )
                ),
                h('button', {
                  type: 'button',
                  className: 'dg-btn dg-btn-sm',
                  onClick: () => void actions.clearLogs(),
                }, t('ledger.clear'))
              )
            ),
            h('div', { className: 'dg-ledger' },
              filteredLedger.length === 0
                ? h('div', { className: 'dg-empty' }, t('ledger.empty'))
                : filteredLedger.map((item, idx) => {
                    const meta = VERDICT_LABELS[item.kind] || {
                      zh: item.decision || 'allow',
                      en: item.decision || 'allow',
                      tone: item.decision === 'deny' ? 'trip' : (item.decision === 'ask' ? 'caution' : 'armed'),
                    };
                    const when = item.at ? new Date(item.at).toLocaleTimeString() : '';
                    const routeInfo = item.backend === 'local-fuse'
                      ? 'L1-fuse'
                      : [item.backend, item.provider && item.model ? `${item.provider}/${item.model}` : item.model].filter(Boolean).join(' · ');
                    const timing = typeof item.elapsedMs === 'number' ? `${item.elapsedMs}ms` : '';
                    const metaLine = [item.tool, item.rule, routeInfo, timing, when].filter(Boolean).join(' · ');

                    return h('article', {
                      key: `${item.at || idx}-${idx}`,
                      className: 'dg-entry',
                      'data-tone': meta.tone,
                    },
                      h('div', { className: 'dg-entry-top' },
                        h('span', { className: 'dg-verdict', 'data-tone': meta.tone }, meta.zh),
                        h('span', { className: 'dg-entry-meta' }, metaLine)
                      ),
                      item.command ? h('div', { className: 'dg-entry-cmd' }, item.command) : null,
                      item.reason ? h('div', { className: 'dg-entry-reason' }, item.reason) : null
                    );
                  })
            )
          ),

          h('section', { className: 'dg-panel' },
            h('div', { className: 'dg-panel-head' },
              h('div', { className: 'dg-panel-title-group' },
                h('h2', { className: 'dg-panel-title' }, t('update.title')),
                h('p', { className: 'dg-panel-desc' }, t('update.desc'))
              ),
              h('div', { className: 'dg-btn-group' },
                h('button', {
                  type: 'button',
                  className: 'dg-btn dg-btn-sm',
                  disabled: checkingUpdate || installingUpdate,
                  onClick: () => void onCheckUpdate(),
                }, checkingUpdate ? t('update.checking') : t('update.check')),
                updateInfo?.canInstall
                  ? h('button', {
                      type: 'button',
                      className: 'dg-btn dg-btn-primary dg-btn-sm',
                      disabled: installingUpdate,
                      onClick: () => void onInstallUpdate(),
                    }, `${t('update.install')} v${updateInfo.latestVersion}`)
                  : null
              )
            ),
            updateNotice
              ? h('div', { className: 'dg-banner', 'data-tone': updateNotice.tone },
                  h('span', { className: 'dg-banner-title' }, updateNotice.title),
                  h('span', null, updateNotice.detail)
                )
              : null
          )
        )
      )
    )
  );
}

function ComposerQuickGuard({ store, actions, t }) {
  const snap = React.useSyncExternalStore(
    (fn) => store.subscribe(fn),
    () => store.getSnapshot(),
    () => store.getSnapshot()
  );
  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const rootRef = React.useRef(null);
  const menuRef = React.useRef(null);
  const triggerRef = React.useRef(null);

  const cfg = snap.status?.config;
  const posture = computePosture(cfg, t);
  const routeText = summarizeRoute(cfg, t);

  const place = React.useCallback(() => {
    const node = triggerRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    const width = 304;
    const estimatedHeight = 264;
    const left = Math.max(10, Math.min(rect.right - width, window.innerWidth - width - 10));
    const spaceAbove = rect.top - 10;
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    if (spaceAbove >= estimatedHeight || spaceAbove >= spaceBelow) {
      setPos({ left, bottom: Math.max(10, window.innerHeight - rect.top + 8) });
    } else {
      setPos({ left, top: Math.max(10, Math.min(rect.bottom + 8, window.innerHeight - 120)) });
    }
  }, []);

  React.useEffect(() => {
    if (!open) return undefined;
    place();
    void actions.refresh();
    const onDown = (e) => {
      if (rootRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
    };
  }, [open, place, actions]);

  const flip = async (patch) => {
    setBusy(true);
    try { await actions.patchConfig(patch); } finally { setBusy(false); }
  };

  const popover = open && pos && typeof document !== 'undefined'
    ? createPortal(
        h('div', {
          ref: menuRef,
          className: 'dg-quick-menu',
          role: 'dialog',
          'aria-label': t('nav.title'),
          style: pos.top !== undefined
            ? { left: pos.left + 'px', top: pos.top + 'px' }
            : { left: pos.left + 'px', bottom: pos.bottom + 'px' },
        },
          h('div', { className: 'dg-quick-head' },
            h('span', { className: 'dg-quick-title' }, t('nav.title')),
            h('span', { className: 'dg-quick-route', title: routeText }, routeText)
          ),
          h('div', { className: 'dg-quick-divider' }),
          h('button', {
            type: 'button',
            role: 'switch',
            'aria-checked': Boolean(cfg?.enableDestructiveFuse ?? true),
            className: 'dg-quick-row',
            disabled: busy || !cfg,
            onClick: () => void flip({ enableDestructiveFuse: !cfg?.enableDestructiveFuse }),
          },
            h('span', null, 'L1 硬熔断'),
            h('span', { className: 'dg-track', 'data-checked': cfg?.enableDestructiveFuse ? 'true' : 'false' }, h('span', { className: 'dg-thumb' }))
          ),
          h('button', {
            type: 'button',
            role: 'switch',
            'aria-checked': Boolean(cfg?.reviewOnAnyDelete ?? true),
            className: 'dg-quick-row',
            disabled: busy || !cfg,
            onClick: () => void flip({ reviewOnAnyDelete: !cfg?.reviewOnAnyDelete }),
          },
            h('span', null, 'L2 删除模型审查'),
            h('span', { className: 'dg-track', 'data-checked': cfg?.reviewOnAnyDelete ? 'true' : 'false' }, h('span', { className: 'dg-thumb' }))
          ),
          h('button', {
            type: 'button',
            role: 'switch',
            'aria-checked': Boolean(cfg?.unattendedMode ?? false),
            className: 'dg-quick-row',
            disabled: busy || !cfg,
            onClick: () => void flip({ unattendedMode: !cfg?.unattendedMode }),
          },
            h('span', null, '无人值守模式'),
            h('span', { className: 'dg-track', 'data-checked': cfg?.unattendedMode ? 'true' : 'false' }, h('span', { className: 'dg-thumb' }))
          ),
          h('div', { className: 'dg-quick-divider' }),
          h('div', { className: 'dg-segmented', role: 'group' },
            h('button', {
              type: 'button',
              className: 'dg-seg-btn',
              'aria-pressed': (cfg?.reviewerBackend || 'dsh') === 'dsh',
              disabled: busy || !cfg,
              onClick: () => void flip(
                cfg?.dshModelMode === 'custom' && (!cfg?.dshProvider || !cfg?.dshModel)
                  ? { reviewerBackend: 'dsh', dshModelMode: 'follow_session' }
                  : { reviewerBackend: 'dsh' }
              ),
            }, 'DSH 供应商'),
            h('button', {
              type: 'button',
              className: 'dg-seg-btn',
              'aria-pressed': cfg?.reviewerBackend === 'codex',
              disabled: busy || !cfg,
              onClick: () => void flip({ reviewerBackend: 'codex' }),
            }, 'Codex 原生')
          )
        ),
        document.body
      )
    : null;

  return h('div', { ref: rootRef, className: 'dg-quick-root' },
    h('button', {
      ref: triggerRef,
      type: 'button',
      className: 'dg-quick-trigger',
      title: `${t('nav.title')} · ${posture.label} · ${routeText}`,
      'aria-label': `${t('nav.title')} ${posture.label}`,
      'aria-expanded': open,
      onClick: () => setOpen((v) => !v),
    },
      h('span', { className: 'dg-quick-dot', 'data-tone': posture.tone }),
      h(ShieldIcon, { size: 14 }),
      h('span', null, t('quick.label'))
    ),
    popover
  );
}

const inject = ['slots', 'locale'];

function apply(ctx) {
  ctx.effect(() => {
    installStyles();
    return () => {
      if (typeof document !== 'undefined') {
        document.querySelector('style[data-plugin="dsh-delete-guard"]')?.remove();
      }
    };
  }, 'dsh-delete-guard: styles');

  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-delete-guard: locales');
  const t = ctx.locale.bind(NS);

  const store = createStore({
    status: null,
    remoteCatalog: null,
    loading: false,
    error: null,
  });

  let remoteSession = null;
  if (typeof ctx.inject === 'function') {
    ctx.inject(['remote', 'remote.session'], (host) => {
      remoteSession = host.remote?.session || null;
      const pullRemoteCatalog = async () => {
        if (!remoteSession || typeof remoteSession.modelCatalog !== 'function') return;
        try {
          const resp = await remoteSession.modelCatalog();
          if (resp?.ok && resp.value) {
            store.patch({ remoteCatalog: resp.value });
          }
        } catch {}
      };
      void pullRemoteCatalog();
      const unsubAdapters = host.remote?.$on?.('llm/adapters-updated', () => { void pullRemoteCatalog(); });
      const unsubSettings = host.remote?.$on?.('settings/document-updated', () => { void pullRemoteCatalog(); });
      return () => {
        if (remoteSession === host.remote?.session) remoteSession = null;
        try { unsubAdapters?.(); } catch {}
        try { unsubSettings?.(); } catch {}
      };
    });
  }

  const actions = {
    async refresh() {
      store.patch({ loading: true });
      try {
        const status = await apiJson('/status', { method: 'GET' });
        store.patch({ status, loading: false, error: null });
      } catch (err) {
        store.patch({ loading: false, error: String(err?.message || err) });
      }
      if (remoteSession && typeof remoteSession.modelCatalog === 'function') {
        try {
          const resp = await remoteSession.modelCatalog();
          if (resp?.ok && resp.value) {
            store.patch({ remoteCatalog: resp.value });
          }
        } catch {}
      }
    },
    async patchConfig(patch) {
      const res = await apiJson('/config', {
        method: 'POST',
        body: JSON.stringify(patch),
      });
      if (res?.config && store.getSnapshot().status) {
        store.patch({ status: { ...store.getSnapshot().status, config: res.config } });
      }
      void actions.refresh();
      return res;
    },
    async testRule(tool, command) {
      return apiJson('/test', {
        method: 'POST',
        body: JSON.stringify({ tool, command }),
      });
    },
    async checkAuth() {
      const res = await apiJson('/check-auth', { method: 'POST', body: '{}' });
      const cur = store.getSnapshot().status;
      if (cur && res) {
        store.patch({
          status: {
            ...cur,
            codexAuth: res.codexAuth ?? cur.codexAuth,
            providers: res.providers ?? cur.providers,
          },
        });
      }
      return res;
    },
    async clearLogs() {
      await apiJson('/logs/clear', { method: 'POST', body: '{}' });
      await actions.refresh();
    },
    async checkUpdate() {
      return apiJson('/update/check', { method: 'POST', body: '{}' });
    },
    async installUpdate(tag, version) {
      return apiJson('/update/install', { method: 'POST', body: JSON.stringify({ tag, version }) });
    },
    async updateStatus() {
      return apiJson('/update/status', { method: 'GET' });
    },
  };

  // Initial background status fetch
  void actions.refresh();

  const FullPage = () => h(DeleteGuardPanel, { store, actions, t, embedded: false });
  const EmbeddedPage = ({ view } = {}) => {
    if (view === 'summary') {
      const cfg = store.getSnapshot().status?.config;
      return h('span', null, `${computePosture(cfg, t).label} · ${summarizeRoute(cfg, t)}`);
    }
    return h(DeleteGuardPanel, { store, actions, t, embedded: true });
  };
  const QuickControl = () => h(ComposerQuickGuard, { store, actions, t });

  const registerSafe = (slotName, spec, Component) => {
    ctx.slots.inject(slotName, () => ctx.slots.register(spec, Component));
  };

  // 1. Left navigation rail + main page
  registerSafe('sidebar.panellist', {
    name: 'sidebar.panellist',
    id: 'dsh-delete-guard',
    order: 35,
    label: () => t('nav.label'),
    locale: NS,
  }, ({ size = 18 } = {}) => h(ShieldIcon, { size }));

  registerSafe('main', {
    name: 'main',
    key: 'dsh-delete-guard',
    locale: NS,
  }, FullPage);

  // 2. Settings dialog section
  registerSafe('settings.section', {
    name: 'settings.section',
    id: 'dsh-delete-guard',
    order: 75,
    label: () => t('nav.label'),
    locale: NS,
  }, EmbeddedPage);

  registerSafe('settings.section.icon', {
    name: 'settings.section.icon',
    id: 'dsh-delete-guard',
  }, ({ size = 16 } = {}) => h(ShieldIcon, { size }));

  // 3. Plugins detail config slot
  registerSafe('plugins.bundle.config', {
    name: 'plugins.bundle.config',
    key: 'dsh-delete-guard',
    locale: NS,
  }, EmbeddedPage);

  registerSafe('plugins.row.config', {
    name: 'plugins.row.config',
    key: 'dsh-delete-guard#delete-guard',
    locale: NS,
  }, EmbeddedPage);

  // 4. Composer quick shield popover
  registerSafe('conversation.input.right', {
    name: 'conversation.input.right',
    id: 'dsh-delete-guard-quick',
    order: 5,
    label: () => t('quick.label'),
    locale: NS,
  }, QuickControl);
}

module.exports = {
  name: 'dsh-delete-guard',
  inject,
  apply,
  mergeCatalogGroups,
  summarizeRoute,
  computePosture,
};
