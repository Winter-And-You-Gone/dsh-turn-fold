// DSH 0.1.7-rc.2 ↔ 0.2.1-rc.3 版本矩阵测试。
//
// 审计基线（2026-10，源码 diff 787b746b80…↔1f81c047fc…）：
//   插件消费的全部核心契约 shape 在四个 release 间不变——
//   contract/ 目录、ChatNodeSeat / register-node-renderers、
//   use-turn-data / snapshot.ts / ui-conversation contract/conversation.ts 均未变。
//   0.2.0 renderer 侧的三处变化与插件无关或已被插件消化：
//     ① 官方 TurnProcessNodeView running → return null（live 视觉迁往 RunningStatus）：
//        插件 shadow 该 key，node 投影（turn/start）与 slot 调用不变 → Running Bar 不受影响；
//     ② ChatGroupSeat TextShimmer 嵌套：shimmer 属性移到外层 span（:has() 仍命中）；
//     ③ process-groups 官方分组顺序微调（question-reply 合并）：插件不拥有分组。
//   0.2.1 的变化同样已被插件消化：
//     ① turnProcessAlwaysOpen 增加 interrupted（与 aborted 同为停止语义）→ 插件同一判定；
//     ② 官方分组改由 group-tree 位置驱动（turn-process/turn-tail = groupTree:'turn'）：
//        插件只读官方 group snapshot 的成员与 DOM 钩子，不参与分组；
//     ③ 宿主开始用 engines.dsh 拦截不兼容 bundle → 当时 package.json 区间必须覆盖运行时
//        （2026-10-25 起策略改为仅下限、无上限：未验证版本由注册期探测/FAIL OPEN/宿主
//        SlotErrorBoundary 兜底，抬上限不再作为加载前提，见 README 兼容政策注记）。
//   0.2.1-rc.3 的变化同样已核对：packages/client/ui-chat/src/client 与 0.2.1-rc.2
//   逐字一致（仅 package.json 版本号变化），插件集成面零差异；当时 engines.dsh 上限随之
//   抬到 0.2.1-rc.3（现为历史动作），避免宿主把 bundle 判为不兼容而整包跳过。
//   0.2.2-rc.1 的变化同样已核对：插件消费的契约面（slots / owner state / Step DOM 钩子 /
//   TextShimmer）与 0.2.1 逐字同形；0.2.2 只新增 slots（text-interaction / chat.user.before）、
//   package-asset 路由与 foldedReplies 设置，并移除插件未用的 fileMentions / compactAnswer /
//   data-turn-process-answer。故本矩阵只需把同一组 fixture 再跑一份 0.2.2 版本标注。
//   0.2.2-rc.2/rc.3 同样已核对（2026-11-14）：rc.2 仍为叠加式——markdown.fence slot /
//   consumeOlder / conversation.hero.frame 包裹层 / composer 粘贴路由 / sessionHeader 菜单，
//   唯一词表级变化是 ProcessActivity 新增 context（全-Context 组，running 永不取该值，
//   插件 ACTIVITY_SUIT 已补 context→spade）；rc.3 对 ui-chat / ui-conversation / boot 仅
//   版本号 bump。Step DOM 钩子 / 会话锚点 / owner state / TextShimmer 逐字未变。
//   0.3.0-rc.2 已核对（2026-12-15，release commit 3c8592f541）：**插件消费的六个契约面
//   逐字未变**（TurnProcessOwnerProps 五字段 / ChatNodeOwnerProps.turnProcess /
//   turnDataSource / Step DOM 钩子 / 会话锚点 / TextShimmer）。0.3.0 的变更全部落在
//   插件不使用或已消化的一侧：①chat-node presentation hook —— ChatNodeHookContext 增加
//   必填 usePresentation、PresentationInjected 删除；插件不注入 hooks.presentation、
//   也不自建 hook context → 无影响；②React 18.3→19.3 —— react 在 platform.ts 的基线
//   external 表内，插件 require("react") 取的是宿主唯一实例（devDependency 仅影响本仓测试）；
//   ③ui-slots / ui-primitives 改 /client 子路径导出 —— 插件零官方运行时依赖；
//   ④sessionProjections.register 改返回 thenable —— 宿主半边已在 index.js 里接住 reject。
//   ⇒ 本矩阵只需把同一组 fixture 再跑一份 0.3.0 版本标注。
// 本文件用同一组官方形状 fixtures 显式按版本标注跑双份断言，锁定
// "一个实现 + feature detection"——禁止 if DSH 0.1.7 / if DSH 0.2.0 分叉。
import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { loadPlugin, CLIENT_JS } from './helpers/loader.mjs'
import {
  makeTurnNode, makeTurnProcessOwner, makeUseTurnData, makeStepsSource, makeUseChat,
  makeStepData, makeStep, OFFICIAL_TOKEN_USAGE, T0, T1,
} from './helpers/fixtures.mjs'

const require = createRequire(import.meta.url)
import dom, { sharedWindow, sharedDocument } from './helpers/dom.mjs'

const { test: T, window: pluginWindow } = loadPlugin({ window: sharedWindow })
const react = require('react')
const src = readFileSync(CLIENT_JS, 'utf8')
const document = sharedDocument

const VERSIONS = [
  { label: '0.1.7-rc.2', commit: '787b746b807df83776957875683b8853c862ca2c' },
  { label: '0.2.0-rc.2', commit: 'c1b47e41fcd54d20a0f061df28683bfc29ee24e5' },
  { label: '0.2.1-rc.2', commit: 'd1b9c0406783051f53587719372489aa0a9d76ac' },
  { label: '0.2.1-rc.3', commit: '1f81c047fc48fa190a683e469daa699857e9afe8' },
  { label: '0.2.2-rc.1', commit: '66491b05e3f05ad35bcdd4f6cd7ed26041d9e3db' },
  { label: '0.2.2-rc.2', commit: 'ddac96760b6edf8fa0fe17cbdcf0b512f4c12b2c' },
  { label: '0.2.2-rc.3', commit: '38a6a5c965aa99ab525161efb7cc5cf1fe62fced' },
  { label: '0.3.0-rc.2', commit: '3c8592f5417a5cb74e52832ac656260f3a3b58ee' },
]

// 每个版本的 contract shapes 一致（审计结论）——fixture 工厂按版本打标复用。
function fixturesFor(version) {
  return {
    label: version.label,
    makeNode: (opts) => makeTurnNode(opts),
    makeOwner: (overrides) => makeTurnProcessOwner(overrides),
  }
}

function renderTurnBar(props) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => { root.render(react.createElement(T.EnhancedTurnProcessView, props)) })
  return {
    container,
    runningBar: () => container.querySelector('[data-tf-running="true"]'),
    button: () => container.querySelector('button.ccg-turn-bar-main'),
    staticBar: () => container.querySelector('[data-tf-static="true"]'),
    cleanup: () => { act(() => { root.unmount() }); container.remove() },
  }
}

// ══════════════ A. Slot contract：turn-process renderer props（八版本） ══════════════
describe('版本矩阵 A：turn-process slot renderer props（contract/slots.ts 八版本一致）', () => {
  for (const v of VERSIONS) {
    it(v.label + '：closed Turn + owner → 折叠栏，aria-expanded 来自 owner.open', () => {
      const f = fixturesFor(v)
      const owner = f.makeOwner({ open: false })
      const view = renderTurnBar({
        node: f.makeNode({ status: 'closed' }),
        turnProcess: owner,
        useTurnData: makeUseTurnData({ tail: { tokenUsage: OFFICIAL_TOKEN_USAGE } }),
        useChat: makeUseChat(makeStepsSource([]).holder),
      })
      try {
        assert.ok(view.button(), '折叠栏呈现')
        assert.equal(view.button().getAttribute('aria-expanded'), 'false')
      } finally { view.cleanup() }
    })
  }

  it('priority -1 shadow 机制在 0.2.0 仍合法：注册形状（keyed slot + priority）由源码守卫钉住', () => {
    // 2026-10-13 评审修复：此前只断言 src.includes('conversation.chat.node') 与
    // src.includes('priority')——后者在 client.js 里出现十几次，删掉整段注册逻辑也仍为真。
    // 现在断言真实的注册形状；官方源码侧的契约（slots.ts 的 slot 名 / owner props）
    // 由 tests/contract.source.test.mjs 在有 checkout 时直接读官方 release commit 核对。
    const at = src.indexOf('function registerModernTurnProcessRenderer(')
    assert.ok(at > 0, '现代注册函数必须在')
    const rest = src.slice(at)
    const body = rest.slice(0, rest.indexOf('\n\t\tfunction '))
    assert.ok(body.includes('name: "conversation.chat.node"'), '注册槽位必须是 conversation.chat.node')
    assert.ok(body.includes('key: "turn-process"'), 'keyed slot 的 key 必须是 turn-process')
    assert.ok(/priority: priority/.test(body), 'priority 必须来自注册前解析（冲突让位）')
    assert.ok(body.includes('resolveSlotPriority('), '必须走 priority 冲突探测')
    assert.ok(body.includes('verifyModernTurnProcessOwnership('), '注册后必须做 ownership 复核')
    // 官方 0 位是预留的：插件用负 priority 才能赢（lower priority wins）
    assert.ok(/if \(!taken\[-1\]\) return -1/.test(src), '默认抢占 -1（低于官方 0 = 接管）')
  })
})

// ══════════════ B. TurnProcess owner 语义（0.2.0 官方实现逐项对照） ══════════════
describe('版本矩阵 B：TurnProcessOwnerProps 语义（0.2.0 TurnProcessNodeView 同款推导）', () => {
  it('open = !foldable || turnProcess.open（官方 c1b47e41 第 14 行同语义）', () => {
    const owner = makeTurnProcessOwner({ foldable: false, open: false })
    // foldable=false → 官方 open=true：Poker 呈扇形（静态栏，无 button）
    const view = renderTurnBar({
      node: makeTurnNode({ status: 'closed' }),
      turnProcess: owner,
      useTurnData: makeUseTurnData({}),
      useChat: makeUseChat(makeStepsSource([]).holder),
    })
    try {
      assert.ok(view.staticBar(), 'foldable=false → 静态栏')
      const fan = [...view.container.querySelectorAll('.ccg-poker-motion')]
        .some((m) => (m.getAttribute('transform') || '').includes('rotate'))
      assert.ok(fan, 'Poker 呈扇形（官方 open 语义）')
    } finally { view.cleanup() }
  })

  it('canCollapse = foldable && hasContent && !alwaysOpen；aborted/interrupted/error 回合不可折叠', () => {
    for (const reason of ['aborted', 'interrupted', 'error']) {
      const view = renderTurnBar({
        node: makeTurnNode({ status: 'closed', reason }),
        turnProcess: makeTurnProcessOwner({ foldable: true, hasContent: true }),
        useTurnData: makeUseTurnData({}),
        useChat: makeUseChat(makeStepsSource([]).holder),
      })
      try {
        assert.ok(view.staticBar(), reason + ' → 不可折叠（官方 alwaysOpen 语义）')
      } finally { view.cleanup() }
    }
  })

  it('completed Turn：点击只调 turnProcess.setOpen（唯一折叠通道），插件不自持状态', () => {
    let requested
    const owner = makeTurnProcessOwner({ open: false, setOpen: (v) => { requested = v } })
    const view = renderTurnBar({
      node: makeTurnNode({ status: 'closed' }),
      turnProcess: owner,
      useTurnData: makeUseTurnData({}),
      useChat: makeUseChat(makeStepsSource([]).holder),
    })
    try {
      act(() => { view.button().click() })
      assert.equal(requested, true, '点击 → setOpen(true)（官方 owner 通道）')
      // 未重渲染前插件不得自行翻转显示状态
      assert.equal(view.button().getAttribute('aria-expanded'), 'false', '插件不自持 Fold 状态')
    } finally { view.cleanup() }
  })
})

// ══════════════ C. Running Turn Bar 生命周期（0.2.0 官方 renderer running→null 不影响 shadow） ══════════════
describe('版本矩阵 C：Running Turn Bar（0.2.0 turn-process 投影不变，0 秒呈现）', () => {
  it('open Turn（running）→ RunningTurnBar 渲染，无 Fold 状态、无 setOpen 调用', () => {
    let setOpenCalled = false
    const owner = makeTurnProcessOwner({ setOpen: () => { setOpenCalled = true } })
    const view = renderTurnBar({
      node: makeTurnNode({ status: 'open', endTime: null, startTime: Date.now() - 2000 }),
      turnProcess: owner,
      useTurnData: makeUseTurnData({}),
      useChat: makeUseChat(makeStepsSource([]).holder),
    })
    try {
      assert.ok(view.runningBar(), 'Running Turn Bar 呈现（0.2.0 投影仍在 turn/start 存在）')
      assert.equal(view.button(), null, 'running 阶段无折叠 button')
      assert.ok(!setOpenCalled, 'running 阶段不调 setOpen（不控制 Fold）')
    } finally { view.cleanup() }
  })

  it('turn close → 平滑交给 closed Fold Bar（同一 renderer，无第二套状态系统）', () => {
    const steps = makeStepsSource([])
    const node = { status: 'open', endTime: null, startTime: T0 }
    const owner = makeTurnProcessOwner({ open: false })
    const view = renderTurnBar({
      node: makeTurnNode(node),
      turnProcess: owner,
      useTurnData: makeUseTurnData({}),
      useChat: makeUseChat(steps.holder),
    })
    try {
      assert.ok(view.runningBar(), 'running 中')
      // 官方 turn/end：同一 props 流（node 重发布）→ closed Fold Bar
      const closed = renderTurnBar({
        node: makeTurnNode({ status: 'closed', startTime: T0, endTime: T1 }),
        turnProcess: owner,
        useTurnData: makeUseTurnData({ tail: { tokenUsage: OFFICIAL_TOKEN_USAGE } }),
        useChat: makeUseChat(steps.holder),
      })
      try {
        assert.ok(closed.button(), 'closed → 官方 owner 驱动的 Fold Bar')
        assert.equal(closed.runningBar(), null)
      } finally { closed.cleanup() }
    } finally { view.cleanup() }
  })
})

// ══════════════ D. Metrics（0.1.7 / 0.2.0 usage shapes 一致） ══════════════
describe('版本矩阵 D：metrics 数据形状（turn-tail 聚合 + assistant-step usage）', () => {
  for (const v of VERSIONS) {
    it(v.label + '：多 step + cache read → 官方聚合 tokenUsage 透出（不重估算）', () => {
      const steps = [
        makeStep(0, makeStepData(0, { usage: { inputTokens: 10970, outputTokens: 904, cacheReadTokens: 76544 }, timing: { stepStartTime: T0, firstTokenTime: T0 + 800 } })),
        makeStep(1, makeStepData(1, { usage: { inputTokens: 2000, outputTokens: 500, cacheReadTokens: 50000 }, timing: { stepStartTime: T0 + 9000, firstTokenTime: T0 + 9600 } })),
      ]
      const view = renderTurnBar({
        node: makeTurnNode({ status: 'closed', steps }),
        turnProcess: makeTurnProcessOwner(),
        useTurnData: makeUseTurnData({ tail: { tokenUsage: OFFICIAL_TOKEN_USAGE } }),
        useChat: makeUseChat(makeStepsSource(steps.map((s) => s.data.get('assistant-step'))).holder),
      })
      try {
        assert.ok(view.button(), '折叠栏呈现')
        const text = view.container.textContent
        assert.ok(text.includes('370,202'), 'totalTokens 用官方聚合值：' + text.slice(0, 120))
        assert.ok(text.includes('93.99'), 'cacheHit 按官方 cacheRead/billedInput')
      } finally { view.cleanup() }
    })
  }

  it('无 cache：cacheHit 缺失不崩溃；tool Turn / retry 聚合（tail.outputTokens = 全 attempt）', () => {
    const steps = [makeStep(0, makeStepData(0, { usage: { inputTokens: 500, outputTokens: 200 } }))]
    const view = renderTurnBar({
      node: makeTurnNode({ status: 'closed', steps, data: undefined }),
      turnProcess: makeTurnProcessOwner({ spec: { turn: 13, controlAnchorSeq: 1, processStartSeq: 1, answerAnchorSeq: 2, answerStep: 1, inlineReasoning: false, messageCount: 1, toolCallCount: 2, subagentCount: 0 } }),
      useTurnData: makeUseTurnData({ tail: { tokenUsage: { uncachedInputTokens: 500, outputTokens: 700, totalTokens: 1200 } } }),
      useChat: makeUseChat(makeStepsSource(steps.map((s) => s.data.get('assistant-step'))).holder),
    })
    try {
      assert.ok(view.button(), '折叠栏呈现（无 cache 字段安全）')
      assert.ok(!view.container.textContent.includes('NaN'), '无 NaN 指标')
    } finally { view.cleanup() }
  })

  it('running：不产生伪 token / 伪 TTFT（liveNow 只驱动时长）', () => {
    const view = renderTurnBar({
      node: makeTurnNode({ status: 'open', endTime: null, startTime: Date.now() - 1500 }),
      turnProcess: makeTurnProcessOwner(),
      useTurnData: makeUseTurnData({}),
      useChat: makeUseChat(makeStepsSource([]).holder),
    })
    try {
      const text = view.container.textContent
      assert.ok(view.runningBar(), 'Running Bar 呈现')
      assert.ok(!/\d{1,3}(,\d{3})+/.test(text), 'running 阶段不得出现千分位 token 数（无伪增长）：' + text)
    } finally { view.cleanup() }
  })
})

// ══════════════ E. Step DOM：0.1.7 平铺 shimmer / 0.2.0 嵌套 TextShimmer ══════════════
describe('版本矩阵 E：Step Group DOM soft hooks（八版本 DOM 形状）', () => {
  // 从皮肤 CSS 提取 running 选择器（与 unit.css.test 同款解析；轮换 mask 规则）。
  // :has(...) 后必须紧跟卡牌位——排除 completed fan 规则里的 :not(:has(...)) 排除子句。
  function runningHostSelectors(skin) {
    const line = skin.split('\n').find((l) => l.includes(':has([data-shimmer="true"]) [data-step-process-icon]::before{') && l.includes('-webkit-mask-image:url("data:image/svg+xml'))
    assert.ok(line, 'running 轮换 mask 规则缺失')
    return line.slice(0, line.indexOf('{')).split(',')
      .map((sel) => sel.slice(0, sel.lastIndexOf(' [data-step-process-icon]::before')))
  }
  function buildStep(shimmerShape) {
    // 官方 ChatGroupSeat → ProcessGroupHeader 结构（省略无关属性）：
    // 0.1.7：<span data-text-shimmer class=label>（TextShimmer 单层）
    // 0.2.0：<span data-shimmer><span class=label>（TextShimmer 嵌套，属性在外层）
    const host = document.createElement('div')
    host.setAttribute('data-step-process', '')
    const btn = document.createElement('button')
    btn.setAttribute('data-process-activity', 'thinking')
    const icon = document.createElement('span')
    icon.setAttribute('data-step-process-icon', '')
    btn.appendChild(icon)
    const shimmer = document.createElement('span')
    if (shimmerShape === '0.1.7-rc.2') {
      btn.appendChild(shimmer)
      shimmer.setAttribute('data-text-shimmer', 'true')
      const label = document.createElement('span')
      label.className = 'label'
      shimmer.appendChild(label)
    } else {
      shimmer.setAttribute('data-shimmer', 'true')
      btn.appendChild(shimmer)
      const label = document.createElement('span')
      label.className = 'label'
      shimmer.appendChild(label)
    }
    host.appendChild(btn)
    document.body.appendChild(host)
    return { host: btn, root: host, cleanup: () => host.remove() }
  }

  beforeEach(() => { T.settings.iconStyle = 'poker'; T.applyIconStyle() })

  for (const shape of ['0.1.7-rc.2', '0.2.0-rc.2', '0.2.1-rc.2', '0.2.1-rc.3', '0.2.2-rc.1', '0.2.2-rc.2', '0.2.2-rc.3', '0.3.0-rc.2']) {
    it(shape + ' 官方 DOM → running 选择器命中（任一 shimmer 契约），轮换 mask 规则到位', () => {
      const skin = document.querySelector('style[data-plugin-css="' + T.SKIN_CSS_ID + '"]').textContent
      const selectors = runningHostSelectors(skin)
      const { host, cleanup } = buildStep(shape)
      try {
        const hit = selectors.filter((sel) => host.matches(sel))
        if (shape === '0.1.7-rc.2') {
          assert.equal(hit.length, 1, '0.1.7 只有 data-text-shimmer 选择器命中')
          assert.ok(hit[0].includes('data-text-shimmer'))
        } else {
          assert.equal(hit.length, 1, shape + ' 只有 data-shimmer 选择器命中')
          assert.ok(hit[0].includes('[data-shimmer="true"]') && !hit[0].includes('data-text-shimmer'))
        }
        // 双契约 running 规则都在（单一卡牌位；mask 换成平面旋转轮换 SVG）
        assert.ok(skin.includes(':has([data-text-shimmer="true"]) [data-step-process-icon]::before'), '0.1.7 running 规则缺失')
        assert.ok(skin.includes(':has([data-shimmer="true"]) [data-step-process-icon]::before'), '0.2.0+ running 规则缺失')
      } finally { cleanup() }
    })
  }

  it('未知 activity 回落安全：activitySuitOf(未知) → heart（官方词表外不崩）', () => {
    assert.equal(T.activitySuitOf('some-future-activity'), 'heart')
  })
})
