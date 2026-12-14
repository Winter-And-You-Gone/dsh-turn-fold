// 官方版本契约快照（HOST CAPABILITY MATRIX 的可执行副本）。
//
// 来源：`X:\DSH\deepseek-harness` 官方仓库的 release tag（只读审计，逐版本
// `git grep` / `git show <tag>:<path>` 取得），**不是**按版本号猜的：
//   · turn-process 节点 + TurnProcessOwnerProps  → ui-chat/src/client/contract/slots.ts
//   · turnDataSource / useTurnData              → ui-chat/src/client/contract/snapshot.ts
//     （ChatNodeStore.turnDataSource：0.1.7-rc.1 起才有 —— 0.1.2~0.1.6 有 turn-process
//      但没有 reactive metrics 数据面，两者**绝不互相推导**）
//   · Step 分组（ChatGroupSeat / ProcessGroupHeader / grouped / groupSource /
//     data-step-process / data-chat-group-key） → ui-chat / ui-conversation
//     （ConversationSnapshot.views.grouped 契约 0.1.7-rc.1 起才有）
//   · 会话锚点 data-conversation-session         → ui-conversation ConversationContent
//     （官方 commit b7ac0ade10 引入，位于 0.1.7-rc.1 与 rc.2 之间；rc.1 只有
//      data-conversation-content。0.1.6-alpha.2 起才有 content 锚点）
//   · shimmer 契约（旧 data-text-shimmer / 新 data-shimmer）→ ProcessGroupHeader
//   · turnOwnerHasContent（TurnProcessOwnerProps 是否含 hasContent）→ ui-chat
//     （0.1.1 没有 TurnProcessOwnerProps → 省略 = undefined；0.1.2~0.1.6 有 owner
//      但无 hasContent → false；0.1.7+ → true）
//     contract/slots.ts：0.1.2-rc.1 的 owner = { spec, foldable, open, setOpen }
//     （无 hasContent）；0.1.7-rc.1 起增加 readonly hasContent: boolean
//   · transcriptView                             → settings 侧
//
// 每个版本的 `probe` 是**注册期能力探针的输入**（官方 slot 注册表里有什么），
// `expect` 是插件应当落入的 feature-level 模式。metrics 取值是三态
// "reactive" | "fallback" | "unknown"，sessionScope 取值是四态
// "official" | "tree-only" | "none" | "unknown"。

/** 版本契约快照表（按版本升序）。 */
export const HOST_VERSION_FIXTURES = [
  {
    version: '0.1.1-rc.2',
    tag: 'dsh-v0.1.1-rc.2',
    probe: {
      officialTurnProcess: false, officialStandardKit: false, turnDataSource: false, stepGroups: false,
      sessionDomScope: false, conversationContentAnchor: false, oldShimmer: false, newShimmer: false, transcriptView: false,
      // 0.1.1 session-scope standard kit（runtime/src/client/index.ts:130-138）：
      // useSession + framework-resolved sessionId + useProjection；ui-conversation 合并 useInput/inputActions。
      // 没有后来的 useChat / useConversation / turn-process / TurnProcessOwnerProps / Process Group。
      standardKitSessionId: true, standardKitUseSession: true, standardKitUseChat: false, standardKitUseConversation: false,
    },
    expect: { turnFold: 'legacy', stepFold: 'legacy', metrics: 'fallback', sessionScope: 'none', mode: 'legacy' },
    note: '无 turn-process / TurnProcessOwnerProps、无 useChat/useConversation、无 Step 分组；但 session-scope 标准 kit 提供 sessionId + useSession + useProjection —— Legacy 兼容可在 conversation.chat.node 这一最小 surface 上完成（不替换 ConversationRoot / ChatView）',
  },
  {
    version: '0.1.2-rc.1',
    tag: 'dsh-v0.1.2-rc.1',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: false, stepGroups: false, sessionDomScope: false, conversationContentAnchor: false, oldShimmer: false, newShimmer: false, transcriptView: true, turnOwnerHasContent: false },
    expect: { turnFold: 'modern', stepFold: 'legacy', metrics: 'fallback', sessionScope: 'none', mode: 'mixed' },
    note: '有 turn-process + TurnProcessOwnerProps（官方 Turn Fold）；无 turnDataSource、无 Process Group 契约 → metrics 走逐 step fallback，不是 reactive',
  },
  {
    version: '0.1.5-rc.3',
    tag: 'dsh-v0.1.5-rc.3',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: false, stepGroups: false, sessionDomScope: false, conversationContentAnchor: false, oldShimmer: false, newShimmer: false, transcriptView: true, turnOwnerHasContent: false },
    expect: { turnFold: 'modern', stepFold: 'legacy', metrics: 'fallback', sessionScope: 'none', mode: 'mixed' },
    note: '同 0.1.2 代：Turn modern / Step legacy / metrics fallback',
  },
  {
    version: '0.1.6-alpha.2',
    tag: 'dsh-v0.1.6-alpha.2',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: false, stepGroups: false, sessionDomScope: false, conversationContentAnchor: true, oldShimmer: false, newShimmer: false, transcriptView: true, turnOwnerHasContent: false },
    expect: { turnFold: 'modern', stepFold: 'legacy', metrics: 'fallback', sessionScope: 'tree-only', mode: 'mixed' },
    note: '同 0.1.2 代；侧栏子代理会话已出现（sidebar.chat.conversation），ConversationContent 首次渲染 data-conversation-content（仍无 session 锚点）',
  },
  {
    version: '0.1.7-rc.1',
    tag: 'dsh-v0.1.7-rc.1',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: true, stepGroups: true, sessionDomScope: false, conversationContentAnchor: true, oldShimmer: true, newShimmer: false, transcriptView: true, turnOwnerHasContent: true },
    expect: { turnFold: 'modern', stepFold: 'modern', metrics: 'reactive', sessionScope: 'tree-only', mode: 'modern' },
    note: 'Turn/Step/metrics 全现代（turnDataSource 首次出现）；会话内容根有 data-conversation-content 但还没有 data-conversation-session → tree-only 作用域',
  },
  {
    version: '0.1.7-rc.2',
    tag: 'dsh-v0.1.7-rc.2',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: true, stepGroups: true, sessionDomScope: true, conversationContentAnchor: true, oldShimmer: true, newShimmer: false, transcriptView: true, turnOwnerHasContent: true },
    expect: { turnFold: 'modern', stepFold: 'modern', metrics: 'reactive', sessionScope: 'official', mode: 'modern' },
    note: '官方首次带 data-conversation-session（commit b7ac0ade10）',
  },
  {
    version: '0.2.0-rc.2',
    tag: 'dsh-v0.2.0-rc.2',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: true, stepGroups: true, sessionDomScope: true, conversationContentAnchor: true, oldShimmer: false, newShimmer: true, transcriptView: true, turnOwnerHasContent: true },
    expect: { turnFold: 'modern', stepFold: 'modern', metrics: 'reactive', sessionScope: 'official', mode: 'modern' },
    note: 'shimmer 契约从 data-text-shimmer 切到 data-shimmer（插件双契约同时兼容）',
  },
  {
    version: '0.2.1-rc.2',
    tag: 'dsh-v0.2.1-rc.2',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: true, stepGroups: true, sessionDomScope: true, conversationContentAnchor: true, oldShimmer: false, newShimmer: true, transcriptView: true, turnOwnerHasContent: true },
    expect: { turnFold: 'modern', stepFold: 'modern', metrics: 'reactive', sessionScope: 'official', mode: 'modern' },
    note: '契约面与 0.2.0 同形；宿主开始用 engines.dsh 拦截不兼容 bundle，turnProcessAlwaysOpen 增加 interrupted（与 aborted 同为停止语义）',
  },
  {
    version: '0.2.1-rc.3',
    tag: 'dsh-v0.2.1-rc.3',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: true, stepGroups: true, sessionDomScope: true, conversationContentAnchor: true, oldShimmer: false, newShimmer: true, transcriptView: true, turnOwnerHasContent: true },
    expect: { turnFold: 'modern', stepFold: 'modern', metrics: 'reactive', sessionScope: 'official', mode: 'modern' },
    note: 'ui-chat 客户端契约与 0.2.1-rc.2 逐字一致（仅 package.json 版本号变化）；当时 engines.dsh 上限抬到 rc.3 以覆盖运行时（2026-10-25 起区间策略改为仅下限、无上限，未验证版本由探测降级兜底——抬上限动作成为历史，见 README）',
  },
  {
    version: '0.2.2-rc.1',
    tag: 'dsh-v0.2.2-rc.1',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: true, stepGroups: true, sessionDomScope: true, conversationContentAnchor: true, oldShimmer: false, newShimmer: true, transcriptView: true, turnOwnerHasContent: true },
    expect: { turnFold: 'modern', stepFold: 'modern', metrics: 'reactive', sessionScope: 'official', mode: 'modern' },
    note: '客户端契约面与 0.2.1 同形：TurnProcessOwnerProps / ChatNodeOwnerProps.turnProcess / Step DOM 钩子 / TextShimmer 逐字未变；0.2.2 的变更均为叠加或移除插件未用项——新增 conversation.chat.text-interaction / chat.user.before slots、package-asset 路由与 foldedReplies 设置（默认 all），移除 fileMentions / compactAnswer / data-turn-process-answer',
  },
  {
    version: '0.2.2-rc.2',
    tag: 'dsh-v0.2.2-rc.2',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: true, stepGroups: true, sessionDomScope: true, conversationContentAnchor: true, oldShimmer: false, newShimmer: true, transcriptView: true, turnOwnerHasContent: true },
    expect: { turnFold: 'modern', stepFold: 'modern', metrics: 'reactive', sessionScope: 'official', mode: 'modern' },
    note: '仍为叠加式：新增 conversation.chat.markdown.fence slot（fence 层）与 consumeOlder 分页消费、conversation.hero.frame 包裹层与 composer 文件粘贴路由、sessionHeader 右键菜单（ui-conversation）；ProcessActivity 词表新增 context（全-Context 组，running 永不取该值）——TurnProcessOwnerProps / Step DOM 钩子 / 会话锚点 / TextShimmer / plugin-compatibility 逐字未变，插件 ACTIVITY_SUIT 已补 context→spade',
  },
  {
    version: '0.2.2-rc.3',
    tag: 'dsh-v0.2.2-rc.3',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: true, stepGroups: true, sessionDomScope: true, conversationContentAnchor: true, oldShimmer: false, newShimmer: true, transcriptView: true, turnOwnerHasContent: true },
    expect: { turnFold: 'modern', stepFold: 'modern', metrics: 'reactive', sessionScope: 'official', mode: 'modern' },
    note: 'ui-chat / ui-conversation / boot 源码零变更（仅各 package.json 版本号 bump），插件契约面与 0.2.2-rc.2 完全同形',
  },
  {
    version: '0.3.0-rc.2',
    tag: 'dsh-v0.3.0-rc.2',
    probe: { officialTurnProcess: true, officialStandardKit: true, turnDataSource: true, stepGroups: true, sessionDomScope: true, conversationContentAnchor: true, oldShimmer: false, newShimmer: true, transcriptView: true, turnOwnerHasContent: true },
    expect: { turnFold: 'modern', stepFold: 'modern', metrics: 'reactive', sessionScope: 'official', mode: 'modern' },
    note: '插件消费的六个契约面逐字未变（TurnProcessOwnerProps 五字段 / ChatNodeOwnerProps.turnProcess / turnDataSource / Step DOM 钩子 / 会话锚点 / TextShimmer）；0.3.0 的变更为 ①chat-node presentation hook（ChatNodeHookContext 新增必填 usePresentation、删除 PresentationInjected——插件不注入 hooks.presentation，天然免疫）②React 18→19.3（react 在 platform.ts 基线 external 表里，插件 require("react") 取宿主实例）③ui-slots/ui-primitives 改 /client 子路径（插件零官方依赖）④sessionProjections.register 改返回 thenable（宿主半边已接住）',
  },
]

/** 由 fixture 的 probe 生成能力矩阵的输入（每个探针独立审计、绝不互相推导）。 */
export function capabilitiesFromFixture(fixture) {
  const p = fixture.probe
  return {
    nativeTurnFold: p.officialTurnProcess === true,
    // metrics 数据面独立审计：turnDataSource 0.1.7-rc.1 起才有（0.1.2~0.1.6 没有）
    turnDataSource: p.turnDataSource === true,
    nativeStepGroups: p.stepGroups === true ? true : (p.stepGroups === false ? false : undefined),
    sessionDomScope: p.sessionDomScope === true,
    conversationContentAnchor: p.conversationContentAnchor === true,
    durableProjection: false,
    turnOwnerHasContent: p.turnOwnerHasContent === true ? true : (p.turnOwnerHasContent === false ? false : undefined),
  }
}
