'use client'

import { createSignal, onMount, onCleanup } from '@barefootjs/client'
import { SensorSession, downloadText, type Recording, type VibrationEvent } from '../frontend/sensor'
import { createPerlWorker, createRakuWorker } from '../frontend/runner'
import { callCore } from '../frontend/core'

type Mode = 'brainfuck' | 'token' | 'morse' | 'haptic' | 'shake-select' | 'waveform'
type Target = 'perl5' | 'raku'
type Generated = { notation: string; source: string; status: string; message: string; event_count: number; sample_count?: number }
type GuideStep = 'idle' | 'quiet' | 'weak-ready' | 'weak' | 'strong-ready' | 'strong' | 'ready'
const modeNames: Record<Mode, string> = { brainfuck: 'Brainf**k', token: 'Token', morse: 'Morse', haptic: 'Hold to select', 'shake-select': 'Shake to select', waveform: 'Waveform' }
const jaModeNames: Record<Mode, string> = { brainfuck: 'Brainf**k モード', token: 'トークンモード', morse: 'モールス信号モード', haptic: 'バイブレーション耐久入力モード', 'shake-select': '振って文字を選ぶモード', waveform: '波形モード' }

const guides: Record<Mode, string> = {
  brainfuck: 'Three pulses per instruction (W = weak, S = strong):\nWWW >    WWS <    WSW +    WSS -\nSWW .    SWS ,    SSW [    SSS ]\nExample: WSW SWW gives +.',
  token: 'Three pulses per token:\nWWW say    WWS "Hello, world!"    WSW ;    WSS newline\nSWW my     SWS $x                   SSW =    SSS 42\nExample: WWW WWS WSW gives say "Hello, world!";',
  morse: 'Short pulse (<200 ms) = dot; long pulse = dash. Gap ≥500 ms ends a letter; ≥1200 ms adds a space.\nStandard letters, digits and punctuation; custom: ...-..- $  ..--.- _  ..--..-- {  ..--..-. }\n.-.- newline  -.-.- toggle letter case  ........ delete last character.',
  haptic: 'Hold the button while characters cycle. Release to choose the visible character. Space, newline and delete are in the cycle. This mode uses phone vibration as feedback, and works visually when vibration is unavailable.',
  'shake-select': 'Complete sensor setup, then start the sensor and shake continuously. Characters cycle while you shake; stronger motion cycles faster. Hold still for 400 ms to select the visible character. Shake again to choose another.',
  waveform: 'Record continuous motion or load a JSON recording. Every 100 ms, acceleration changes select a code snippet: still, tap, shake, or burst. A pattern repeated at least three times becomes a loop. No calibration is needed.',
}
const jaGuides: Record<Mode, string> = {
  brainfuck: '3回の振動で1命令を入力します（W = 弱、S = 強）。\nWWW >    WWS <    WSW +    WSS -\nSWW .    SWS ,    SSW [    SSS ]\n例: WSW SWW で +. を入力します。',
  token: '3回の振動で1トークンを入力します。\nWWW say    WWS "Hello, world!"    WSW ;    WSS 改行\nSWW my     SWS $x                   SSW =    SSS 42\n例: WWW WWS WSW で say "Hello, world!"; を入力します。',
  morse: '短い振動（200 ms未満）= 点、長い振動 = 線。500 ms以上の間隔で文字を区切り、1200 ms以上で空白を追加します。\n標準の英数字と記号に加え、独自の符号を使います: ...-..- $  ..--.- _  ..--..-- {  ..--..-. }\n.-.- 改行  -.-.- 大文字・小文字の切り替え  ........ 最後の文字を削除',
  haptic: 'ボタンを押している間は候補の文字が順に変わり、離すと表示中の文字を選べます。空白・改行・削除も候補に含まれます。対応する端末では押している間に振動します。',
  'shake-select': '基準値を設定してセンサーを開始してください。振っている間は候補の文字が切り替わり、強く振るほど速くなります。振るのをやめて約400 ms静止すると表示中の文字が確定し、再び振れば次の文字を選べます。',
  waveform: '端末を続けて動かして記録するか、JSON記録を読み込んでください。100 msごとの加速度の変化に応じて、静止・軽い動き・振動・強い振動を表すコード片を選びます。同じ並びが3回以上続くとループにします。基準値の設定は不要です。',
}

export function SensorPanel(props: { initialLanguage?: 'en' | 'ja' }) {
  const japanese = props.initialLanguage === 'ja'
  const t = (english: string, japaneseText: string) => japanese ? japaneseText : english
  const [copy] = createSignal(props.initialLanguage === 'ja' ? {
    intro: 'スマートフォンを動かして Perl 5 または Raku のコードを作ります。', chooseMode: '1. モードを選ぶ', inputMode: '入力モード', holdMode: 'バイブレーション耐久入力モード', patternGuide: '振動パターンの説明', inputVibrations: '2. 振動を入力する', sensorGuide: 'センサーの使い方', sensorHelp: 'まず端末を動かさずに記録し、停止して校正します。次に振動を記録して停止します。PCでは保存したJSONの読み込みや試用ボタンを使えます。', startSensor: 'センサーを開始', stop: '停止', calibrate: '静止時の記録で校正', load: '記録を読み込む', replay: '再生', waveform: '加速度の波形', demo: '試用の振動', weak: '弱い・短い振動を追加', strong: '強い・長い振動を追加', letterGap: '文字の区切り', spaceGap: '空白の区切り', clearPulses: '振動を消去', holdHeading: '2. バイブレーション耐久入力モード', holdHelp: 'ボタンを押している間は候補の文字が変わり、離すと表示中の文字を追加できます。対応する端末では押している間に振動します。', speed: '文字の切り替え間隔', hold: '押して文字を選ぶ', clearCharacters: '文字を消去', generateHeading: '3. Perlコードを作る', threshold: '強い振動のしきい値', generate: 'Perlコードを生成', copyPerl: 'Perlコードをコピー', downloadPerl: 'Perlコードをダウンロード', runPerl: 'この端末で実行', stopPerl: '実行を停止', runOutput: '実行結果', noOutput: '出力はありません', pattern: '検出したパターン', source: 'Perl 5 のコード', noSource: '完成したPerlコードはまだありません', tools: '記録と検出のツール', toolsHelp: '記録と解析はこの端末内で行います。センサーデータはサーバーへ送信しません。', copyJson: 'JSONをコピー', downloadJson: 'JSONをダウンロード', send: 'Perlへまとめて送信', detect: '振動を検出', events: '検出した振動イベント', jaLink: '日本語', enLink: 'English',
  } : {
    intro: 'Move your phone. Generate Perl 5 or Raku source.', chooseMode: '1. Choose a mode', inputMode: 'Input mode', holdMode: 'Hold to choose a character', patternGuide: 'Vibration pattern guide', inputVibrations: '2. Input vibrations', sensorGuide: 'Sensor guide', sensorHelp: 'Record while still, stop and calibrate, then record the vibration pattern and stop. On a PC, load a saved JSON recording or use the demo pulse buttons.', startSensor: 'Start sensor', stop: 'Stop', calibrate: 'Calibrate quiet recording', load: 'Load recording', replay: 'Replay', waveform: 'Acceleration waveform', demo: 'Demo pulses', weak: 'Add weak / short', strong: 'Add strong / long', letterGap: 'Letter gap', spaceGap: 'Space gap', clearPulses: 'Clear pulses', holdHeading: '2. Hold to choose a character', holdHelp: 'Hold the button while characters cycle. Release to add the visible character. The phone vibrates while held when supported.', speed: 'Character speed', hold: 'Hold to choose', clearCharacters: 'Clear characters', generateHeading: '3. Generate Perl', threshold: 'Strong pulse starts at', generate: 'Generate Perl source', copyPerl: 'Copy Perl', downloadPerl: 'Download Perl', runPerl: 'Run on this device', stopPerl: 'Stop run', runOutput: 'Program output', noOutput: 'No output', pattern: 'Detected pattern', source: 'Perl 5 source', noSource: '(No complete Perl source yet)', tools: 'Recording and detection tools', toolsHelp: 'Recording and processing stay on this device. Sensor samples are not sent to a server.', copyJson: 'Copy JSON', downloadJson: 'Download JSON', send: 'Send batch to Perl', detect: 'Detect vibrations', events: 'Detected vibration events', jaLink: '日本語', enLink: 'English',
  })
  const [guide, setGuide] = createSignal(false)
  const [mode, setMode] = createSignal<Mode>('brainfuck')
  const [target, setTarget] = createSignal<Target>('perl5')
  const [modeGuide, setModeGuide] = createSignal(props.initialLanguage === 'ja' ? '3回の振動で1命令を入力します（W = 弱、S = 強）。\nWWW >    WWS <    WSW +    WSS -\nSWW .    SWS ,    SSW [    SSS ]\n例: WSW SWW で +. を入力します。' : 'Three pulses per instruction (W = weak, S = strong):\nWWW >    WWS <    WSW +    WSS -\nSWW .    SWS ,    SSW [    SSS ]\nExample: WSW SWW gives +.')
  const [sensorStatus, setSensorStatus] = createSignal(props.initialLanguage === 'ja' ? 'センサー停止中' : 'Sensor stopped')
  const [liveLevel, setLiveLevel] = createSignal<'off' | 'quiet' | 'weak' | 'strong'>('off')
  const [livePeak, setLivePeak] = createSignal(0)
  const [count, setCount] = createSignal(props.initialLanguage === 'ja' ? '0 サンプル' : '0 samples')
  const [apiStatus, setApiStatus] = createSignal('')
  const [eventText, setEventText] = createSignal('')
  const [enteredCount, setEnteredCount] = createSignal(0)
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
  const [shakeSpeedDisplay, setShakeSpeedDisplay] = createSignal(400)
  const [cycleMs, setCycleMs] = createSignal(160)
  const [guideStep, setGuideStep] = createSignal<GuideStep>('idle')
  const [guideStatus, setGuideStatus] = createSignal(props.initialLanguage === 'ja'
    ? '最初に静止・弱い振動・強い振動を順に記録してください。'
    : 'Record stillness, one weak shake, and one strong shake before using sensor input.')

  let canvas: HTMLCanvasElement
  let session: SensorSession | undefined
  let weakRecording: Recording | undefined
  const accumulatedEvents: VibrationEvent[] = []
  let processedRecording: Recording | undefined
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
  let shakeTimer = 0
  let quietTimer = 0
  let shakeSelecting = false
  let shakeSpeedMs = 400
  let shakeLastAdvance = 0
  let shakeLastMotion = 0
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
    setNotation(japanese && mode() === 'waveform'
      ? result.notation.replace(/\(repeat (\d+) bins x (\d+)\)/, '($1区間の並びを$2回繰り返し)')
      : result.notation)
    let message = japanese ? result.message.replace('Source syntax is not checked', '構文は確認していません').replace('No motion in recording', '記録に動きがありません').replace(/(\d+) pending bit\(s\)/, '$1個の振動が入力途中です') : result.message
    if (mode() === 'token' && result.status === 'incomplete' && result.notation === 'say') {
      message = t('say selected. Add WWS for the string, then WSW for the semicolon.', 'say を選びました。続けて WWS で文字列、WSW でセミコロンを入力してください。')
    }
    setGeneratedStatus(`${japanese ? (result.status === 'complete' ? '入力完了' : '入力途中') : result.status.toUpperCase()}${message ? ` — ${message}` : ''}`)
  }

  function clearManual() {
    manualEvents.length = 0
    manualNextT = 0
    setManualText(t('0 demo pulses', '試用の振動: 0回'))
  }

  function clearInput() {
    session?.stop()
    clearManual()
    accumulatedEvents.length = 0
    try { processedRecording = session?.recordingData() }
    catch { processedRecording = undefined }
    setEnteredCount(0)
    setEventText('')
    clearCharacters()
  }

  function clearCharacters() {
    stopHold(false)
    stopShakeSelection()
    selectedCharacters.length = 0
    hapticRequest++
    setSelectionCount(t('0 characters selected', '選択した文字: 0字'))
    setHapticStatus(t('Ready', '準備できました'))
    clearGenerated()
  }

  function showCandidate() {
    const char = hapticCandidates[candidateIndex]
    setCandidate(char === ' ' ? t('␠ Space', '␠ 空白') : char === '\n' ? t('↵ Newline', '↵ 改行') : char === 'DEL' ? t('⌫ Delete', '⌫ 削除') : char ?? '…')
  }

  function stopShakeSelection() {
    clearInterval(shakeTimer)
    clearTimeout(quietTimer)
    shakeTimer = 0
    quietTimer = 0
    shakeSelecting = false
  }

  function commitShakeSelection() {
    if (!shakeSelecting || mode() !== 'shake-select') return
    stopShakeSelection()
    selectedCharacters.push(candidateIndex)
    setSelectionCount(t(`${selectedCharacters.length} character(s) selected`, `選択した文字: ${selectedCharacters.length}字`))
    setHapticStatus(t(`Selected ${candidate()}`, `${candidate()} を選択しました`))
    void refreshHapticSource()
  }

  function handleFeedback(level: 'off' | 'quiet' | 'weak' | 'strong', peak: number) {
    setLiveLevel(level)
    setLivePeak(peak)
    if (mode() !== 'shake-select') return
    if (level === 'off') { stopShakeSelection(); return }
    if (!hapticCandidates.length) return
    if (level === 'quiet') {
      if (shakeSelecting && !quietTimer) {
        clearInterval(shakeTimer)
        shakeTimer = 0
        quietTimer = window.setTimeout(() => {
          quietTimer = 0
          if (liveLevel() === 'quiet') commitShakeSelection()
        }, 400)
      }
      return
    }
    clearTimeout(quietTimer)
    quietTimer = 0
    if (selectedCharacters.length >= 1000) { stopShakeSelection(); setHapticStatus(t('1000 character limit reached', '1000文字の上限に達しました')); return }
    shakeLastMotion = performance.now()
    shakeSpeedMs = Math.max(100, Math.round(500 - 200 * Math.min(2, peak / strongAt())))
    setShakeSpeedDisplay(shakeSpeedMs)
    if (!shakeSelecting) {
      shakeSelecting = true
      candidateIndex = 0
      showCandidate()
      setHapticStatus(t('Shaking; hold still to select', '振動中です。止めると文字が確定します'))
    }
    if (!shakeTimer) {
      shakeLastAdvance = performance.now()
      shakeTimer = window.setInterval(() => {
        if (performance.now() - shakeLastMotion > 500) { commitShakeSelection(); return }
        if (performance.now() - shakeLastAdvance < shakeSpeedMs) return
        candidateIndex = (candidateIndex + 1) % hapticCandidates.length
        shakeLastAdvance = performance.now()
        showCandidate()
      }, 30)
    }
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
      const result = await callCore('haptic-generate', { indices: selectedCharacters, target: target() }) as Generated
      if (request === hapticRequest && (mode() === 'haptic' || mode() === 'shake-select')) showGenerated(result)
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
      count: value => setCount(japanese ? value.replace(/(\d+) samples loaded/, '$1サンプルを読み込みました')
        .replace(/(\d+) samples \(latest (\d+) retained\)/, '$1サンプル（最新$2件を保持）')
        .replace('samples', 'サンプル') : value),
      feedback: handleFeedback,
    })
    const savedThreshold = session.restoreCalibration()
    if (savedThreshold !== null) {
      setStrongAt(savedThreshold)
      setGuideStep('ready')
      setGuideStatus(t('Saved calibration loaded. You can record vibrations.', '保存した基準値を読み込みました。振動を記録できます。'))
    }
    void callCore('candidates').then(value => {
      const result = value as { candidates: string[] }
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
    stopShakeSelection()
    stopHold(false)
    stopRun()
    window.removeEventListener('blur', cancelHold)
    document.removeEventListener('visibilitychange', cancelHiddenHold)
  })

  function cancelHold() { stopHold(false) }
  function cancelHiddenHold() { if (document.hidden) stopHold(false) }

  function guideActionLabel() {
    const step = guideStep()
    return step === 'quiet' ? t('Stop still recording', '静止記録を止める')
      : step === 'weak-ready' ? t('Record one weak shake', '弱い振動を1回記録する')
      : step === 'weak' ? t('Stop weak recording', '弱い振動の記録を止める')
      : step === 'strong-ready' ? t('Record one strong shake', '強い振動を1回記録する')
      : step === 'strong' ? t('Stop strong recording and set thresholds', '強い振動の記録を止めて基準値を設定')
      : t('Start calibration guide', '基準値の設定を始める')
  }

  async function advanceGuide() {
    if (!session) return
    try {
      const step = guideStep()
      if (step === 'idle') {
        clearInput()
        weakRecording = undefined
        await session.start()
        setGuideStep('quiet')
        setGuideStatus(t('Keep the phone still for at least 30 samples, then press Stop still recording.', '端末を動かさず、30サンプル以上記録したら「静止記録を止める」を押してください。'))
      } else if (step === 'quiet') {
        session.stop()
        await session.calibrate()
        setGuideStep('weak-ready')
        setGuideStatus(t('Press the button, shake once gently, then stop recording.', 'ボタンを押してから端末を弱く1回振り、記録を止めてください。'))
      } else if (step === 'weak-ready') {
        await session.start()
        setGuideStep('weak')
        setGuideStatus(t('Shake once gently, then press Stop weak recording.', '端末を弱く1回振り、「弱い振動の記録を止める」を押してください。'))
      } else if (step === 'weak') {
        session.stop()
        weakRecording = session.recordingData()
        if (weakRecording.samples.length < 5) throw new Error('Record at least 5 samples for the weak shake')
        setGuideStep('strong-ready')
        setGuideStatus(t('Press the button, shake once firmly, then stop recording.', 'ボタンを押してから端末を強く1回振り、記録を止めてください。'))
      } else if (step === 'strong-ready') {
        await session.start()
        setGuideStep('strong')
        setGuideStatus(t('Shake once firmly, then press Stop strong recording.', '端末を強く1回振り、「強い振動の記録を止めて基準値を設定」を押してください。'))
      } else if (step === 'strong') {
        session.stop()
        if (!weakRecording) throw new Error('Weak recording is missing')
        const result = await session.calibrateStrength(weakRecording)
        setStrongAt(Math.round(result.strong_at * 100) / 100)
        const saved = session.saveCalibration(result.strong_at)
        processedRecording = session.recordingData()
        setGuideStep('ready')
        setGuideStatus(t(
          `Ready. Weak peak ${result.weak_peak.toFixed(2)}, strong peak ${result.strong_peak.toFixed(2)}, boundary ${result.strong_at.toFixed(2)} m/s².${saved ? ' Saved on this device.' : ' Could not save on this device.'}`,
          `設定完了。弱い振動 ${result.weak_peak.toFixed(2)}、強い振動 ${result.strong_peak.toFixed(2)}、強弱の境界 ${result.strong_at.toFixed(2)} m/s²。${saved ? 'この端末に保存しました。' : 'この端末に保存できませんでした。'}`,
        ))
      }
    } catch (error) {
      session.stop()
      setGuideStep('idle')
      const detail = String(error).replace(/^Error: /, '')
      const translated = detail.replace('Calibration needs at least 30 quiet samples', '静止した状態で30サンプル以上記録してください')
        .replace('Weak motion is too close to background noise', '弱い振動が周囲の揺れと区別できません。もう一度設定してください')
        .replace('Strong motion must be clearly stronger than weak motion', '強い振動を弱い振動よりはっきり強くしてください')
        .replace('Invalid weak or strong recording', '弱い振動と強い振動を同じ加速度の種類で記録してください')
        .replace('Record at least 5 samples for the weak shake', '弱い振動を5サンプル以上記録してください')
      setGuideStatus(t(`Calibration failed: ${detail}. Start the guide again.`, `基準値を設定できませんでした: ${translated}。最初からやり直してください。`))
    }
  }

  function resetGuide() {
    if (!session) return
    const removed = session.resetCalibration()
    weakRecording = undefined
    setGuideStep('idle')
    setStrongAt(3)
    clearInput()
    setGuideStatus(t(removed ? 'Calibration reset. Start the guide again.' : 'Calibration reset in memory, but local storage could not be cleared.',
      removed ? '基準値をリセットしました。最初から設定してください。' : '基準値をリセットしましたが、端末の保存値を消去できませんでした。'))
  }

  async function startSensor() {
    try {
      session?.stop()
      await appendRecording()
      if (guideStep() !== 'ready') setGuideStep('idle')
      clearManual()
      if (mode() !== 'shake-select') clearGenerated()
      await session?.start(guideStep() === 'ready' && mode() !== 'waveform' ? strongAt() : undefined)
    } catch (error) { setSensorStatus(t(`Sensor failed: ${String(error)}`, `センサーを開始できません: ${String(error)}`)) }
  }

  async function loadRecording(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (!file) return
    try {
      session?.stop()
      await appendRecording()
      if (guideStep() !== 'ready') setGuideStep('idle')
      await session?.load(file)
      clearManual()
      clearGenerated()
    } catch (error) { setSensorStatus(t(`Load failed: ${String(error)}`, `読み込みに失敗しました: ${String(error)}`)) }
    finally { (event.target as HTMLInputElement).value = '' }
  }

  function replay() {
    try { session?.replay() } catch (error) { setSensorStatus(t(`Replay failed: ${String(error)}`, `再生に失敗しました: ${String(error)}`)) }
  }

  function addManual(strong: boolean) {
    if (manualEvents.length >= 1000) return
    session?.stop()
    if (!manualEvents.length && accumulatedEvents.length) {
      accumulatedEvents.length = 0
      setEnteredCount(0)
      try { processedRecording = session?.recordingData() }
      catch { processedRecording = undefined }
    }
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

  async function appendRecording() {
    if (!session || guideStep() !== 'ready' || mode() === 'waveform' || mode() === 'haptic' || mode() === 'shake-select') return
    let recording: Recording
    try { recording = session.recordingData() }
    catch { return }
    if (recording === processedRecording) return
    const fresh = await detectRecording()
    if (accumulatedEvents.length + fresh.length > 1000) throw new Error(t('1000 vibration limit reached', '振動は1000件まで入力できます'))
    const previousEnd = accumulatedEvents.at(-1)?.end_t
    const shift = previousEnd === undefined || !fresh.length ? 0 : previousEnd + 600 - fresh[0].start_t
    accumulatedEvents.push(...fresh.map(event => ({ ...event, start_t: event.start_t + shift, end_t: event.end_t + shift })))
    processedRecording = recording
    setEnteredCount(accumulatedEvents.length)
  }

  async function stopSensor() {
    session?.stop()
    try { await appendRecording() }
    catch (error) { setApiStatus(t(`Detection failed: ${String(error)}`, `検出に失敗しました: ${String(error)}`)) }
  }

  async function detect() {
    try {
      const events = await detectRecording()
      setApiStatus(t(`Detected ${events.length} event(s)`, `${events.length}件の振動を検出しました`))
    } catch (error) { setApiStatus(t(`Detection failed: ${String(error)}`, `検出に失敗しました: ${String(error)}`)) }
  }

  async function generate() {
    try {
      if (mode() === 'haptic' || mode() === 'shake-select') {
        if (!selectedCharacters.length) throw new Error(t('Choose a character first', '先に文字を選んでください'))
        const result = await callCore('haptic-generate', { indices: selectedCharacters, target: target() }) as Generated
        showGenerated(result)
        setApiStatus(t(`Processed ${result.event_count} selected character(s)`, `${result.event_count}文字を処理しました`))
        return
      }
      if (mode() === 'waveform') {
        if (!session) throw new Error('Sensor is not ready')
        setApiStatus(t('Processing waveform…', '波形を処理中…'))
        const result = await callCore('waveform-generate', { target: target(), recording: session.recordingData() }) as Generated
        showGenerated(result)
        setApiStatus(t(`Processed ${result.sample_count} samples`, `${result.sample_count}サンプルを処理しました`))
        return
      }
      if (guideStep() !== 'ready' && !manualEvents.length && !accumulatedEvents.length) throw new Error(t('Complete the calibration guide first', '先に基準値の設定を完了してください'))
      const threshold = manualEvents.length ? 3 : strongAt()
      if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1000) throw new Error(t('Enter a strong pulse threshold from 0.1 to 1000', '強い振動のしきい値は0.1から1000の範囲で入力してください'))
      setApiStatus(t('Processing vibrations…', '振動を処理中…'))
      if (!manualEvents.length) await appendRecording()
      const events = manualEvents.length ? manualEvents : accumulatedEvents
      if (!events.length) throw new Error(t('No vibration events detected', '振動を検出できませんでした'))
      const result = await callCore('generate', { mode: mode(), target: target(), events, strong_at: threshold }) as Generated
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
      if (result) setApiStatus(t(`Raku validated ${result.accepted} samples`, `Rakuで${result.accepted}サンプルを検証しました`))
    } catch (error) { setApiStatus(t(`Validation failed: ${String(error)}`, `検証に失敗しました: ${String(error)}`)) }
  }

  return (
    <section className="panel">
      <header>
        <h1 aria-label="Vibration Coding">Vib<s className="title-cut">e</s><span className="title-ration">ration</span> Coding</h1>
        <p className="tagline">Stop vibe coding. Start vibration coding.</p>
        <p>{t('Move your phone. Generate Perl 5 or Raku source.', 'スマートフォンを動かして Perl 5 または Raku のコードを作ります。')}</p>
        <nav aria-label="Language"><a href="/">English</a> · <a href="/ja">日本語</a></nav>
      </header>
      <section className="step">
        <h2>{t('1. Set up vibration sensing', '1. 振動の基準値を設定')}</h2>
        <p>{t('For Token, Morse, Brainf**k, and shake-to-select modes, record stillness, one weak shake, and one strong shake. The settings are saved on this device. Waveform and hold-to-select modes can skip this step.', 'トークン・モールス信号・Brainf**k・振って文字を選ぶモードでは、静止・弱い振動・強い振動を順に記録します。基準値はこの端末に保存されます。波形モードとバイブレーション耐久入力モードでは不要です。')}</p>
        <p role="status">{guideStatus()}</p>
        <p>{count()}</p>
        <div className="controls">
          <button type="button" hidden={guideStep() === 'ready'} onClick={advanceGuide}>{guideActionLabel()}</button>
          <button type="button" hidden={guideStep() !== 'ready'} onClick={resetGuide}>{t('Reset calibration', '基準値をリセット')}</button>
        </div>
      </section>
      <section className="step">
        <h2>{t('2. Choose a mode', '2. 入力モードを選ぶ')}</h2>
        <label>{t('Output language', '生成する言語')} <select id="target" value={target()} onChange={(event: Event) => {
          setTarget((event.target as HTMLSelectElement).value as Target)
          clearGenerated()
          if ((mode() === 'haptic' || mode() === 'shake-select') && selectedCharacters.length) void refreshHapticSource()
        }}>
          <option value="perl5">Perl 5</option>
          <option value="raku">Raku</option>
        </select></label>
        <label>{copy().inputMode} <select id="mode" value={mode()} onChange={(event: Event) => {
          const nextMode = (event.target as HTMLSelectElement).value as Mode
          setMode(nextMode)
          setModeGuide(props.initialLanguage === 'ja' ? jaGuides[nextMode] : guides[nextMode])
          clearInput()
          setApiStatus('')
        }}>
          <option value="brainfuck">{t('Brainf**k', jaModeNames.brainfuck)}</option>
          <option value="token">{t('Token Mode', jaModeNames.token)}</option>
          <option value="morse">{t('Morse Mode', jaModeNames.morse)}</option>
          <option value="haptic">{copy().holdMode}</option>
          <option value="shake-select">{t('Shake to Select Mode', '振って文字を選ぶモード')}</option>
          <option value="waveform">{t('Waveform Mode', '波形モード')}</option>
        </select></label>
        <pre aria-label={copy().patternGuide}>{modeGuide()}</pre>
        <figure className={`motion-example motion-example-${mode()}`}>
          <div className="motion-example-scene" aria-hidden="true">
            <span className="motion-example-arrow">↔</span>
            <div className="motion-example-phone">
              {mode() === 'haptic' || mode() === 'shake-select' ? <span className="motion-example-letters"><span>a</span><span>b</span><span>c</span></span> : <span>↔</span>}
            </div>
            {mode() === 'haptic' && <span className="motion-example-finger">●</span>}
          </div>
          <div className="motion-example-beats" aria-hidden="true">
            {mode() === 'brainfuck' && <><span className="weak">W</span><span className="strong">S</span><span className="weak">W</span><span className="motion-example-result">→ +</span></>}
            {mode() === 'token' && <><span className="weak">W</span><span className="weak">W</span><span className="weak">W</span><span className="motion-example-result">→ say</span></>}
            {mode() === 'morse' && <><span className="short">·</span><span className="long">−</span><span className="motion-example-result">→ a</span></>}
            {mode() === 'haptic' && <><span>a</span><span>b</span><span>c</span><span className="motion-example-result">→ {t('release', '離して確定')}</span></>}
            {mode() === 'shake-select' && <><span>a</span><span>b</span><span>c</span><span className="motion-example-result">→ {t('hold still', '止めて確定')}</span></>}
            {mode() === 'waveform' && <><span>1</span><span>5</span><span>1</span><span className="motion-example-result">→ tap / shake</span></>}
          </div>
          <figcaption>{mode() === 'brainfuck'
            ? t('Shake gently, firmly, then gently: WSW selects +. Each group of three shakes selects one instruction.', '弱く→強く→弱く振ると +。3回の振動で1命令を選びます。')
            : mode() === 'token'
              ? t('Shake gently three times: WWW selects say. The next three shakes select the next token.', '弱く3回振ると say。次の3回で次のトークンを選びます。')
              : mode() === 'morse'
                ? t('Shake briefly, then longer; pause at least 500 ms to finish the letter a (·−).', '短く1回、長く1回振り、500 ms以上休むと a（·−）になります。')
                : mode() === 'waveform'
                  ? t('Keep moving the phone. Waveform strength selects code snippets; repeated shapes become a loop.', '端末を続けて動かします。波形の強さに応じてコード片を選び、同じ形が続くとループにします。')
                  : mode() === 'shake-select'
                    ? t('Shake to cycle through letters. Stronger shakes cycle faster; hold still to choose.', '振ると候補が変わります。強く振るほど速く切り替わり、静止すると確定します。')
                  : t('Hold the button while the letters change and the phone vibrates. Release when your letter appears.', 'ボタンを押したまま候補の文字を見て、入力したい文字が出たら離します。押している間は端末が振動します。')}</figcaption>
        </figure>
      </section>
      <section className="step" hidden={mode() === 'haptic'}>
        <h2>{t('3. Record input', '3. 入力を記録する')}</h2>
        <button type="button" onClick={() => setGuide(!guide())}>{copy().sensorGuide}</button>
        {guide() && <p>{mode() === 'waveform'
          ? t('Record motion for at least 200 ms, stop, then generate. You can also load and replay a saved JSON recording on a PC.', '200 ms以上動きを記録して停止し、コードを生成してください。PCでは保存したJSON記録を読み込んで再生できます。')
          : mode() === 'shake-select'
            ? t('Start the sensor, shake to cycle, then hold still for 400 ms to select. Repeat without stopping the sensor.', 'センサーを開始し、振って候補を切り替え、約400 ms静止して文字を確定します。センサーを止めずに繰り返せます。')
          : t('After calibration, record a few shakes and stop. You can repeat this to build one program across recordings. On a PC, use the demo buttons.', '基準値を設定したら、振動を記録して停止します。記録を繰り返して一つのプログラムを作れます。PCでは試用ボタンを使えます。')}</p>}
        <div className="controls" hidden={mode() !== 'waveform' && guideStep() !== 'ready'}>
          <button type="button" onClick={startSensor}>{copy().startSensor}</button>
          <button type="button" onClick={stopSensor}>{copy().stop}</button>
          <label hidden={mode() === 'shake-select'}>{copy().load} <input id="recording" type="file" accept="application/json,.json" onChange={loadRecording} /></label>
          <button type="button" hidden={mode() === 'shake-select'} onClick={replay}>{copy().replay}</button>
        </div>
        <p role="status">{sensorStatus()}</p>
        <p hidden={mode() === 'waveform' || mode() === 'shake-select'}>{t(`${enteredCount()} shakes retained across recordings`, `記録をまたいで${enteredCount()}件の振動を保持中`)}</p>
        <p className={`live-strength live-strength-${liveLevel()}`} hidden={mode() === 'waveform' || guideStep() !== 'ready'} aria-live="off">
          <span className="strength-dot" aria-hidden="true" />
          {liveLevel() === 'quiet' ? t('Still', '静止中')
            : liveLevel() === 'weak' ? t('Weak shake', '弱い振動')
            : liveLevel() === 'strong' ? t('Strong shake', '強い振動')
            : t('Start recording to see shake strength', '記録を始めると振動の強さを表示します')}
          {liveLevel() !== 'off' && ` · ${livePeak().toFixed(1)} m/s²`}
        </p>
        <div hidden={mode() !== 'shake-select'}>
          <p className="candidate" aria-live="off">{candidate()}</p>
          <p aria-live="off">{t(`Cycle interval: ${shakeSpeedDisplay()} ms`, `文字の切り替え間隔: ${shakeSpeedDisplay()} ms`)}</p>
          <p role="status">{hapticStatus()}</p>
          <p>{selectionCount()}</p>
          <button type="button" onClick={clearCharacters}>{copy().clearCharacters}</button>
        </div>
        <canvas ref={(element: HTMLElement) => { canvas = element as HTMLCanvasElement }} width="720" height="240" aria-label={copy().waveform} role="img" />
        <p>{count()}</p>
        <h3 hidden={mode() === 'waveform' || mode() === 'shake-select'}>{copy().demo}</h3>
        <div className="controls" hidden={mode() === 'waveform' || mode() === 'shake-select'}>
          <button type="button" onClick={() => addManual(false)}>{copy().weak}</button>
          <button type="button" onClick={() => addManual(true)}>{copy().strong}</button>
          <button type="button" onClick={() => { manualNextT += 500 }}>{copy().letterGap}</button>
          <button type="button" onClick={() => { manualNextT += 1200 }}>{copy().spaceGap}</button>
          <button type="button" onClick={clearInput}>{t('Clear all input', '入力をすべて消去')}</button>
        </div>
        <p hidden={mode() === 'waveform' || mode() === 'shake-select'}>{manualText()}</p>
      </section>
      <section className="step" hidden={mode() !== 'haptic'}>
        <h2>{t('3. Hold to choose characters', '3. バイブレーション耐久入力モード')}</h2>
        <p>{copy().holdHelp}</p>
        <label>{copy().speed} <input id="cycle-ms" type="number" min="80" max="1000" step="20" value={cycleMs()} onInput={(event: Event) => setCycleMs(Number((event.target as HTMLInputElement).value))} /> ms</label>
        <p className="candidate" aria-live="off">{candidate()}</p>
        <button type="button" className="hold" onPointerDown={startHold} onPointerUp={() => stopHold(true)} onPointerCancel={() => stopHold(false)}>{copy().hold}</button>
        <p role="status">{hapticStatus()}</p>
        <p>{selectionCount()}</p>
        <button type="button" onClick={clearCharacters}>{copy().clearCharacters}</button>
      </section>
      <section className="step">
        <h2>{t('4. Generate code', '4. コードを作る')}</h2>
        {mode() !== 'haptic' && mode() !== 'waveform' && mode() !== 'shake-select' && <label>{copy().threshold} <input id="strong-threshold" type="number" min="0.1" step="0.1" value={strongAt()} onInput={(event: Event) => setStrongAt(Number((event.target as HTMLInputElement).value))} /> m/s²</label>}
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
          <button type="button" onClick={sendBatch}>{t('Validate batch in Raku', 'Rakuでバッチを検証')}</button>
          <button type="button" onClick={detect}>{copy().detect}</button>
        </div>
        <pre aria-label={copy().events}>{eventText()}</pre>
      </details>
    </section>
  )
}
