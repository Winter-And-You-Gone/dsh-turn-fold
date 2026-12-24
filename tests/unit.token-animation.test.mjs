// 运行中 token 实时估算（presentation-only，内容驱动，零定时器）测试。
//
// 架构边界：
//   canonicalTokens —— 官方真实数据（computeTurnMetrics / usage / turn-tail），唯一权威值，
//                      参与 tok/s / 缓存 / TTFT / durable projection。
//   displayTokens   —— 仅 Running Turn UI 使用的实时估算值，由 DSH 原生 animation-frame 推送的
//                      真实流式内容驱动（assistant-step 的 reasoning + text，以及 tool-call 的
//                      PartialArguments 公开 API），同回合已结算 step 提供自适应系数校准。
//                      零定时器、无 500 封顶、不持久化、不进任何统计、读屏恒为 canonical、
//                      运行中单调不回退，Turn settle / reduced-motion 立即精确回落到 canonical。
import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { loadPlugin } from './helpers/loader.mjs'
import {
  T0, T1, OFFICIAL_TOKEN_USAGE,
  makeTurnNode, makeTurnProcessOwner, makeUseTurnData, makeStepsSource, makeUseChat,
  makeStepData, makeRunningStepData,
} from './helpers/fixtures.mjs'

const require = createRequire(import.meta.url)
import { sharedWindow, sharedDocument } from './helpers/dom.mjs'

const { test: T } = loadPlugin({ window: sharedWindow })
const react = require('react')

let container = null
let root = null
function mount() {
  container = sharedDocument.createElement('div')
  sharedDocument.body.appendChild(container)
  root = createRoot(container)
}
beforeEach(() => { mount() })
afterEach(() => {
  act(() => { root.unmount() })
  container.remove()
  container = null
  root = null
})

function Probe(props) {
  const value = T.useDisplayTokenAnimation(
    props.running,
    props.canonical,
    props.steps,
    props.tools,
    props.fieldEnabled,
  )
  return react.createElement('span', { 'data-probe': 'tokens' }, value === undefined ? 'undefined' : String(value))
}
function renderProbe(props) {
  act(() => { root.render(react.createElement(Probe, Object.assign({ fieldEnabled: true }, props))) })
  return container.querySelector('[data-probe="tokens"]').textContent
}

function readVisualLabel(rootEl) {
  const labelRoot = rootEl.querySelector('.ccg-roll-label')
  if (!labelRoot) return rootEl.querySelector('.ccg-turn-bar-label').textContent
  const visualRoot = [...labelRoot.children].find((c) => !c.classList.contains('ccg-sr-only'))
  if (!visualRoot) return ''
  let out = ''
  for (const child of visualRoot.children) {
    if (child.classList.contains('ccg-roll-num')) {
      for (const piece of child.children) {
        if (piece.classList.contains('ccg-roll-cell')) out += piece.getAttribute('data-digit')
        else out += piece.textContent
      }
    } else out += child.textContent
  }
  return out
}
const readSrLabel = (rootEl) => rootEl.querySelector('.ccg-sr-only').textContent
function visualTokenCount(rootEl) {
  const m = /([\d,]+)\s*token/.exec(readVisualLabel(rootEl))
  return m ? Number(m[1].replace(/,/g, '')) : null
}

function makeReducedMotionMock(initial) {
  const state = { matches: initial === true, listeners: new Set() }
  const mql = {
    get matches() { return state.matches },
    addEventListener(type, fn) { if (type === 'change') state.listeners.add(fn) },
    removeEventListener(type, fn) { if (type === 'change') state.listeners.delete(fn) },
  }
  return {
    mql,
    set(value) {
      state.matches = value === true
      act(() => { for (const fn of [...state.listeners]) fn({ matches: state.matches }) })
    },
    subscriptions: () => state.listeners.size,
  }
}
function withMatchMedia(mock, fn) {
  const original = sharedWindow.matchMedia
  sharedWindow.matchMedia = mock
  try { fn() } finally {
    if (original === undefined) delete sharedWindow.matchMedia
    else sharedWindow.matchMedia = original
  }
}

/** 模拟 DSH PartialArguments 的最小公开 API（只含 keys/text/value/stringLength）。 */
function makePartialArgs(fields) {
  return {
    keys: () => Object.keys(fields),
    text: (k) => (typeof fields[k] === 'string' ? fields[k] : undefined),
    value: (k) => (typeof fields[k] === 'string' ? undefined : fields[k]),
    stringLength: (k) => (typeof fields[k] === 'string' ? fields[k].length : undefined),
  }
}

const REASONING = (text) => ({ kind: 'reasoning', text })
const TEXT = (text) => ({ kind: 'text', text })

// ══════════════════════════════════════════════════════════════════════
// A. canonical 纯度：真实数据层不含任何估算值
// ══════════════════════════════════════════════════════════════════════
describe('token 实时估算 A：canonical 纯度（computeTurnMetrics 零污染）', () => {
  const clock = { number: 13, startMs: T0, endMs: T1, status: 'closed', reason: 'completed', data: null, steps: [] }
  const steps = [
    makeStepData(1, { usage: { inputTokens: 1000, outputTokens: 3214, cacheReadTokens: 2000 }, timing: { stepStartTime: T0, firstTokenTime: T0 + 800, completedTime: T0 + 13000 } }),
    makeStepData(2, { usage: { inputTokens: 500, outputTokens: 700, cacheReadTokens: 1000 }, timing: { stepStartTime: T0 + 20000, firstTokenTime: T0 + 20800, completedTime: T0 + 30000 } }),
  ]

  it('同一输入连续调用 50 次：canonical 指标完全一致', () => {
    const first = T.computeTurnMetrics(clock, steps, { tokenUsage: OFFICIAL_TOKEN_USAGE }, undefined, undefined, 'sess')
    for (let i = 0; i < 50; i += 1) {
      const again = T.computeTurnMetrics(clock, steps, { tokenUsage: OFFICIAL_TOKEN_USAGE }, undefined, undefined, 'sess')
      assert.deepEqual(again, first)
    }
  })

  it('无 usage 时 canonical.tokens 恒为 undefined——估算值绝不回写真实数据', () => {
    const running = makeRunningStepData(1, { time: T0 + 100, blocks: [REASONING('正在深入分析问题与代码结构')] })
    const openClock = { number: 13, startMs: T0, endMs: undefined, status: 'open', reason: undefined, data: null, steps: [] }
    const metrics = T.computeTurnMetrics(openClock, [running], undefined, T0 + 5000, undefined, 'sess')
    assert.equal(metrics.tokens, undefined)
    assert.equal(metrics.tokensPerSecond, undefined)
    assert.equal(metrics.cacheHitPercent, undefined)
  })

  it('withDisplayTokens 只覆盖 tokens 槽位，且区分字段关闭与值未到', () => {
    const filtered = { durationMs: 18000, ttftMs: 2500, tokens: undefined, tokensPerSecond: undefined, cacheHitPercent: undefined }
    const out = T.withDisplayTokens(filtered, true, 1234)
    assert.equal(out.tokens, 1234)
    assert.equal(filtered.tokens, undefined)
    assert.equal(out.tokensPerSecond, undefined)
    const off = { durationMs: 18000, ttftMs: 2500 }
    assert.equal(T.withDisplayTokens(off, true, 1234), off)
    assert.equal(T.withDisplayTokens(filtered, false, 1234), filtered)
  })

  it('估算值不进入任何持久化面，且已移除 200ms setInterval 定时器', () => {
    const src = require('node:fs').readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    const saveBlock = src.slice(src.indexOf('function saveSettings'), src.indexOf('// -- 字段显隐 --'))
    assert.ok(!/displayTokens|estimateStreaming|TOKEN_EST_/i.test(saveBlock))
    assert.ok(!src.includes('visualTokenTimer'), '不得再保留视觉 token setInterval 定时器')
    assert.ok(!src.includes('visualTokenTickMs'), '不得再保留 200ms 固定假节拍')
    assert.ok(!src.includes('visualTokenBootstrapCap'), '不得再保留 500 硬封顶')
    const indexSrc = require('node:fs').readFileSync(new URL('../index.js', import.meta.url), 'utf8')
    assert.ok(!/displayTokens|estimateStreaming|TOKEN_EST_/i.test(indexSrc))
  })

  it('组件只在 UI 槽位使用估算值：sr-only 仍取 canonical', () => {
    const src = require('node:fs').readFileSync(new URL('../client.js', import.meta.url), 'utf8')
    assert.ok(src.includes('var canonicalLabel = turnHeaderLabel(filtered)'))
    assert.ok(src.includes('srLabel: canonicalLabel'))
    assert.ok(src.includes('var label = turnHeaderLabel(withDisplayTokens(filtered, running, displayTokens))'))
  })
})

// ══════════════════════════════════════════════════════════════════════
// B. 字符加权 & 增量扫描（含代理对边界安全）
// ══════════════════════════════════════════════════════════════════════
describe('token 实时估算 B：字符加权与增量扫描', () => {
  it('CJK 权重高于 ASCII（比统一 ÷4 更贴合中文真实 BPE 密度）', () => {
    const zh = '正在思考如何重构这段流式逻辑'.repeat(10) // 140 字
    const en = 'a'.repeat(140)
    const zhEst = T.estimateTextTokenWeight(zh, 0)
    const enEst = T.estimateTextTokenWeight(en, 0)
    assert.ok(Math.abs(zhEst - 140 * T.TOKEN_EST_WEIGHT_CJK) < 1e-6)
    assert.ok(Math.abs(enEst - 140 * T.TOKEN_EST_WEIGHT_ASCII) < 1e-6)
    assert.ok(zhEst > enEst * 2)
  })

  it('增量扫描结果与全量扫描完全一致（含代理对跨 chunk 切分）', () => {
    let cache = {}
    const chunks = ['思考中 ', '🚀', '继续', '\uD83D', '\uDE80', '结尾ABC']
    let acc = ''
    for (const part of chunks) {
      acc += part
      const nextCache = {}
      const inc = T.estimateTextTokenWeightIncremental(cache, nextCache, 'k1', acc)
      const full = T.estimateTextTokenWeight(acc, 0)
      assert.ok(Math.abs(inc - full) < 1e-6, `length=${acc.length}: inc=${inc} vs full=${full}`)
      cache = nextCache
    }
    // 等长替换（例如空白串换成中文）不得误命中旧缓存
    const sameLenPrev = {}
    const blankWeight = T.estimateTextTokenWeightIncremental({}, sameLenPrev, 'k2', '   \n  ')
    const zhSameLenWeight = T.estimateTextTokenWeightIncremental(sameLenPrev, {}, 'k2', '正在分析代码')
    assert.ok(blankWeight < zhSameLenWeight)
    assert.ok(Math.abs(zhSameLenWeight - T.estimateTextTokenWeight('正在分析代码', 0)) < 1e-6)
    // 长度变短（retry/替换）自动全量重算
    const shorter = 'hi'
    const nextCache = {}
    const reset = T.estimateTextTokenWeightIncremental(cache, nextCache, 'k1', shorter)
    assert.ok(Math.abs(reset - T.estimateTextTokenWeight(shorter, 0)) < 1e-6)
  })

  it('不原地修改 prevCache（React 19 并发安全）', () => {
    const prev = { k1: { len: 4, raw: T.estimateTextTokenWeight('abcd', 0) } }
    const snapshot = JSON.stringify(prev)
    const next = {}
    T.estimateTextTokenWeightIncremental(prev, next, 'k1', 'abcdefgh')
    assert.equal(JSON.stringify(prev), snapshot, 'prevCache 必须保持不可变')
    assert.equal(next.k1.len, 8)
  })
})

// ══════════════════════════════════════════════════════════════════════
// C. 流式内容驱动（reasoning + text + tool-call PartialArguments）
// ══════════════════════════════════════════════════════════════════════
describe('token 实时估算 C：流式内容驱动与 tool-call 参数', () => {
  it('纯空白内容保持 undefined（不虚构 1 token）；有可见内容后按真实长度增长，突破 500 不封顶', () => {
    assert.equal(renderProbe({
      running: true,
      canonical: undefined,
      steps: [makeRunningStepData(1, { time: T0 + 100, blocks: [REASONING('   \n  ')] })],
    }), 'undefined')

    const shortText = '正在分析代码' // 6 CJK ≈ 3.72 → 4
    const v1 = Number(renderProbe({
      running: true,
      canonical: undefined,
      steps: [makeRunningStepData(1, { time: T0 + 100, blocks: [REASONING(shortText)] })],
    }))
    assert.equal(v1, Math.round(shortText.length * T.TOKEN_EST_WEIGHT_CJK))

    // 长思考（3000 个汉字 ≈ 1860 token）持续增长，绝不在 500 卡死
    const longThinking = '思考过程'.repeat(750) // 3000 字
    const v2 = Number(renderProbe({
      running: true,
      canonical: undefined,
      steps: [makeRunningStepData(1, { time: T0 + 100, blocks: [REASONING(longThinking)] })],
    }))
    assert.ok(v2 > 1500 && v2 < 2200, '长思考应随内容持续增长且突破 500，实际=' + v2)
  })

  it('tool-call 流式参数（PartialArguments 公开 API）计入运行中估算，且仅限未结算 running step', () => {
    const step1 = makeRunningStepData(1, { time: T0 + 100, blocks: [TEXT('写入文件：')] })
    const bigContent = 'const x = 1;\n'.repeat(200) // 2600 ASCII chars ≈ 702 tokens
    const toolPreparing = [{
      root: {
        phase: 'preparing',
        callId: 'c1',
        name: 'write_file',
        step: 1,
        args: makePartialArgs({ path: 'src/index.js', content: bigContent }),
      },
    }]
    const estWithTool = T.estimateStreamingTurnTokens([step1], toolPreparing, {}, {})
    const estWithoutTool = T.estimateStreamingTurnTokens([step1], [], {}, {})
    assert.ok(estWithTool.estimatedOutputTokens > estWithoutTool.estimatedOutputTokens + 600,
      `tool 参数应明显推高估算：with=${estWithTool.estimatedOutputTokens}, without=${estWithoutTool.estimatedOutputTokens}`)

    // 已经 settled 且上报了 usage 的 step，其 tool-call 不得再被重复算入 live 增量
    const step1Settled = makeStepData(1, {
      usage: { inputTokens: 1000, outputTokens: 800 },
      blocks: [TEXT('写入完成')],
    })
    const estAfterSettle = T.estimateStreamingTurnTokens([step1Settled], toolPreparing, {}, {})
    assert.equal(estAfterSettle.estimatedOutputTokens, 0)
  })

  it('PartialArguments 抛错时 FAIL OPEN 退化为 0，不崩 Turn 栏', () => {
    const step1 = makeRunningStepData(1, { time: T0 + 100, blocks: [] })
    const brokenTool = [{
      root: {
        phase: 'preparing',
        callId: 'c-bad',
        name: 'write_file',
        step: 1,
        args: { keys() { throw new Error('API changed') } },
      },
    }]
    const est = T.estimateStreamingTurnTokens([step1], brokenTool, {}, {})
    assert.equal(est.estimatedOutputTokens, 0)
  })
})

// ══════════════════════════════════════════════════════════════════════
// D. 自适应校准（同回合已结算 step）
// ══════════════════════════════════════════════════════════════════════
describe('token 实时估算 D：自适应校准与边界保护', () => {
  it('同回合已结算 step 的真实 outputTokens / 估算值校准后续 step（且夹在 [0.5, 2.0]）', () => {
    const text1 = 'a'.repeat(400) // rawEst = 108
    const settledHigh = makeStepData(1, {
      blocks: [TEXT(text1)],
      usage: { inputTokens: 500, outputTokens: 216 }, // ratio = 2.0
    })
    const running2 = makeRunningStepData(2, {
      time: T0 + 5000,
      blocks: [TEXT('b'.repeat(400))], // rawEst = 108 → *2.0 = 216
    })
    const est = T.estimateStreamingTurnTokens([settledHigh, running2], [], {}, {})
    assert.equal(est.calibrationFactor, 2.0)
    assert.equal(est.estimatedOutputTokens, 216)

    // 极端比例被 clamp 到上限 2.0 / 下限 0.5
    const settledExtremeHigh = makeStepData(1, {
      blocks: [TEXT(text1)],
      usage: { inputTokens: 500, outputTokens: 900 },
    })
    assert.equal(T.estimateStreamingTurnTokens([settledExtremeHigh, running2], [], {}, {}).calibrationFactor, 2.0)
    const settledExtremeLow = makeStepData(1, {
      blocks: [TEXT(text1)],
      usage: { inputTokens: 500, outputTokens: 45 }, // 45/108 = 0.416 → clamp 0.5
    })
    assert.equal(T.estimateStreamingTurnTokens([settledExtremeLow, running2], [], {}, {}).calibrationFactor, 0.5)
  })

  it('已结算 step 含 tool-call 却缺少 argsRaw 时跳过校准，避免虚高系数', () => {
    const settledIncomplete = makeStepData(1, {
      blocks: [TEXT('a'.repeat(200)), { kind: 'tool-call', callId: 'c1', name: 'write_file', argsRaw: '' }],
      usage: { inputTokens: 500, outputTokens: 2000 },
    })
    const running2 = makeRunningStepData(2, { time: T0 + 5000, blocks: [TEXT('b'.repeat(400))] })
    const est = T.estimateStreamingTurnTokens([settledIncomplete, running2], [], {}, {})
    assert.equal(est.calibrationFactor, 1.0, '缺失 tool argsRaw 时不得歪曲校准系数')
  })

  it('settled step 自带 inline tool-call argsRaw 时不与 toolCallList 双重计算', () => {
    const argsRaw = JSON.stringify({ content: 'x'.repeat(800) })
    const settled = makeStepData(1, {
      blocks: [TEXT('a'.repeat(200)), { kind: 'tool-call', callId: 'c1', name: 'write_file', argsRaw }],
      usage: { inputTokens: 500, outputTokens: 300 },
    })
    const toolList = [{
      root: { kind: 'tool-result', callId: 'c1', name: 'write_file', step: 1, call: { argsRaw } },
    }]
    const running2 = makeRunningStepData(2, { time: T0 + 5000, blocks: [TEXT('b'.repeat(400))] })
    const withToolList = T.estimateStreamingTurnTokens([settled, running2], toolList, {}, {})
    const withoutToolList = T.estimateStreamingTurnTokens([settled, running2], [], {}, {})
    assert.ok(Math.abs(withToolList.calibrationFactor - withoutToolList.calibrationFactor) < 1e-6,
      'inline argsRaw 与 toolCallList 不得双算')
  })
})

// ══════════════════════════════════════════════════════════════════════
// E. 完整 TurnBar 端到端：流式思考 + 工具参数 + 单调性 + settle + reduced-motion
// ══════════════════════════════════════════════════════════════════════
describe('token 实时估算 E：EnhancedTurnProcessView 端到端', () => {
  it('流式思考 → 工具参数流式增长 → 官方 usage 到达校准 → settle 精确回落；读屏始终为 canonical', () => {
    const stepsHolder = makeStepsSource([])
    const toolsHolder = makeStepsSource([])
    const render = (nodeProps) => act(() => {
      root.render(react.createElement(T.EnhancedTurnProcessView, Object.assign({
        node: makeTurnNode({ status: 'open', startTime: T0, steps: [] }),
        turnProcess: makeTurnProcessOwner(),
        useTurnData: makeUseTurnData({}),
        useChat: makeUseChat(stepsHolder, 13, toolsHolder),
        sessionId: 'sess-live',
      }, nodeProps)))
    })
    const visualTokens = () => visualTokenCount(container)

    // 1. 刚开始还没输出内容 → 保持 — token
    render()
    assert.equal(visualTokens(), null)

    // 2. 流式思考不断增长（超过 500 token 依然同步上涨）
    const thought1 = '正在仔细阅读源码并推导数据流。'.repeat(20) // 300 CJK ≈ 186
    act(() => { stepsHolder.set([makeRunningStepData(1, { time: T0 + 100, blocks: [REASONING(thought1)] })]) })
    const v1 = visualTokens()
    assert.ok(v1 >= 150 && v1 <= 220, '思考阶段初值：' + v1)
    assert.ok(readSrLabel(container).includes('— token'), '读屏在官方 usage 到达前保持 — token')

    const thought2 = thought1 + '继续核对边界条件和回归测试用例。'.repeat(60) // 1260 CJK ≈ 781
    act(() => { stepsHolder.set([makeRunningStepData(1, { time: T0 + 100, blocks: [REASONING(thought2)] })]) })
    const v2 = visualTokens()
    assert.ok(v2 > 600, '突破 500 封顶持续增长：' + v2)

    // 3. 流式工具参数（write_file）→ token 跟着继续涨
    act(() => {
      toolsHolder.set([{
        root: {
          phase: 'preparing',
          callId: 'call-w1',
          name: 'write_file',
          step: 1,
          args: makePartialArgs({ path: 'client.js', content: 'console.log(1);\n'.repeat(100) }),
        },
      }])
    })
    const v3 = visualTokens()
    assert.ok(v3 > v2 + 300, `工具参数应继续推高 token：v2=${v2}, v3=${v3}`)

    // 4. Step 1 结算拿到真实 usage（6214）→ 瞬时跳到真实总消耗
    const settledStep = makeStepData(1, {
      usage: { inputTokens: 1000, outputTokens: 3214, cacheReadTokens: 2000 },
      blocks: [REASONING(thought2)],
      timing: { stepStartTime: T0, firstTokenTime: T0 + 800, completedTime: T0 + 13000 },
    })
    act(() => { stepsHolder.set([settledStep]) })
    assert.equal(visualTokens(), 6214)
    assert.ok(readSrLabel(container).includes('6,214 token'))

    // 5. Turn settle → 只显示官方真实值（OFFICIAL_TOKEN_USAGE.totalTokens = 370,202）
    render({
      node: makeTurnNode({ status: 'closed', startTime: T0, endTime: T1, reason: 'completed', steps: [] }),
      useTurnData: makeUseTurnData({ tail: { tokenUsage: OFFICIAL_TOKEN_USAGE } }),
    })
    assert.ok(container.querySelector('.ccg-turn-bar-label').textContent.includes('370,202 token'))
  })

  it('运行中单调不回退；Turn settle / reduced-motion 开启时精确回落到 canonical', () => {
    const mm = makeReducedMotionMock(false)
    withMatchMedia(() => mm.mql, () => {
      const stepsHolder = makeStepsSource([
        makeRunningStepData(1, { time: T0 + 100, blocks: [TEXT('中'.repeat(200))] }), // ~124
      ])
      const render = (nodeProps) => act(() => {
        root.render(react.createElement(T.EnhancedTurnProcessView, Object.assign({
          node: makeTurnNode({ status: 'open', startTime: T0, steps: [] }),
          turnProcess: makeTurnProcessOwner(),
          useTurnData: makeUseTurnData({}),
          useChat: makeUseChat(stepsHolder, 13),
          sessionId: 'sess-rm',
        }, nodeProps)))
      })
      render()
      assert.ok(visualTokenCount(container) > 100)

      // 运行中若 canonical 到 50（小于当前估算 ~124），保持不倒退
      const smallerSettled = makeStepData(1, { usage: { inputTokens: 20, outputTokens: 30 } })
      act(() => { stepsHolder.set([smallerSettled]) })
      assert.ok(visualTokenCount(container) > 100, '运行中保持单调不倒退')

      // 切换 reduced-motion → 立即精确回落到 canonical 50
      mm.set(true)
      assert.equal(visualTokenCount(container), 50, 'reduced-motion 立即回落真实值')
    })
  })

  it('React StrictMode 下渲染与估算正常（无 ref 副作用污染）', () => {
    const stepsHolder = makeStepsSource([
      makeRunningStepData(1, { time: T0 + 100, blocks: [REASONING('分析中'.repeat(10))] }), // 30 CJK ≈ 19
    ])
    act(() => {
      root.render(react.createElement(react.StrictMode, null,
        react.createElement(T.EnhancedTurnProcessView, {
          node: makeTurnNode({ status: 'open', startTime: T0, steps: [] }),
          turnProcess: makeTurnProcessOwner(),
          useTurnData: makeUseTurnData({}),
          useChat: makeUseChat(stepsHolder, 13),
          sessionId: 'sess-strict',
        })))
    })
    assert.equal(visualTokenCount(container), Math.round(30 * T.TOKEN_EST_WEIGHT_CJK))
  })
})
