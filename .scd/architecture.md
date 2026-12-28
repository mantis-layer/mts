---
managed_by: scd-architecture
status: ready
version: 1
created_at: 2026-12-28T11:43:00+08:00
updated_at: 2026-12-28T11:46:00+08:00
recorded_timezone: Asia/Shanghai
prd: ".scd/product/prd.md (version: 1, approved)"
domain: ".scd/domain.md (version: 1, ready)"
---

# Agent Harness 顶层架构基线（M0–M2）

> 本文档定义 M0–M2 的工程拓扑、模块边界、单向依赖、防腐层（ACL）、运行时数据流与校验门禁。领域状态机与 S0 不变量见 [`.scd/domain.md`](domain.md)；跨边界字段语法见根目录 [`contracts/`](../contracts/)（不在此重复字段表）。

## 1. 工程基座与开源选型（已确认 `1A`/`2A`/`3A` + Q1–Q6）

- **运行时与工具链**：Node.js `>=22.0.0`（当前本机 `v22.22.0`）、ESM-only、TypeScript strict、`pnpm` `10.x` workspace、`vitest`、`changesets`。
- **包命名**：临时占位 scope `@agent-harness/*`，全部 `private: true` 不发 npm；待 M2 验证后冻结正式品牌与包名。
- **直接复用开源库**（均经许可证核对）：
  - `ai`（Vercel AI SDK Core，Apache-2.0）—— 仅限 `@agent-harness/adapter-ai-sdk` 依赖。
  - `@standard-schema/spec`（MIT）—— 纯类型校验协议，供工具与结构化输出契约复用。
  - `memfs`（Apache-2.0）—— 仅限 `@agent-harness/workspace-local` 可选内存工作区与测试。
  - `dependency-cruiser`（MIT）—— 强制单向依赖与零循环。
  - `@microsoft/api-extractor`（MIT）—— 校验公开 `.d.ts` 不泄露内部对象或供应商 SDK 类型。
- **仅借鉴设计**：`openai/openai-agents-js`（MIT）、`langchain-ai/langgraphjs`（MIT）、`mastra-ai/mastra`（Apache-2.0 / `ee/` 企业双许可）。
- **外部版本锁定提示**：`ai`、`@standard-schema/spec`、`memfs` 的精确锁定版本与最新官方文档核对须在 M1 脚手架 Issue 定案前执行；当前处于架构设计阶段，未安装 npm 依赖，其最新 API 细节暂标 `UNVERIFIED`。

## 2. Monorepo 包拓扑与单向依赖 DAG

采用单仓 7 个最小职责包（避免为 60 章拆 60 个包）：

```mermaid
flowchart TD
  SDK["@agent-harness/sdk\n组合入口 (createHarness/runOnce/createSession)"]
  PRESETS["@agent-harness/presets\n官方轻量预设 (react / workflow)"]
  CORE["@agent-harness/harness-core\n微内核与受管 Host (装配/Run/Permission/Tool/Context)"]
  PSDK["@agent-harness/plugin-sdk\n轻量插件贡献与声明辅助"]
  WS["@agent-harness/workspace-local\n可选 LocalFs / MemFs 工作区"]
  AI["@agent-harness/adapter-ai-sdk\nVercel AI SDK 单步适配器 (ACL)"]
  CONTRACTS["@agent-harness/contracts\n最小公共类型 + Standard Schema + JSON Schema"]

  SDK --> CORE
  SDK --> PRESETS
  SDK -.可选组合.-> WS
  SDK -.可选组合.-> AI
  PRESETS --> PSDK
  CORE --> CONTRACTS
  CORE --> PSDK
  PSDK --> CONTRACTS
  WS --> CONTRACTS
  AI --> CONTRACTS
```

**强制边界规则（由 `dependency-cruiser` + CI 校验）**：
1. `@agent-harness/contracts` 不依赖任何内部包、Node `fs`、模型 SDK 或校验实现库。
2. `@agent-harness/plugin-sdk` 仅依赖 `contracts`；**外部 Loop/Compaction 插件只依赖 `plugin-sdk`**。
3. `@agent-harness/presets` 仅依赖 `plugin-sdk`（与外部插件完全平权，零 `harness-core` 私有依赖）。
4. `@agent-harness/harness-core` **不依赖** `adapter-ai-sdk`、`workspace-local`、`presets` 或 `ai`/`memfs`（保障无模型 Workflow 零模型依赖启动）。
5. `@agent-harness/adapter-ai-sdk` 是唯一允许导入 `ai` 的包；公开返回值经防腐层映射为 `contracts` 逻辑类型，`.d.ts` 不泄露供应商类型。
6. `@agent-harness/workspace-local` 是唯一允许依赖 `memfs` 和本地受控 FS 的包。
7. 根目录 `contracts/` 保存规范 JSON Schema 与代表性样本，作为跨边界语法权威源；`@agent-harness/contracts` 中的 TypeScript 类型与校验器须与其对齐并通过回归测试。

## 3. 组件职责与非职责

| 包 | 核心职责 | 明确非职责 / 排除项 | 权威事实 / 所有权 |
|---|---|---|---|
| `contracts` | 跨边界标识、逻辑内容块、错误码、能力描述、JSON Schema 对齐类型 | 任何运行时逻辑、IO、供应商类型 | 协议语法定义 |
| `plugin-sdk` | `definePlugin`/`defineLoop`/`defineCompaction`/`defineTool` 与声明校验辅助 | 注册表、权限裁决、状态机 | 插件贡献协议表面 |
| `harness-core` | 声明预检与绑定快照；`Setup→Start→Publish`；Run Host（唯一终态/取消/快照导出与读取）；Permission Host（`allow`/`deny`/`ask`/批准绑定）；Tool Host（Standard Schema 校验、`Operation`/`Attempt`、Raw vs Observation）；Context/Compaction Host（保护义务、提案校验） | 具体模型 HTTP 协议、真实 FS/Shell 执行、跨进程 DB、UI、Swarm | Run 状态、绑定快照、批准消费状态、受管历史视图 |
| `presets` | 官方 `workflow`（无模型确定性）与 `react`（单步循环）及最小确定性压缩策略 | 访问 `harness-core` 内部对象、内置特权 | 无（纯策略提案） |
| `workspace-local` | `LocalFsWorkspace`（`realpath` 根 confinement、基线修订哈希、条件写入冲突检测、候选 Patch）与 `MemFsWorkspace`（`memfs`） | 权限策略制定、审批 UI、Git Worktree、自动删除 `attached` 目录 | 工作区基线核验结果与物理写入回执 |
| `adapter-ai-sdk` | 防腐层：将逻辑请求映射给 Vercel AI SDK Core；强制单步、关内层重试与自动工具执行；映射 `stop`/`tool_calls`/`length`/`content_filter` 与用量；附 `FakeModel` 测试替身（供确定性 CI） | 持有循环、执行工具、读取凭据原文进日志 | 模型调用原始响应映射 |
| `sdk` | 面向应用的 `createHarness`、`runOnce`、`createSession` 装配便利层 | 绕过 `harness-core` 的第二套执行路径 | 无（只做组装委托） |

## 4. 规范机器可读契约（`contracts/`）

| 契约文件 | 覆盖边界 | 对应需求 |
|---|---|---|
| [`contracts/plugin-manifest.schema.json`](../contracts/plugin-manifest.schema.json) | 纯声明插件清单、贡献、依赖、互斥、顺序与权限申请 | FR-004 |
| [`contracts/permission-approval.schema.json`](../contracts/permission-approval.schema.json) | 默认拒绝三值决策与目标/基线/差异哈希绑定审批 | FR-006 |
| [`contracts/compaction-proposal.schema.json`](../contracts/compaction-proposal.schema.json) | Compaction 提案与受保护义务清单 | FR-005 |
| [`contracts/run-snapshot.schema.json`](../contracts/run-snapshot.schema.json) | 最小 `in-memory` 运行/等待审批快照（供 `H1→H2` 升级彩排） | FR-008 |

代表性示例位于 [`contracts/examples/`](../contracts/examples/)（含正向示例与缺失绑定审批的反向反例）。

## 5. 核心运行时数据流

### 5.1 受控修改与绑定式审批流（A1–A4、A8、A10）

```mermaid
sequenceDiagram
  participant App as 应用 / 调用方
  participant Run as Run Host
  participant Strat as Loop / Preset
  participant Ctx as Context & Compaction Host
  participant Perm as Permission Host
  participant WS as Workspace Provider

  App->>Run: submit(goal, bindingConfig)
  Run->>Run: 预检 Manifest + 固定 bindingSnapshot
  loop 直到终态或 waiting
    Strat->>Ctx: 请求构建上下文
    opt 需要压缩
      Ctx->>Strat: 调用绑定的 Compaction 提出提案
      Ctx->>Ctx: 校验 baseHistoryRevision + protectedObligations
    end
    Strat->>Run: 提交意图 (读/校验/提议补丁/写)
    Run->>Perm: 裁决 (allow/deny/ask)
    alt 写入需审批且无交互通道
      Perm-->>Run: ask (approval_missing_channel)
      Run-->>App: waiting + 候选差异 P2 (零写入)
    else 用户批准绑定 (W1, P2)
      App->>Run: submitApproval(apr_001)
      Run->>WS: 条件写入 (expect baseline W1, diff P2)
      alt 基线已变为 W2
        WS-->>Run: baseline_mismatch (拒写)
        Run-->>App: 保留 W2，返回冲突并要求重确认
      else 基线仍为 W1
        WS-->>Run: applied (rev W3)
        Run->>Run: 消费 once 审批 + 记录 Artifact/回执
      end
    end
  end
```

### 5.2 无模型确定性 Workflow（A5）

`sdk` / `harness-core` 仅装配 `workflow` 预设与业务步骤工具，完全不导入或实例化 `adapter-ai-sdk` 与 `workspace-local`（除非步骤本身显式要求文件能力）。

### 5.3 独立外部消费与 `H1→H2` 升级彩排（A7、A9）

- 打包导出 `@agent-harness/*` 的本地 tarball（含 `.d.ts`）。
- 在仓库外临时独立目录 `pnpm add` 安装：
  1. 两个外部插件工程（只装 `plugin-sdk`）：`readonly-investigate-loop` 与 `obligation-compaction`。
  2. 一个消费应用工程：交叉运行 4 种组合 + 验证显式缺失插件的预检拒绝。
  3. 固化 `H1` 宿主构建产物 + 旧插件 tarball + `run-snapshot.valid.json` 真实导出样本；构建 `H2` 后**仅替换宿主包**验证免重编加载、快照只读等待解释与基线变更拒写。

## 6. 关键已触发质量关注点

- **并发与终态一致性**：单会话单活跃 Run 互斥；`Run Host` 内存串行提交终态（锁内禁止执行外部异步 IO/模型/FS 调用）；取消信号立即阻止后续派发。
- **安全与密钥边界**：凭证只从宿主受控引用解析，禁止进入 Manifest、事件、快照与错误信息；错误码区分输入/权限/冲突/瞬态/不可恢复，不外泄内部栈或库异常名；本地 FS 强制 `realpath` + 根目录 confinement。
- **兼容性与演进**：契约带 `schemaVersion`；新增能力只允许通过可选贡献扩展，不得迫使未启用该能力的旧应用增加必填配置。
- **可观测性（MVP 最小）**：结构化只读 Run 事件与 `bindingSnapshot` 解释诊断，区分未发现、注册失败、未选中、未触发、执行失败与候选被拒绝。

## 7. M3+ 显式预留槽位（本期不实现）

- `durability: "durable"` 持久后端（SQLite/DB）、租约与跨进程接管、外部效果对账（M3）。
- `Plan & Execute` 预设、多租户调度、第二业务域验证（M4）。
- `SubAgent` 委托/移交与 `Swarm` 动态协作（M5–M6）。
- `Memory`、`MCP`、`A2A`、远程沙箱/PTY（按真实需求以独立可选包接入，不污染 `contracts` 与 `harness-core`）。

## 8. 归档与仓库过渡策略（`1A`）

- 原 Go 版 Mantis Forge v3 已在本地固定为 tag 与分支 `archive/go-mts-v3`（`66fbb1db2e9be9b1e4265dd8cfbd988c4788a21b`）。
- 在实施 M0 脚手架时执行主分支 Go 模块清理（保留 `LICENSE`、`.git` 历史、`.scd/` 与 `contracts/`）。旧 `CLAUDE.md` 中的 `mts-gitbook-docs` 同步规则随之更新停用。
