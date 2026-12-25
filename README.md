# Delete Guard for DeepSeek Harness (DSH)

[中文说明](#中文说明) | [English](#english)

---

## 中文说明

`dsh-delete-guard` 是面向 **DeepSeek Harness (DSH)** 的原生防误删安全插件（兼容 DSH `0.2.1-rc.1` ~ `0.3.0-rc.5` 及 `0.4.0-alpha.1+`，移植并增强自 [k08255-lxm/agy-powertools-mods-delete-guard](https://github.com/k08255-lxm/agy-powertools-mods-delete-guard)），通过 DSH 官方 `tools/pre-execute` 瀑布钩子提供**双层删除防护**，并支持在 Layer 2 中**可选使用 DSH 已配置的任意供应商模型**或 **Codex Native Guardian**。

### 核心特性

1. **非删除工具零开销直通，完整保留 DSH 原生权限规则**：
   - 仅检查命令执行与删除类工具：`bash`、`pwsh`、`terminal_send`、`apply_patch`（仅含 `*** Delete File:` 时）以及带执行宿主前缀的变体（如 `<host>_bash`、`<host>_pwsh`）。
   - 非删除操作直接 `return next()`，**绝不削弱** DSH 原生权限预设、沙箱边界或官方 `auto-review`。
2. **Layer 1 — 高危递归删除本地硬熔断（默认开启，可独立开关）**：
   - 本地 `<5ms` 零 Token 词法检测（1:1 移植 `DestructiveCommandGuard`，并覆盖 POSIX `rm -rf` 与 `~` 主目录）：
     - `cmd /c` / `cmd /k` 下的 `rd` / `rmdir` / `del` / `erase /s` 跨 Shell 递归删除
     - 动态变量或表达式路径递归删除（如 `Remove-Item $dir -Recurse`、`rm -rf "$path"`）
     - 盘符根目录、UNC 共享根目录、`/`、`\`、`~` 主目录及直接 `\*` 通配符递归删除
     - `apply_patch` 试图删除根目录 / 主目录路径
   - 命中即直接返回 `deny` 阻断。
3. **Layer 2 — 涉及删除一律交审查模型（可选 DSH 供应商模型或 Codex）**：
   - 覆盖硬熔断之外的所有删除操作：`Remove-Item`、`rm`、`ri`、`del`、`erase`、`rd`、`rmdir`、`cmd /c del|rd`、`git clean -f`、`git rm`（排除 `--cached`）、`robocopy /mir|/purge`、Python `shutil.rmtree`/`os.remove`、Node `fs.rmSync`/`rimraf`、`.NET [IO.File/Directory]::Delete`、`find -delete`、`unlink`/`shred`、子 Shell 包装删除，以及 `apply_patch` 的 `*** Delete File:`（自动跳过 `-WhatIf`、`--dry-run`、注释与普通字符串）。
   - **双审查后端自由切换**：
     - **DSH 供应商模型（默认，无需额外 Key / Codex 登录）**：直接走 DSH 原生 `ctx.llm.stream`：
       - **跟随当前会话模型**（零配置即用）
       - **指定 DSH 供应商与模型**（实时读取 DSH 已配置的所有供应商与模型目录，如 DeepSeek、OpenAI、Anthropic、第三方兼容网关等，并支持选择该模型公布的 `reasoningEffort`）
       - 可选开启 **DSH 失败时回退到 Codex 原生引擎**
     - **Codex 原生引擎（可选）**：自动发现并 SHA-256 校验本地 `ag-guardian-host.exe`（依次检查 `native/`、`~/.gemini/config/plugins/agy-powertools-mods-delete-guard/native/`、`~/.gemini/config/plugins/gravity-guardian/native/`，无需重复下载 45 MB 文件），复用 `~/.codex` 登录态。
   - **防提示词注入上下文隔离**：参照 DSH 官方 `auto-review` 的信任边界，严格区分 `user-instruction`、`direct-parent-instruction`、`constraint` 与历史工具调用 `fact`，绝不将工具输出、助手回复或命令注释视作用户授权。
   - **判定映射**：
     - 模型放行 → 调用 `next()`（完整沿用 DSH 原生规则）
     - 模型拒绝 / 审查异常 + 无人值守关闭（默认）→ 返回 DSH 原生 `ask`（带中英双语说明），弹出人工确认
     - 模型拒绝 / 审查异常 + 无人值守开启（或会话审批策略为 `never`）→ 直接返回 `deny` 不弹窗
4. **原生融入 DSH 的交互面板与安全更新**：
   - 同时挂载到左侧导航栏、设置页、插件详情页，并在聊天输入框右侧提供紧凑快捷状态弹出层。
   - 严格绑定 DSH `--dsw-*` 明暗主题变量，支持实时开关、DSH 供应商模型目录搜索与思考强度点选、静态词法试测台与可筛选审计记录账本。
   - **手动检查更新与双重 SHA-256 校验安装**：平时零联网；仅点击「检查更新」时访问 `https://api.github.com/repos/k08255-lxm/dsh-delete-guard/releases/latest`，安装时强制校验 `SHA256SUMS.txt` 与 GitHub Release API `digest`，失败自动回滚，绝不执行压缩包内脚本，保留用户配置与审计日志。

### 安装与卸载（Windows）

```powershell
# 1. 构建并安装到 DSH Desktop profile（默认以目录联接方式安装，改动即同步）
.\scripts\install.ps1

# 如需复制到 ~/.dsh/dsh-delete-guard/plugin 独立存放：
.\scripts\install.ps1 -Mode copy

# 如需同时安装到 desktop 与 web profile：
.\scripts\install.ps1 -Profile both
```

安装完成后**重启 DeepSeek Harness** 即可在左侧栏、设置页、插件详情页与输入框右侧看到 **Delete Guard**。

卸载：

```powershell
# 保留配置与审计日志
.\scripts\uninstall.ps1
# 或一并清除配置与日志
.\scripts\uninstall.ps1 -PurgeData
```

### CLI 命令

```powershell
# 查看状态、当前配置与最近审计记录
node bin/dsh-delete-guard.mjs status

# 切换为指定 DSH 供应商与模型
node bin/dsh-delete-guard.mjs set --backend dsh --dsh-mode custom --dsh-provider deepseek-official --dsh-model deepseek-v4-flash --dsh-effort low

# 切换为跟随当前会话模型
node bin/dsh-delete-guard.mjs set --backend dsh --dsh-mode follow_session

# 切换为 Codex 原生审查引擎
node bin/dsh-delete-guard.mjs set --backend codex --codex-model codex-auto-review --codex-effort low

# 静态试测规则（不执行命令）
node bin/dsh-delete-guard.mjs test "Remove-Item `$dir -Recurse"
node bin/dsh-delete-guard.mjs test --tool apply_patch "*** Delete File: src/app.ts"

# 检测 Codex 认证与二进制发现状态
node bin/dsh-delete-guard.mjs check-auth
```

### 运行测试

```powershell
npm test
```

---

## English

`dsh-delete-guard` is a native **DeepSeek Harness (DSH)** companion plugin that guards command execution and file deletion patches via DSH's `tools/pre-execute` waterfall hook.

- **Layer 1 (Local Hard Fuse, `<5ms`, zero tokens)**: Blocks `cmd /c rd|rmdir|del|erase /s`, dynamic-variable recursive deletes, drive/UNC/root/`~` recursive deletes, and root `apply_patch` file deletions.
- **Layer 2 (Model Review on Any Delete)**: Routes all remaining delete commands (`bash`, `pwsh`, `terminal_send`, exec-host prefixed tools, and `apply_patch` `*** Delete File:`) to your choice of:
  - **DSH Configured Provider Model** via native `ctx.llm.stream` — either following the active session's model (`follow_session`) or picking any configured DSH provider, model, and reasoning effort (`custom`), with optional fallback to Codex.
  - **Codex Native Guardian** (`ag-guardian-host.exe` + `~/.codex`), auto-discovered with SHA-256 verification.
- **Native DSH UI**: Integrated into DSH's left rail, Settings, Plugins detail view, and composer quick popover, bound to DSH's `--dsw-*` light/dark tokens with zero `innerHTML`/`eval`.
- **License**: Apache-2.0. See [NOTICE](NOTICE).
