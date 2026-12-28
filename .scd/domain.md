---
managed_by: scd-architecture
status: ready
version: 1
created_at: 2026-12-28T11:43:00+08:00
updated_at: 2026-12-28T11:46:00+08:00
recorded_timezone: Asia/Shanghai
prd: ".scd/product/prd.md (version: 1, approved)"
---

# Agent Harness 领域模型与不变量（M0–M2）

> 本文档定义 M0–M2 范围的领域原语、状态转换、权威归属与 S0 不变量。跨边界字段语法见根目录 [`contracts/`](../contracts/)。产品范围以 [`.scd/product/prd.md`](product/prd.md) v1 为准。

## 1. 稳定等级（S0–S3）

| 等级 | 含义 | 本期范围 |
|---|---|---|
| **S0 不变量** | 任何重构或插件都不可破坏的行为性质 | 宿主裁决、默认拒绝、审批绑定、单会话单活跃 Run、唯一终态、外部效果未知不盲重试、无模型可运行 |
| **S1 稳定** | 公开契约、导出入口与已声明快照读取范围 | `contracts/` JSON Schemas、M2 固化后的 `@agent-harness/plugin-sdk` 入口 |
| **S2 实验** | 未完全收敛的策略与适配实现 | 外部示例 Loop/Compaction 插件、可选 `memfs` 工作区 |
| **S3 内部** | 宿主内部对象、`StepRunner`、装配数据结构 | 不可被公开导出或插件依赖 |

## 2. 八个核心身份（FR-001）

| 概念 | 代表的业务承诺 | 所有者 | 生命周期要点 |
|---|---|---|---|
| `AgentDefinition` | 可复用的角色与策略意图 | 应用 / 预设 | 不可变修订，不包含租户凭据或运行时状态 |
| `AgentInstance` | 绑定具体能力与权限上限的装配结果 | Harness | 固定绑定快照，可服务多个 Session |
| `Session` | 连续交互与历史归属 | 应用 / 宿主 | 同一 Session 最多允许 **1 个活跃 Run**（含 `waiting`） |
| `Run` | 一次有目标和终点的受管执行 | Run Host | 仅有一个权威终态提交者；M1–M2 声明 `durability: "in-memory"` |
| `Step` | 策略提出、宿主接受的可归因工作 | Run Host | 与模型轮次、流增量、消息数解耦（无模型步骤同样是 Step） |
| `Operation` | 希望产生的逻辑业务效果 | Tool/Run Host | 独立于模型工具调用关联（`toolCallId`），记录 `effectState` |
| `Attempt` | 对某个 `Operation` 的具体执行尝试 | 执行边界 | 失败或超时只新增 Attempt，不改变逻辑 `Operation` 身份 |
| `Artifact` | 可独立引用的交付物或证据 | Harness | 如候选补丁 `P2`、校验失败记录 `art_val_p1_fail`；独立于临时资源回收 |

另区分 **Client Request ID**：客户端重发关联原 `Run`；同 ID 不同内容必须报冲突，不得静默启动第二次运行。

## 3. Run 状态机（唯一权威提交者：Run Host）

```text
accepted ──► queued ──► running ──► finalizing ──► completed
                │          │  ▲          │
                │          ▼  │          ├──► failed
                │        waiting         └──► cancelled
                │          │
                └──────────┴──► (cancel requested) ──► finalizing ──► cancelled
```

**不变量**：
- 终态集合：`completed` | `failed` | `cancelled`；进入终态后不可逆转，重复取消或迟到完成只追加事实证据，不得改写终态。
- `waiting` 属于活跃态，继续占用 Session 推进权，可释放无需常驻的模型连接；`waiting` 必须携带 `waitingReason`（见 [`contracts/run-snapshot.schema.json`](../contracts/run-snapshot.schema.json)）。
- 取消优先于新派发：一旦取消请求被 Run Host 接受，阻止所有后续工具/写入派发；已在途的动作依据实际回执记入 `Operation.effectState`。
- `completed`/`failed`/`cancelled` 必须携带 `terminalReason`；模型截断（`length` / `content_filter`）绝不得映射为 `goal_satisfied`。

## 4. 授权与审批不变量（FR-006）

- 公共决策固定三值：`allow` | `deny` | `ask`（详见 [`contracts/permission-approval.schema.json`](../contracts/permission-approval.schema.json)）。
- **裁决顺序**：明确禁止（`explicit_deny`）优先 → 缺有效授权则默认拒绝（`no_grant_default_deny`）→ 策略求值失败不允许执行（`policy_eval_error`）→ 可申请动作缺确认则返回 `ask`。
- **单向收窄**：`Principal`（用户/服务主体）、`Actor`（Agent 角色）与 `delegationChain` 保留来源；人工批准永远不得突破宿主的强制权限上限。
- **审批绑定**：写操作批准必须同时绑定 `workspaceId`、`resourceId`、`baselineRevision` 与 `diffHash`（SHA-256）。执行写入前由 Workspace 再次核验：
  - `baselineRevision` 不一致 → `approval_baseline_mismatch`（拒写，要求基于新基线重新生成候选）；
  - `diffHash` 不一致 → `approval_diff_mismatch`（拒写）；
  - 同一 `once` 批准已被消费 → 不得重复执行（幂等返回既有结果）。
- **无交互渠道**：必须返回 `ask` / `approval_missing_channel` 与候选差异，**严禁自动放行**。

## 5. Workspace 与 ChangeSet 基线不变量（FR-007）

- **所有权分类**：`attached`（用户附着目录，**永不由 Harness 自动删除**）、`managed`、`temporary`（移交 Artifact 后才可回收）。
- **路径与逃逸防护**：禁止依赖文件名黑名单。每次读写必须先经 `realpath` 解析并校验严格位于已授权根目录之内；根目录外路径与逃逸 symlink 直接拒绝。
- **基线与用户修改保护**：工作基线 `W1` 必须能够表达用户尚未提交的本地修改。提出变更生成候选 `ChangeSet`（含 `baselineRevision` 与 `diffHash`）；批准前外部修改使基线变为 `W2` 时，**禁止无条件覆盖写入**。
- **提供方能力降级**：无法证明条件写入安全时，只能返回候选补丁，不得声称已安全应用。

## 6. Compaction 义务保护不变量（FR-005）

- 事实日志（权威）、当前工作视图（受管）、单次模型上下文（按预算构建）三者分离。
- Compaction 插件只提交提案（见 [`contracts/compaction-proposal.schema.json`](../contracts/compaction-proposal.schema.json)），由宿主校验后才发布新视图：
  1. `baseHistoryRevision` 与覆盖区间 `coveredRange` 必须与当前受管历史兼容（若区间内事实被撤权/修改，提案拒绝）；
  2. `protectedObligations` 必须完整保留全部当前有效用户约束、待批审批 ID、未决工具调用 ID 与必需证据引用；
  3. 宿主拒绝丢弃义务的提案，保留原工作视图或退回安全摘录，绝不破坏连续性。
- M1–M2 辅助模型摘要不隐式启用；若插件自行使用辅助模型，需显式声明且不得递归触发自身压缩。

## 7. 插件声明与绑定不变量（FR-004）

- 区分 5 个概念：扩展点、能力、贡献、注册、绑定（详见 [`contracts/plugin-manifest.schema.json`](../contracts/plugin-manifest.schema.json)）。
- 组合语义固定三种：`single`（单选，如 Loop / Compaction）、`multi`（多选，如 ContextSource）、`pipeline`（有序管道，受 `orderConstraints` 约束且禁止环）。
- **资格先于偏好**：不满足必需能力、权限上限或声明冲突的候选不得被选中；显式指定的插件缺失或不满足条件时，预检必须精确失败，**禁止静默回退到内置默认实现**。
- **两阶段启停**：`Setup` 暂存贡献 → `Start` 建立资源 → 宿主统一发布可见性。`Start` 失败仅回滚本次拥有的资源，保留原已发布组合与根因诊断。

## 8. 延迟与超时区分

- 调用端等待超时（caller timeout）≠ 单项 `Operation` 超时 ≠ 整次 `Run` 截止时间（deadline）。
- 调用端等待超时默认不隐式取消 `Run`；取消必须经显式控制请求发出。

## 9. 快照解释不变量（FR-008）

- M1–M2 快照固定 `durability: "in-memory"`，不包含活连接、闭包或原始密钥。
- `H2` 读取旧快照时若 `schemaVersion` 不支持或 `strategyState.owner` 缺少读取器，必须隔离该 Run 并报告 `missing_capability`，**禁止重置为空进度或自动派发写入**。
