// 官方源码契约测试（八版本，条件式）。
//
// 直接读取本地 DSH checkout，用 git show 对 0.1.7-rc.2 / 0.2.0-rc.2 / 0.2.1-rc.2 / 0.2.1-rc.3 / 0.2.2-rc.1 / 0.2.2-rc.2 / 0.2.2-rc.3 / 0.3.0-rc.2
// 八个正式 release commit 分别核对插件真正依赖的源码契约——不止 shimmer：
//   slot 注册 / TurnProcessOwnerProps / turn-process 投影生命周期 /
//   turnDataSource / useTurnData / TurnTokenUsage / Step DOM hooks /
//   0.2.1 的 interrupted 停止语义与 engines.dsh 拦截；0.2.2 的叠加式新增（两个 chat slot /
//   package-asset 路由 / foldedReplies）与移除项（fileMentions 等）插件均不受影响；
//   0.2.2-rc.2/rc.3 继续叠加（markdown.fence slot / consumeOlder / hero frame / composer
//   粘贴路由），唯一词表级变化是 ProcessActivity 新增 context（全-Context 组，永不参与 running）。
//   0.3.0-rc.2 把 presentation 策略改成 slot 注入（ChatNodeHookContext.usePresentation 必填、
//   PresentationInjected 删除）——插件不注入 hooks.presentation、不自建 hook context，故只记录不迁移；
//   React 升到 19.3 但 react 仍在 PLATFORM_MODULES 基线 external 表内（插件 require("react") 取宿主
//   唯一实例）；ui-primitives 的 TextShimmer 迁到 src/client/（data-shimmer 契约不变）。
// CI 无 checkout（或无 git）时跳过；插件自己的 fixture 契约测试
// （unit.css / unit.version-matrix 等）不依赖 checkout，始终执行。
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'

const CHECKOUT = process.env.DSH_CHECKOUT || 'X:/DSH/deepseek-harness'
// 八个正式 release 基线（git tag：dsh-v0.1.7-rc.2 / dsh-v0.2.0-rc.2 / dsh-v0.2.1-rc.2 / dsh-v0.2.1-rc.3 / dsh-v0.2.2-rc.1 / dsh-v0.2.2-rc.2 / dsh-v0.2.2-rc.3 / dsh-v0.3.0-rc.2）
const BASELINES = [
  { label: '0.1.7-rc.2', commit: '787b746b807df83776957875683b8853c862ca2c' },
  { label: '0.2.0-rc.2', commit: 'c1b47e41fcd54d20a0f061df28683bfc29ee24e5' },
  { label: '0.2.1-rc.2', commit: 'd1b9c0406783051f53587719372489aa0a9d76ac' },
  { label: '0.2.1-rc.3', commit: '1f81c047fc48fa190a683e469daa699857e9afe8' },
  { label: '0.2.2-rc.1', commit: '66491b05e3f05ad35bcdd4f6cd7ed26041d9e3db' },
  { label: '0.2.2-rc.2', commit: 'ddac96760b6edf8fa0fe17cbdcf0b512f4c12b2c' },
  { label: '0.2.2-rc.3', commit: '38a6a5c965aa99ab525161efb7cc5cf1fe62fced' },
  { label: '0.3.0-rc.2', commit: '3c8592f5417a5cb74e52832ac656260f3a3b58ee' },
]
const UI_CHAT = 'packages/client/ui-chat/src/client'

/** 判定本机能否跑官方源码契约：null = 可跑；字符串 = skip 原因。
 *  2026-10-13 评审修复：此前 catch 一律返回 "no DSH checkout"，而沙箱里真实情况是
 *  **checkout 在、git 起不来**（execFile 被拒）——误导性的 skip 理由会让人以为本机
 *  没有源码，从而误判"契约检查从来没跑过是因为环境没装"。现在如实区分两种原因。
 *  另外提醒：被 skip 的 describe 不产生子用例，Node 汇总里的 `skipped` 计数是 0，
 *  所以"skipped 0"并不代表没有用例被跳过。 */
async function contractSkipReason() {
  if (process.env.DSH_CONTRACT_SKIP === '1') return 'DSH_CONTRACT_SKIP=1'
  try {
    await access(CHECKOUT + '/packages/client/ui-chat/src/client/contract/slots.ts')
  } catch {
    return 'no DSH checkout at ' + CHECKOUT
  }
  try {
    await new Promise((resolve, reject) => execFile('git', ['-C', CHECKOUT, '--version'], (e) => (e ? reject(e) : resolve())))
  } catch (err) {
    return 'DSH checkout present but git unavailable (' + (err && err.code ? err.code : String(err)) + ') —— 沙箱常态，非回归'
  }
  return null
}
const CONTRACT_SKIP = await contractSkipReason()

describe('官方源码契约（八 release commit，条件式）', { skip: CONTRACT_SKIP || false }, () => {
  const show = (rev, path) => new Promise((resolve, reject) => {
    execFile('git', ['-C', CHECKOUT, 'show', rev + ':' + path], (err, stdout) => (err ? reject(err) : resolve(stdout)))
  })

  for (const b of BASELINES) {
    it(b.label + '（' + b.commit.slice(0, 10) + '）：conversation.chat.node keyed slot 契约', async () => {
      const slots = await show(b.commit, UI_CHAT + '/contract/slots.ts')
      assert.ok(slots.includes("'conversation.chat.node'") || slots.includes('"conversation.chat.node"'), 'slot 名变更')
      assert.ok(slots.includes('interface TurnProcessOwnerProps'), 'owner props 类型变更')
      for (const field of ['readonly hasContent', 'readonly spec', 'readonly foldable', 'readonly open', 'setOpen(open: boolean): void']) {
        assert.ok(slots.includes(field), 'TurnProcessOwnerProps 字段变更：' + field)
      }
      assert.ok(slots.includes('turnProcess?: TurnProcessOwnerProps | undefined'), 'renderer 不再接收可选 turnProcess owner state')
      assert.ok(slots.includes('UseChatNodeTurnData'), 'renderer 不再接收 turn-scoped data hook')
      assert.ok(slots.includes('useChat'), 'renderer 不再接收 useChat')
    })

    it(b.label + '：TurnProcessOwnerProps 五字段 + alwaysOpen 语义', async () => {
      const tp = await show(b.commit, UI_CHAT + '/contract/turn-process.ts')
      assert.ok(tp.includes('interface TurnProcessSpec'), 'TurnProcessSpec 变更')
      assert.ok(tp.includes('turnProcessAlwaysOpen'), 'alwaysOpen 助手变更')
      assert.ok(tp.includes("'aborted'") && tp.includes("'error'"), 'aborted/error 不可折叠语义变更')
      // 0.2.1 起 interrupted 与 aborted 同为停止语义（官方 message.stopped）；0.2.2 全系延续
      if (!['0.1.7-rc.2', '0.2.0-rc.2'].includes(b.label)) {
        assert.ok(tp.includes("'interrupted'"), b.label + ' interrupted 停止语义变更')
      }
    })

    it(b.label + '：turn-process 以 key 注册、running 阶段投影存在', async () => {
      const reg = await show(b.commit, UI_CHAT + '/chat/register-node-renderers.ts')
      assert.ok(reg.includes("'turn-process'"), 'turn-process 注册 key 变更')
      const projection = await show(b.commit, UI_CHAT + '/conversation-nodes/turn-process.ts')
      assert.ok(projection.includes("'turn/start'"), 'turn-process 不再在 turn/start 投影（Running Turn Bar blocker）')
      assert.ok(projection.includes('registerTurnProcess'), '投影注册入口变更')
    })

    it(b.label + '：turnDataSource identity-stable 最小切片', async () => {
      const snapshot = await show(b.commit, UI_CHAT + '/contract/snapshot.ts')
      assert.ok(
        snapshot.includes('turnDataSource<Kind extends ChatNodeKind>(turn: number, kind: Kind): ObservableSnapshot<readonly ChatNodeDataMap[Kind][]>'),
        'turnDataSource 签名变更',
      )
    })

    it(b.label + '：useTurnData hook 语义（use-turn-data.ts 实现 + apply.ts standard-kit 接线）', async () => {
      const hook = await show(b.commit, UI_CHAT + '/chat/use-turn-data.ts')
      assert.ok(hook.includes('useTurnDataValue'), 'useTurnData 实现变更')
      assert.ok(hook.includes('ConversationTurnDataMap'), 'useTurnData 泛型约束变更')
      const apply = await show(b.commit, UI_CHAT + '/apply.ts')
      assert.ok(
        apply.includes('function useTurnData(key)'),
        b.label + ' standard-kit 不再向 keyed renderer 提供 useTurnData',
      )
    })

    it(b.label + '：TurnTokenUsage 字段 + assistant-step data（usage/finalNode/timing）', async () => {
      const nodes = await show(b.commit, UI_CHAT + '/contract/chat-nodes.ts')
      for (const field of ['totalTokens', 'outputTokens', 'cacheReadTokens?', 'cacheWriteTokens?', 'uncachedInputTokens']) {
        assert.ok(nodes.includes(field), 'TurnTokenUsage 字段变更：' + field)
      }
      assert.ok(nodes.includes('AssistantChatData'), 'assistant-step 数据类型变更')
      assert.ok(nodes.includes('FinalAssistantChatData'), 'settled assistant 数据类型变更')
    })

    it(b.label + '：Step DOM hooks（data-step-process / -icon / activity）', async () => {
      const seat = await show(b.commit, UI_CHAT + '/chat/ChatGroupSeat.tsx')
      assert.ok(seat.includes('data-step-process '), 'data-step-process 钩子变更')
      assert.ok(seat.includes('data-step-process-icon'), 'data-step-process-icon 钩子变更')
      assert.ok(seat.includes('data-process-activity='), 'data-process-activity 钩子变更')
    })
  }

  it('0.1.7-rc.2 的 TextShimmer 渲染 data-text-shimmer（flat 单层）', async () => {
    const shimmer = await show(BASELINES[0].commit, 'packages/client/ui-primitives/src/TextShimmer.tsx')
    assert.ok(shimmer.includes('data-text-shimmer={active || undefined}'), '0.1.7 契约变更')
  })

  it('0.2.0-rc.2 的 TextShimmer 渲染 data-shimmer（master 契约）', async () => {
    const shimmer = await show(BASELINES[1].commit, 'packages/client/ui-primitives/src/TextShimmer.tsx')
    assert.ok(shimmer.includes('data-shimmer={active || undefined}'), '0.2.0 契约变更')
  })

  it('0.2.1-rc.2 的 TextShimmer 仍是 data-shimmer（契约延续）', async () => {
    const shimmer = await show(BASELINES[2].commit, 'packages/client/ui-primitives/src/TextShimmer.tsx')
    assert.ok(shimmer.includes('data-shimmer={active || undefined}'), '0.2.1 shimmer 契约变更')
  })

  it('0.2.1-rc.3 的 TextShimmer 仍是 data-shimmer（rc.3 客户端契约延续）', async () => {
    const shimmer = await show(BASELINES[3].commit, 'packages/client/ui-primitives/src/TextShimmer.tsx')
    assert.ok(shimmer.includes('data-shimmer={active || undefined}'), '0.2.1-rc.3 shimmer 契约变更')
  })

  it('0.2.2-rc.1 的 TextShimmer 仍是 data-shimmer（0.2.2 客户端契约延续）', async () => {
    const shimmer = await show(BASELINES[4].commit, 'packages/client/ui-primitives/src/TextShimmer.tsx')
    assert.ok(shimmer.includes('data-shimmer={active || undefined}'), '0.2.2-rc.1 shimmer 契约变更')
  })

  it('0.2.2-rc.2 的 TextShimmer 仍是 data-shimmer（0.2.2 客户端契约延续）', async () => {
    const shimmer = await show(BASELINES[5].commit, 'packages/client/ui-primitives/src/TextShimmer.tsx')
    assert.ok(shimmer.includes('data-shimmer={active || undefined}'), '0.2.2-rc.2 shimmer 契约变更')
  })

  it('0.2.2-rc.3 的 TextShimmer 仍是 data-shimmer（0.2.2 客户端契约延续）', async () => {
    const shimmer = await show(BASELINES[6].commit, 'packages/client/ui-primitives/src/TextShimmer.tsx')
    assert.ok(shimmer.includes('data-shimmer={active || undefined}'), '0.2.2-rc.3 shimmer 契约变更')
  })

  it('0.2.1-rc.2 / 0.2.1-rc.3 / 0.2.2-rc.1 / 0.2.2-rc.2 / 0.2.2-rc.3 / 0.3.0-rc.2：engines.dsh 是宿主要求的唯一权威（缺失才回退 peerDependencies）', async () => {
    for (const baseline of [BASELINES[2], BASELINES[3], BASELINES[4], BASELINES[5], BASELINES[6], BASELINES[7]]) {
      const compat = await show(baseline.commit, 'packages/boot/app-boot/src/plugin-compatibility.ts')
      assert.ok(compat.includes("Object.hasOwn(engines, 'dsh')"), baseline.label + ' engines.dsh 判定变更')
      assert.ok(compat.includes('includePrerelease: true'), baseline.label + ' 预发布版必须参与区间判定')
    }
  })

  it('0.3.0-rc.2：presentation 改为 slot 注入（PresentationInjected 删除，插件不注入故不受影响）', async () => {
    const slots = await show(BASELINES[7].commit, UI_CHAT + '/contract/slots.ts')
    assert.ok(slots.includes('readonly usePresentation: UsePresentation'), 'ChatNodeHookContext 未注入 usePresentation')
    assert.ok(
      slots.includes("presentation: SlotHookFactory<'conversation.chat.node', UsePresentation>"),
      'hooks.presentation 工厂变更（插件不注入该 hooks，仅作契约记录）',
    )
    assert.ok(!slots.includes('PresentationInjected'), 'PresentationInjected 应已删除（0.2.3-alpha.3）')
  })

  it('0.3.0-rc.2：views.grouped 仍在 Conversation 契约上（插件 Step 分组读端不变）', async () => {
    const conv = await show(BASELINES[7].commit, 'packages/client/ui-conversation/src/client/contract/conversation.ts')
    assert.ok(conv.includes('grouped<Target extends string>('), 'Conversation views.grouped 签名变更')
    const snapshot = await show(BASELINES[7].commit, 'packages/client/ui-conversation/src/client/contract/snapshot.ts')
    assert.ok(snapshot.includes('readonly views: ConversationViewSnapshotStore'), 'ConversationSnapshot.views 契约变更')
  })

  it('0.3.0-rc.2：会话锚点与 turn-process 隐藏标记仍在官方 DOM', async () => {
    const seat = await show(BASELINES[7].commit, UI_CHAT + '/chat/ChatNodeSeat.tsx')
    assert.ok(seat.includes('data-turn-process-hidden={processHidden || undefined}'), 'data-turn-process-hidden 变更')
    const content = await show(BASELINES[7].commit, 'packages/client/ui-conversation/src/client/skeleton/ConversationContent.tsx')
    assert.ok(content.includes('data-conversation-session={sessionId}'), 'data-conversation-session 锚点变更')
    assert.ok(content.includes('data-conversation-content=""'), 'data-conversation-content 锚点变更')
  })

  it('0.3.0-rc.2：React 由 PLATFORM_MODULES 基线 external 提供（插件取宿主唯一实例）', async () => {
    const platform = await show(BASELINES[7].commit, 'packages/client/web/src/platform.ts')
    assert.ok(
      platform.includes("'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client'"),
      'React 不再由 PLATFORM_MODULES 提供（客户端插件会拿到第二份 React）',
    )
  })

  it('0.3.0-rc.2：TextShimmer 迁到 src/client/，data-shimmer 契约不变', async () => {
    const shimmer = await show(BASELINES[7].commit, 'packages/client/ui-primitives/src/client/TextShimmer.tsx')
    assert.ok(shimmer.includes('data-shimmer={active || undefined}'), '0.3.0-rc.2 shimmer 契约变更')
  })

  it('0.2.0-rc.2 / 0.2.1-rc.2 ChatGroupSeat：TextShimmer 嵌套（属性在外层 span，:has() 仍命中）', async () => {
    const seat = await readFile(CHECKOUT + '/' + UI_CHAT + '/chat/ChatGroupSeat.tsx', 'utf8').catch(() =>
      show(BASELINES[2].commit, UI_CHAT + '/chat/ChatGroupSeat.tsx'))
    assert.ok(
      seat.includes('<TextShimmer active={!data.closed}>') && seat.includes('<TextShimmer className={css.label}>'),
      '0.2.x 嵌套 TextShimmer 结构变更：需复核 running 选择器',
    )
  })
})
