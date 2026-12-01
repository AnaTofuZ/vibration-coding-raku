'use client'

import { createSignal, onMount, onCleanup } from '@barefootjs/client'
import { SensorSession, postJson, downloadText, type VibrationEvent } from '../frontend/sensor'
import { createPerlWorker, createRakuWorker } from '../frontend/runner'

type Mode = 'brainfuck' | 'token' | 'morse' | 'haptic'
type Target = 'perl5' | 'raku'
type Generated = { notation: string; source: string; status: string; message: string; event_count: number }
const modeNames: Record<Mode, string> = { brainfuck: 'Brainf**k', token: 'Token', morse: 'Morse', haptic: 'Hold to select' }
const jaModeNames: Record<Mode, string> = { brainfuck: 'Brainf**k モード', token: 'トークンモード', morse: 'モールス信号モード', haptic: 'バイブレーション耐久入力モード' }

const guides: Record<Mode, string> = {
  brainfuck: 'Three pulses per instruction (W = weak, S = strong):\nWWW >    WWS <    WSW +    WSS -\nSWW .    SWS ,    SSW [    SSS ]\nExample: WSW SWW gives +.',
  token: 'Three pulses per token:\nWWW say    WWS "Hello, world!"    WSW ;    WSS newline\nSWW my     SWS $x                   SSW =    SSS 42\nExample: WWW WWS WSW gives say "Hello, world!";',
  morse: 'Short pulse (<200 ms) = dot; long pulse = dash. Gap ≥500 ms ends a letter; ≥1200 ms adds a space.\nStandard letters, digits and punctuation; custom: ...-..- $  ..--.- _  ..--..-- {  ..--..-. }\n.-.- newline  -.-.- toggle letter case  ........ delete last character.',
  haptic: 'Hold the button while characters cycle. Release to choose the visible character. Space, newline and delete are in the cycle. This mode uses phone vibration as feedback, and works visually when vibration is unavailable.',
}
const jaGuides: Record<Mode, string> = {
  brainfuck: '3回の振動で1命令を入力します（W = 弱、S = 強）。\nWWW >    WWS <    WSW +    WSS -\nSWW .    SWS ,    SSW [    SSS ]\n例: WSW SWW で +. を入力します。',
  token: '3回の振動で1トークンを入力します。\nWWW say    WWS "Hello, world!"    WSW ;    WSS 改行\nSWW my     SWS $x                   SSW =    SSS 42\n例: WWW WWS WSW で say "Hello, world!"; を入力します。',
  morse: '短い振動（200 ms未満）= 点、長い振動 = 線。500 ms以上の間隔で文字を区切り、1200 ms以上で空白を追加します。\n標準の英数字と記号に加え、独自の符号を使います: ...-..- $  ..--.- _  ..--..-- {  ..--..-. }\n.-.- 改行  -.-.- 大文字・小文字の切り替え  ........ 最後の文字を削除',
  haptic: 'ボタンを押している間は候補の文字が順に変わり、離すと表示中の文字を選べます。空白・改行・削除も候補に含まれます。対応する端末では押している間に振動します。',
}

export function SensorPanel(props: { initialLanguage?: 'en' | 'ja' }) {
  const japanese = props.initialLanguage === 'ja'
  const t = (english: string, japaneseText: string) => japanese ? japaneseText : english
  const [copy] = createSignal(props.initialLanguage === 'ja' ? {
    intro: 'スマートフォンを動かして Perl 5 のコードを作ります。', chooseMode: '1. モードを選ぶ', inputMode: '入力モード', holdMode: 'バイブレーション耐久入力モード', patternGuide: '振動パターンの説明', inputVibrations: '2. 振動を入力する', sensorGuide: 'センサーの使い方', sensorHelp: 'まず端末を動かさずに記録し、停止して校正します。次に振動を記録して停止します。PCでは保存したJSONの読み込みや試用ボタンを使えます。', startSensor: 'センサーを開始', stop: '停止', calibrate: '静止時の記録で校正', load: '記録を読み込む', replay: '再生', waveform: '加速度の波形', demo: '試用の振動', weak: '弱い・短い振動を追加', strong: '強い・長い振動を追加', letterGap: '文字の区切り', spaceGap: '空白の区切り', clearPulses: '振動を消去', holdHeading: '2. バイブレーション耐久入力モード', holdHelp: 'ボタンを押している間は候補の文字が変わり、離すと表示中の文字を追加できます。対応する端末では押している間に振動します。', speed: '文字の切り替え間隔', hold: '押して文字を選ぶ', clearCharacters: '文字を消去', generateHeading: '3. Perlコードを作る', threshold: '強い振動のしきい値', generate: 'Perlコードを生成', copyPerl: 'Perlコードをコピー', downloadPerl: 'Perlコードをダウンロード', runPerl: 'この端末で実行', stopPerl: '実行を停止', runOutput: '実行結果', noOutput: '出力はありません', pattern: '検出したパターン', source: 'Perl 5 のコード', noSource: '完成したPerlコードはまだありません', tools: '記録と検出のツール', toolsHelp: '記録はAPIのボタンを押すまでブラウザー内にあります。APIのボタンを押すと、処理のためにサンプルをサーバーへ送ります。', copyJson: 'JSONをコピー', downloadJson: 'JSONをダウンロード', send: 'Perlへまとめて送信', detect: '振動を検出', events: '検出した振動イベント', jaLink: '日本語', enLink: 'English',
  } : {
    intro: 'Move your phone. Generate Perl 5 source.', chooseMode: '1. Choose a mode', inputMode: 'Input mode', holdMode: 'Hold to choose a character', patternGuide: 'Vibration pattern guide', inputVibrations: '2. Input vibrations', sensorGuide: 'Sensor guide', sensorHelp: 'Record while still, stop and calibrate, then record the vibration pattern and stop. On a PC, load a saved JSON recording or use the demo pulse buttons.', startSensor: 'Start sensor', stop: 'Stop', calibrate: 'Calibrate quiet recording', load: 'Load recording', replay: 'Replay', waveform: 'Acceleration waveform', demo: 'Demo pulses', weak: 'Add weak / short', strong: 'Add strong / long', letterGap: 'Letter gap', spaceGap: 'Space gap', clearPulses: 'Clear pulses', holdHeading: '2. Hold to choose a character', holdHelp: 'Hold the button while characters cycle. Release to add the visible character. The phone vibrates while held when supported.', speed: 'Character speed', hold: 'Hold to choose', clearCharacters: 'Clear characters', generateHeading: '3. Generate Perl', threshold: 'Strong pulse starts at', generate: 'Generate Perl source', copyPerl: 'Copy Perl', downloadPerl: 'Download Perl', runPerl: 'Run on this device', stopPerl: 'Stop run', runOutput: 'Program output', noOutput: 'No output', pattern: 'Detected pattern', source: 'Perl 5 source', noSource: '(No complete Perl source yet)', tools: 'Recording and detection tools', toolsHelp: 'Recordings stay in this browser until you press an API button. API buttons send samples to the server for processing.', copyJson: 'Copy JSON', downloadJson: 'Download JSON', send: 'Send batch to Perl', detect: 'Detect vibrations', events: 'Detected vibration events', jaLink: '日本語', enLink: 'English',
  })
  const [guide, setGuide] = createSignal(false)
  const [mode, setMode] = createSignal<Mode>('brainfuck')
  const [target, setTarget] = createSignal<Target>('perl5')
  const [modeGuide, setModeGuide] = createSignal(props.initialLanguage === 'ja' ? '3回の振動で1命令を入力します（W = 弱、S = 強）。\nWWW >    WWS <    WSW +    WSS -\nSWW .    SWS ,    SSW [    SSS ]\n例: WSW SWW で +. を入力します。' : 'Three pulses per instruction (W = weak, S = strong):\nWWW >    WWS <    WSW +    WSS -\nSWW .    SWS ,    SSW [    SSS ]\nExample: WSW SWW gives +.')
  const [sensorStatus, setSensorStatus] = createSignal(props.initialLanguage === 'ja' ? 'センサー停止中' : 'Sensor stopped')
  const [count, setCount] = createSignal(props.initialLanguage === 'ja' ? '0 サンプル' : '0 samples')
  const [apiStatus, setApiStatus] = createSignal('')
  const [eventText, setEventText] = createSignal('')
  const [manualText, setManualText] = createSignal(props.initialLanguage === 'ja' ? '試用の振動: 0回' : '0 demo pulses')
  const [strongAt, setStrongAt] = createSignal(3)
  const [notation, setNotation] = createSignal('')
  const [source, setSource] = createSignal('')
  const [generatedStatus, setGeneratedStatus] = createSignal(props.initialLanguage === 'ja' ? 'コードはまだ生成されていません' : 'No source generated yet')
  const [complete, setComplete] = createSignal(false)
  const [running, setRunning] = createSignal(false)
  const [runStatus, setRunStatus] = createSignal('')
  const [runOutput, setRunOutput] = createSignal('')
  const [candidate, setCandidate] = createSignal('…')
  const [hapticStatus, setHapticStatus] = createSignal(props.initialLanguage === 'ja' ? '文字を読み込み中…' : 'Loading characters…')
  const [selectionCount, setSelectionCount] = createSignal(props.initialLanguage === 'ja' ? '選択した文字: 0字' : '0 characters selected')
  const [cycleMs, setCycleMs] = createSignal(160)

  let canvas: HTMLCanvasElement
  let session: SensorSession | undefined
  const manualEvents: VibrationEvent[] = []
  let manualNextT = 0
  let hapticCandidates: string[] = []
  const selectedCharacters: number[] = []
  let hapticRequest = 0
  let holding = false
  let holdStart = 0
  let holdSpeed = 160
  let candidateIndex = 0
  let cycleTimer = 0
  let vibrationTimer = 0
  let perlWorker: Worker | undefined
  let runTimer = 0

  function stopRun() {
    if (!perlWorker) return
    perlWorker.terminate()
    perlWorker = undefined
    clearTimeout(runTimer)
    setRunning(false)
    setRunStatus(t('Run stopped', '実行を停止しました'))
  }

  function runSource() {
    if (!complete() || !source() || running()) return
    if (source().length > 200_000) { setRunStatus(t('Source is too large to run', 'コードが大きすぎて実行できません')); return }
    const worker = target() === 'raku' ? createRakuWorker() : createPerlWorker()
    perlWorker = worker
    setRunning(true)
    setRunOutput('')
    setRunStatus(t('Loading runtime…', '実行環境を読み込み中…'))
    const limit = (ms: number) => {
      clearTimeout(runTimer)
      runTimer = window.setTimeout(() => {
        stopRun()
        setRunStatus(t('Run timed out', '実行時間の上限に達しました'))
      }, ms)
    }
    limit(60_000)
    worker.onmessage = (event: MessageEvent<{ kind: string; success?: boolean; output?: string; error?: string; truncated?: boolean }>) => {
      if (worker !== perlWorker) return
      const result = event.data
      if (result.kind === 'running') {
        setRunStatus(t('Running code…', 'コードを実行中…'))
        limit(3_000)
      } else if (result.kind === 'result') {
        setRunOutput([result.output, result.error].filter(Boolean).join('\n') || copy().noOutput)
        setRunStatus(result.success ? t('Run finished', '実行が終わりました') : t('Run failed', '実行に失敗しました'))
        if (result.truncated) setRunStatus(t('Output truncated at 64 KB', '出力は64 KBで打ち切りました'))
        clearTimeout(runTimer)
        worker.terminate()
        perlWorker = undefined
        setRunning(false)
      }
    }
    worker.onerror = event => {
      if (worker !== perlWorker) return
      stopRun()
      setRunStatus(t(`Runtime failed: ${event.message}`, `実行環境を開始できません: ${event.message}`))
    }
    worker.postMessage({ source: source() })
  }

  function clearGenerated() {
    stopRun()
    setSource('')
    setNotation('')
    setComplete(false)
    setRunOutput('')
    setGeneratedStatus(t('No source generated yet', 'コードはまだ生成されていません'))
  }

  function showGenerated(result: Generated) {
    stopRun()
    setRunOutput('')
    setRunStatus('')
    setSource(result.source)
    setComplete(result.status === 'complete')
    setNotation(result.notation)
    const message = japanese ? result.message.replace('Source syntax is not checked', '構文は確認していません').replace(/(\d+) pending bit\(s\)/, '$1個の振動が入力途中です') : result.message
    setGeneratedStatus(`${japanese ? (result.status === 'complete' ? '入力完了' : '入力途中') : result.status.toUpperCase()}${message ? ` — ${message}` : ''}`)
  }

  function clearManual() {
    manualEvents.length = 0
    manualNextT = 0
    setManualText(t('0 demo pulses', '試用の振動: 0回'))
  }

  function showCandidate() {
    const char = hapticCandidates[candidateIndex]
    setCandidate(char === ' ' ? t('␠ Space', '␠ 空白') : char === '\n' ? t('↵ Newline', '↵ 改行') : char === 'DEL' ? t('⌫ Delete', '⌫ 削除') : char ?? '…')
  }

  function stopHold(commit: boolean) {
    if (!holding) return
    holding = false
    clearInterval(cycleTimer)
    clearInterval(vibrationTimer)
    navigator.vibrate?.(0)
    if (!commit) { setHapticStatus(t('Selection cancelled', '選択を取り消しました')); return }
    candidateIndex = Math.floor((performance.now() - holdStart) / holdSpeed) % hapticCandidates.length
    showCandidate()
    if (selectedCharacters.length >= 1000) { setHapticStatus(t('1000 character limit reached', '1000文字の上限に達しました')); return }
    selectedCharacters.push(candidateIndex)
    setSelectionCount(t(`${selectedCharacters.length} character(s) selected`, `選択した文字: ${selectedCharacters.length}字`))
    setHapticStatus(t(`Selected ${candidate()}`, `${candidate()} を選択しました`))
    void refreshHapticSource()
  }

  async function refreshHapticSource() {
    const request = ++hapticRequest
    try {
      const result = await postJson('/api/haptic/generate', { indices: selectedCharacters, target: target() }) as Generated
      if (request === hapticRequest && mode() === 'haptic') showGenerated(result)
    } catch (error) {
      if (request === hapticRequest) setHapticStatus(t(`Generation failed: ${String(error)}`, `生成に失敗しました: ${String(error)}`))
    }
  }

  function startHold(event: PointerEvent) {
    if (event.button !== 0 || holding) return
    if (!hapticCandidates.length) { setHapticStatus(t('Character list unavailable', '文字の一覧を取得できません')); return }
    holding = true
    holdStart = performance.now()
    holdSpeed = Math.max(80, Math.min(1000, cycleMs() || 160))
    candidateIndex = 0
    showCandidate()
    ;(event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId)
    const vibrate = () => navigator.vibrate?.(250) ?? false
    setHapticStatus(vibrate() ? t('Choosing with vibration', '振動しながら文字を選択中') : t('Choosing visually; vibration unavailable', '振動を利用できないため、画面で文字を選択中'))
    cycleTimer = window.setInterval(() => {
      candidateIndex = Math.floor((performance.now() - holdStart) / holdSpeed) % hapticCandidates.length
      showCandidate()
    }, 40)
    vibrationTimer = window.setInterval(vibrate, 200)
  }

  onMount(() => {
    session = new SensorSession(canvas, {
      status: value => setSensorStatus(japanese ? value.replace('Stopped', '停止しました').replace('Waiting for sensor samples…', 'センサーのデータを待っています…').replace('No usable sensor samples', '利用できるセンサーデータがありません').replace('Recording loaded; press Replay', '記録を読み込みました。「再生」を押してください').replace('Replaying recording', '記録を再生中').replace('Replay finished', '再生が終わりました').replace(/^Recording (.*) acceleration \(m\/s²\)$/, '$1 の加速度を記録中 (m/s²)') : value),
      count: value => setCount(japanese ? value.replace('samples', 'サンプル') : value),
    })
    void fetch('/api/haptic/candidates').then(response => response.json()).then(result => {
      if (!Array.isArray(result.candidates)) throw new Error('Invalid character list')
      hapticCandidates = result.candidates
      showCandidate()
      setHapticStatus(t('Ready', '準備できました'))
    }).catch(error => setHapticStatus(t(`Character list failed: ${String(error)}`, `文字の一覧を取得できません: ${String(error)}`)))
    window.addEventListener('blur', cancelHold)
    document.addEventListener('visibilitychange', cancelHiddenHold)
  })
  onCleanup(() => {
    session?.destroy()
    stopHold(false)
    stopRun()
    window.removeEventListener('blur', cancelHold)
    document.removeEventListener('visibilitychange', cancelHiddenHold)
  })

  function cancelHold() { stopHold(false) }
  function cancelHiddenHold() { if (document.hidden) stopHold(false) }

  async function startSensor() {
    try {
      clearManual()
      clearGenerated()
      setEventText('')
      await session?.start()
    } catch (error) { setSensorStatus(t(`Sensor failed: ${String(error)}`, `センサーを開始できません: ${String(error)}`)) }
  }

  async function loadRecording(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (!file) return
    try {
      await session?.load(file)
      clearManual()
      clearGenerated()
      setEventText('')
    } catch (error) { setSensorStatus(t(`Load failed: ${String(error)}`, `読み込みに失敗しました: ${String(error)}`)) }
  }

  function replay() {
    try { session?.replay() } catch (error) { setSensorStatus(t(`Replay failed: ${String(error)}`, `再生に失敗しました: ${String(error)}`)) }
  }

  async function calibrate() {
    try {
      const calibration = await session?.calibrate()
      if (!calibration) return
      setStrongAt(Math.round(calibration.on * 20) / 10)
      setApiStatus(t(`Calibrated ${calibration.source}: threshold ${calibration.on.toFixed(2)} m/s². Record vibration next.`, `校正しました (${calibration.source})。しきい値は ${calibration.on.toFixed(2)} m/s² です。次に振動を記録してください。`))
      setEventText('')
    } catch (error) { setApiStatus(t(`Calibration failed: ${String(error)}`, `校正に失敗しました: ${String(error)}`)) }
  }

  function addManual(strong: boolean) {
    if (manualEvents.length >= 1000) return
    session?.stop()
    const end = manualNextT + (strong ? 300 : 100)
    manualEvents.push({ start_t: manualNextT, end_t: end, peak: strong ? 4 : 1 })
    manualNextT = end + 100
    setManualText(t(`${manualEvents.length} demo pulse(s): `, `試用の振動: ${manualEvents.length}回 `) + manualEvents.map(e => e.peak === 4 ? 'S' : 'W').join(''))
    clearGenerated()
  }

  async function detectRecording() {
    if (!session) throw new Error('Sensor is not ready')
    const events = await session.detect()
    setEventText(events.length
      ? events.map((event, i) => `#${i + 1} ${event.start_t}–${event.end_t} ms, peak ${event.peak.toFixed(2)} m/s²`).join('\n')
      : t('No vibration events detected', '振動を検出できませんでした'))
    return events
  }

  async function detect() {
    try {
      const events = await detectRecording()
      setApiStatus(t(`Detected ${events.length} event(s)`, `${events.length}件の振動を検出しました`))
    } catch (error) { setApiStatus(t(`Detection failed: ${String(error)}`, `検出に失敗しました: ${String(error)}`)) }
  }

  async function generate() {
    try {
      if (mode() === 'haptic') {
        if (!selectedCharacters.length) throw new Error(t('Hold and release to choose a character first', 'ボタンを押して離し、文字を選んでください'))
        const result = await postJson('/api/haptic/generate', { indices: selectedCharacters, target: target() }) as Generated
        showGenerated(result)
        setApiStatus(t(`Processed ${result.event_count} selected character(s)`, `${result.event_count}文字を処理しました`))
        return
      }
      const threshold = manualEvents.length ? 3 : strongAt()
      if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1000) throw new Error(t('Enter a strong pulse threshold from 0.1 to 1000', '強い振動のしきい値は0.1から1000の範囲で入力してください'))
      setApiStatus(t('Processing vibrations…', '振動を処理中…'))
      const events = manualEvents.length ? manualEvents : await detectRecording()
      if (!events.length) throw new Error(t('No vibration events detected', '振動を検出できませんでした'))
      const result = await postJson('/api/generate', { mode: mode(), target: target(), events, strong_at: threshold }) as Generated
      showGenerated(result)
      setApiStatus(t(`Processed ${result.event_count} pulse(s) in ${modeNames[mode()]} mode`, `${jaModeNames[mode()]}で ${result.event_count}件の振動を処理しました`))
    } catch (error) { setApiStatus(t(`Generation failed: ${String(error)}`, `生成に失敗しました: ${String(error)}`)) }
  }

  async function copySource() {
    if (!source()) { setApiStatus(t('No source to copy', 'コピーできるコードがありません')); return }
    try { await navigator.clipboard.writeText(source()); setApiStatus(t('Copied source', 'コードをコピーしました')) }
    catch (error) { setApiStatus(t(`Copy failed: ${String(error)}`, `コピーに失敗しました: ${String(error)}`)) }
  }

  async function copyRecording() {
    try { await navigator.clipboard.writeText(session!.json()); setSensorStatus(t('Copied recording as JSON', '記録をJSONとしてコピーしました')) }
    catch (error) { setSensorStatus(t(`Copy failed: ${String(error)}`, `コピーに失敗しました: ${String(error)}`)) }
  }

  function downloadRecording() {
    try { downloadText(session!.json(), 'vibration-recording.json', 'application/json') }
    catch (error) { setSensorStatus(t(`Download failed: ${String(error)}`, `ダウンロードに失敗しました: ${String(error)}`)) }
  }

  async function sendBatch() {
    try {
      const result = await session?.sendBatch()
      if (result) setApiStatus(t(`Raku accepted ${result.accepted} samples`, `Rakuが${result.accepted}サンプルを受信しました`))
    } catch (error) { setApiStatus(t(`API failed: ${String(error)}`, `APIへの送信に失敗しました: ${String(error)}`)) }
  }

  return (
    <section className="panel">
      <header>
        <h1>Vibration Coding</h1>
        <p className="tagline">Stop vibe coding. Start vibration coding.</p>
        <p>{t('Move your phone. Generate Perl 5 or Raku source.', 'スマートフォンを動かして Perl 5 または Raku のコードを作ります。')}</p>
        <nav aria-label="Language"><a href="/">English</a> · <a href="/ja">日本語</a></nav>
      </header>
      <section className="step">
        <h2>{copy().chooseMode}</h2>
        <label>{t('Output language', '生成する言語')} <select id="target" value={target()} onChange={(event: Event) => {
          setTarget((event.target as HTMLSelectElement).value as Target)
          clearGenerated()
          if (mode() === 'haptic' && selectedCharacters.length) void refreshHapticSource()
        }}>
          <option value="perl5">Perl 5</option>
          <option value="raku">Raku</option>
        </select></label>
        <label>{copy().inputMode} <select id="mode" value={mode()} onChange={(event: Event) => {
          stopHold(false)
          hapticRequest++
          const nextMode = (event.target as HTMLSelectElement).value as Mode
          setMode(nextMode)
          setModeGuide(props.initialLanguage === 'ja' ? jaGuides[nextMode] : guides[nextMode])
          clearGenerated()
          setApiStatus('')
        }}>
          <option value="brainfuck">{t('Brainf**k', jaModeNames.brainfuck)}</option>
          <option value="token">{t('Token Mode', jaModeNames.token)}</option>
          <option value="morse">{t('Morse Mode', jaModeNames.morse)}</option>
          <option value="haptic">{copy().holdMode}</option>
        </select></label>
        <pre aria-label={copy().patternGuide}>{modeGuide()}</pre>
        <figure className={`motion-example motion-example-${mode()}`}>
          <div className="motion-example-scene" aria-hidden="true">
            <span className="motion-example-arrow">↔</span>
            <div className="motion-example-phone">
              {mode() === 'haptic' ? <span className="motion-example-letters"><span>a</span><span>b</span><span>c</span></span> : <span>↔</span>}
            </div>
            {mode() === 'haptic' && <span className="motion-example-finger">●</span>}
          </div>
          <div className="motion-example-beats" aria-hidden="true">
            {mode() === 'brainfuck' && <><span className="weak">W</span><span className="strong">S</span><span className="weak">W</span><span className="motion-example-result">→ +</span></>}
            {mode() === 'token' && <><span className="weak">W</span><span className="weak">W</span><span className="weak">W</span><span className="motion-example-result">→ say</span></>}
            {mode() === 'morse' && <><span className="short">·</span><span className="long">−</span><span className="motion-example-result">→ a</span></>}
            {mode() === 'haptic' && <><span>a</span><span>b</span><span>c</span><span className="motion-example-result">→ {t('release', '離して確定')}</span></>}
          </div>
          <figcaption>{mode() === 'brainfuck'
            ? t('Shake gently, firmly, then gently: WSW selects +. Each group of three shakes selects one instruction.', '弱く→強く→弱く振ると +。3回の振動で1命令を選びます。')
            : mode() === 'token'
              ? t('Shake gently three times: WWW selects say. The next three shakes select the next token.', '弱く3回振ると say。次の3回で次のトークンを選びます。')
              : mode() === 'morse'
                ? t('Shake briefly, then longer; pause at least 500 ms to finish the letter a (·−).', '短く1回、長く1回振り、500 ms以上休むと a（·−）になります。')
                : t('Hold the button while the letters change and the phone vibrates. Release when your letter appears.', 'ボタンを押したまま候補の文字を見て、入力したい文字が出たら離します。押している間は端末が振動します。')}</figcaption>
        </figure>
      </section>
      <section className="step" hidden={mode() === 'haptic'}>
        <h2>{copy().inputVibrations}</h2>
        <button type="button" onClick={() => setGuide(!guide())}>{copy().sensorGuide}</button>
        {guide() && <p>{copy().sensorHelp}</p>}
        <div className="controls">
          <button type="button" onClick={startSensor}>{copy().startSensor}</button>
          <button type="button" onClick={() => session?.stop()}>{copy().stop}</button>
          <button type="button" onClick={calibrate}>{copy().calibrate}</button>
          <label>{copy().load} <input id="recording" type="file" accept="application/json,.json" onChange={loadRecording} /></label>
          <button type="button" onClick={replay}>{copy().replay}</button>
        </div>
        <p role="status">{sensorStatus()}</p>
        <canvas ref={(element: HTMLElement) => { canvas = element as HTMLCanvasElement }} width="720" height="240" aria-label={copy().waveform} role="img" />
        <p>{count()}</p>
        <h3>{copy().demo}</h3>
        <div className="controls">
          <button type="button" onClick={() => addManual(false)}>{copy().weak}</button>
          <button type="button" onClick={() => addManual(true)}>{copy().strong}</button>
          <button type="button" onClick={() => { manualNextT += 500 }}>{copy().letterGap}</button>
          <button type="button" onClick={() => { manualNextT += 1200 }}>{copy().spaceGap}</button>
          <button type="button" onClick={() => { clearManual(); clearGenerated() }}>{copy().clearPulses}</button>
        </div>
        <p>{manualText()}</p>
      </section>
      <section className="step" hidden={mode() !== 'haptic'}>
        <h2>{copy().holdHeading}</h2>
        <p>{copy().holdHelp}</p>
        <label>{copy().speed} <input id="cycle-ms" type="number" min="80" max="1000" step="20" value={cycleMs()} onInput={(event: Event) => setCycleMs(Number((event.target as HTMLInputElement).value))} /> ms</label>
        <p className="candidate" aria-live="off">{candidate()}</p>
        <button type="button" className="hold" onPointerDown={startHold} onPointerUp={() => stopHold(true)} onPointerCancel={() => stopHold(false)}>{copy().hold}</button>
        <p role="status">{hapticStatus()}</p>
        <p>{selectionCount()}</p>
        <button type="button" onClick={() => {
          stopHold(false)
          selectedCharacters.length = 0
          hapticRequest++
          clearGenerated()
          setSelectionCount(t('0 characters selected', '選択した文字: 0字'))
          setHapticStatus(t('Ready', '準備できました'))
        }}>{copy().clearCharacters}</button>
      </section>
      <section className="step">
        <h2>{t('3. Generate code', '3. コードを作る')}</h2>
        {mode() !== 'haptic' && <label>{copy().threshold} <input id="strong-threshold" type="number" min="0.1" step="0.1" value={strongAt()} onInput={(event: Event) => setStrongAt(Number((event.target as HTMLInputElement).value))} /> m/s²</label>}
        <div className="controls">
          <button type="button" onClick={generate}>{t('Generate source', 'コードを生成')}</button>
          <button type="button" onClick={copySource}>{t('Copy source', 'コードをコピー')}</button>
          <button type="button" onClick={() => source() ? downloadText(source(), `vibration-coding.${target() === 'raku' ? 'raku' : 'pl'}`, 'text/plain') : setApiStatus(t('No source to download', 'ダウンロードできるコードがありません'))}>{t('Download source', 'コードをダウンロード')}</button>
          <button type="button" disabled={!complete() || running()} onClick={runSource}>{copy().runPerl}</button>
          {running() && <button type="button" onClick={stopRun}>{copy().stopPerl}</button>}
        </div>
        <p role="status">{apiStatus()}</p>
        <p role="status" id="generated-status">{generatedStatus()}</p>
        <p>{copy().pattern}</p>
        <pre>{notation()}</pre>
        <p>{target() === 'raku' ? 'Raku source' : 'Perl 5 source'}</p>
        <pre aria-label={target() === 'raku' ? 'Raku source' : 'Perl 5 source'} id="generated-source">{source() || t('(No complete source yet)', '完成したコードはまだありません')}</pre>
        <p role="status" id="run-status">{runStatus()}</p>
        <p>{copy().runOutput}</p>
        <pre aria-label={copy().runOutput} id="run-output">{runOutput()}</pre>
      </section>
      <details>
        <summary>{copy().tools}</summary>
        <p>{copy().toolsHelp}</p>
        <div className="controls">
          <button type="button" onClick={copyRecording}>{copy().copyJson}</button>
          <button type="button" onClick={downloadRecording}>{copy().downloadJson}</button>
          <button type="button" onClick={sendBatch}>{t('Send batch to Raku', 'Rakuへまとめて送信')}</button>
          <button type="button" onClick={detect}>{copy().detect}</button>
        </div>
        <pre aria-label={copy().events}>{eventText()}</pre>
      </details>
    </section>
  )
}
