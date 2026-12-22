import { useEffect, useMemo, useRef, useState } from 'react'
import PopupLayer from './PopupLayer'
import Icon from './Icon'
import {
  autoDetectImageCrop,
  containImageCrop,
  fitRect,
  fullImageCrop,
  loadImageCanvas,
  renderImageCrop,
  rotateImageCanvas
} from '../utils/image'

const OUTPUT_SIZE = 1000
const MIN_ZOOM = 40
const MAX_ZOOM = 400
const clampZoom = (zoom) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))

function distanceBetween(points) {
  const [first, second] = points
  return Math.hypot(first.x - second.x, first.y - second.y)
}

function setZoom(state, zoom) {
  const nextZoom = clampZoom(zoom)
  const base = fitRect(state.crop.sourceRect, OUTPUT_SIZE, state.padding / 100)
  const centerX = state.crop.destRect.x + state.crop.destRect.width / 2
  const centerY = state.crop.destRect.y + state.crop.destRect.height / 2
  const width = base.width * nextZoom / 100
  const height = base.height * nextZoom / 100
  return {
    ...state,
    zoom: nextZoom,
    crop: {
      ...state.crop,
      padding: state.padding / 100,
      destRect: { x: centerX - width / 2, y: centerY - height / 2, width, height }
    }
  }
}

function setPadding(state, padding) {
  const nextPadding = Math.min(10, Math.max(0, padding))
  const base = fitRect(state.crop.sourceRect, OUTPUT_SIZE, nextPadding / 100)
  const centerX = state.crop.destRect.x + state.crop.destRect.width / 2
  const centerY = state.crop.destRect.y + state.crop.destRect.height / 2
  const width = base.width * state.zoom / 100
  const height = base.height * state.zoom / 100
  return {
    ...state,
    padding: nextPadding,
    crop: {
      ...state.crop,
      padding: nextPadding / 100,
      destRect: { x: centerX - width / 2, y: centerY - height / 2, width, height }
    }
  }
}

function moveImage(state, dx, dy) {
  return {
    ...state,
    crop: {
      ...state.crop,
      destRect: {
        ...state.crop.destRect,
        x: state.crop.destRect.x + dx,
        y: state.crop.destRect.y + dy
      }
    }
  }
}

export default function ImageCropEditor({
  file,
  initialMode = 'auto',
  initialCrop = null,
  onConfirm,
  onCancel,
  onSetCover,
  isCover = false,
  title = 'ปรับภาพสินค้า',
  inline = false,
  onPrimaryAction,
  primaryActionId
}) {
  const [baseSource, setBaseSource] = useState(null)
  const [workingSource, setWorkingSource] = useState(null)
  const [history, setHistory] = useState([])
  const [historyIndex, setHistoryIndex] = useState(-1)
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const stageRef = useRef(null)
  const inlineHeadingRef = useRef(null)
  const baseCanvasRef = useRef(null)
  const pointers = useRef(new Map())
  const gesture = useRef(null)
  const pinch = useRef(null)

  const current = draft || history[historyIndex] || null
  const currentRef = useRef(current)
  const draftRef = useRef(draft)
  const wheelTimeout = useRef(null)
  currentRef.current = current
  draftRef.current = draft
  const activeRotation = history[historyIndex]?.rotation || 0

  useEffect(() => {
    let active = true
    setBaseSource(null)
    setWorkingSource(null)
    setHistory([])
    setHistoryIndex(-1)
    setDraft(null)
    setError('')
    loadImageCanvas(file).then((loaded) => {
      if (!active) {
        loaded.width = 0
        loaded.height = 0
        return
      }
      baseCanvasRef.current = loaded
      setBaseSource(loaded)
      const padding = 3
      const crop = initialCrop?.sourceRect
        ? initialCrop
        : initialMode === 'fit'
          ? containImageCrop(loaded, padding / 100)
          : initialMode === 'fill'
            ? fullImageCrop(loaded, padding / 100)
            : autoDetectImageCrop(loaded, padding / 100)
      const initial = { crop, padding, zoom: 100, rotation: 0 }
      setHistory([initial])
      setHistoryIndex(0)
    }).catch((loadError) => {
      if (active) setError(loadError.message || 'อ่านรูปไม่สำเร็จ')
    })
    return () => {
      active = false
      if (baseCanvasRef.current) {
        baseCanvasRef.current.width = 0
        baseCanvasRef.current.height = 0
        baseCanvasRef.current = null
      }
    }
  }, [file, initialCrop, initialMode])

  useEffect(() => {
    if (!baseSource) return undefined
    const rotated = activeRotation ? rotateImageCanvas(baseSource, activeRotation) : baseSource
    setWorkingSource(rotated)
    return () => {
      if (rotated !== baseSource) {
        rotated.width = 0
        rotated.height = 0
      }
    }
  }, [baseSource, activeRotation])

  useEffect(() => () => window.clearTimeout(wheelTimeout.current), [])

  useEffect(() => {
    if (inline) inlineHeadingRef.current?.focus({ preventScroll: true })
  }, [inline, file])

  const previewUrl = useMemo(() => {
    if (!workingSource || !current) return ''
    const preview = renderImageCrop(workingSource, current.crop, 500)
    const url = preview.toDataURL('image/jpeg', 0.82)
    preview.width = 0
    preview.height = 0
    return url
  }, [workingSource, current])

  const pushHistory = (next) => {
    setHistory((previous) => [...previous.slice(0, historyIndex + 1), next].slice(-40))
    setHistoryIndex((previous) => Math.min(previous + 1, 39))
    setDraft(null)
  }

  const commitDraft = () => {
    if (draftRef.current) pushHistory(currentRef.current)
  }

  const applyMode = (mode) => {
    if (!workingSource || !current) return
    const padding = mode === 'fill' ? 0 : current.padding
    const crop = mode === 'fit'
      ? containImageCrop(workingSource, padding / 100)
      : mode === 'fill'
        ? fullImageCrop(workingSource, 0)
        : autoDetectImageCrop(workingSource, padding / 100)
    pushHistory({ ...current, crop, padding, zoom: 100 })
  }

  const rotate = () => {
    if (!baseSource || !current) return
    const rotation = (current.rotation + 90) % 360
    const rotated = rotation ? rotateImageCanvas(baseSource, rotation) : baseSource
    const crop = autoDetectImageCrop(rotated, current.padding / 100)
    if (rotated !== baseSource) {
      rotated.width = 0
      rotated.height = 0
    }
    pushHistory({ ...current, rotation, crop, zoom: 100 })
  }

  const reset = () => {
    const original = history[0]
    if (original) pushHistory(original)
  }

  const updateZoom = (zoom) => {
    if (current) setDraft(setZoom(current, zoom))
  }

  const onPointerDown = (event) => {
    if (!workingSource || !current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 1) {
      gesture.current = { point: { x: event.clientX, y: event.clientY }, state: current }
    } else if (pointers.current.size === 2) {
      pinch.current = { distance: distanceBetween([...pointers.current.values()]), state: current }
      gesture.current = null
    }
  }

  const onPointerMove = (event) => {
    if (!pointers.current.has(event.pointerId) || !current) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const points = [...pointers.current.values()]
    const stageSize = stageRef.current?.getBoundingClientRect().width || 1
    if (points.length === 2 && pinch.current) {
      const ratio = distanceBetween(points) / Math.max(1, pinch.current.distance)
      setDraft(setZoom(pinch.current.state, pinch.current.state.zoom * ratio))
    } else if (points.length === 1 && gesture.current) {
      const scale = OUTPUT_SIZE / stageSize
      const dx = (event.clientX - gesture.current.point.x) * scale
      const dy = (event.clientY - gesture.current.point.y) * scale
      setDraft(moveImage(gesture.current.state, dx, dy))
    }
  }

  const onPointerUp = (event) => {
    pointers.current.delete(event.pointerId)
    if (!pointers.current.size) {
      gesture.current = null
      pinch.current = null
      if (draftRef.current) pushHistory(currentRef.current)
    } else {
      const point = [...pointers.current.values()][0]
      gesture.current = { point, state: currentRef.current }
      pinch.current = null
    }
  }

  const onWheel = (event) => {
    if (!current) return
    event.preventDefault()
    setDraft(setZoom(current, current.zoom + (event.deltaY < 0 ? 5 : -5)))
    window.clearTimeout(wheelTimeout.current)
    wheelTimeout.current = window.setTimeout(commitDraft, 140)
  }

  const onStageKeyDown = (event) => {
    if (!current) return
    const moves = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1]
    }
    if (moves[event.key]) {
      event.preventDefault()
      const multiplier = event.shiftKey ? 10 : 1
      pushHistory(moveImage(current, moves[event.key][0] * multiplier, moves[event.key][1] * multiplier))
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      pushHistory(setZoom(current, current.zoom + 5))
    } else if (event.key === '-') {
      event.preventDefault()
      pushHistory(setZoom(current, current.zoom - 5))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      confirm()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
  }

  const confirm = async () => {
    if (!workingSource || !current || busy) return
    setBusy(true)
    setError('')
    const output = renderImageCrop(workingSource, current.crop, OUTPUT_SIZE)
    try {
      await onConfirm(output, current.crop)
    } catch (confirmError) {
      setError(confirmError.message || 'จัดรูปไม่สำเร็จ')
      setBusy(false)
    } finally {
      output.width = 0
      output.height = 0
    }
  }

  const confirmRef = useRef(confirm)
  confirmRef.current = confirm
  useEffect(() => {
    if (!inline || !onPrimaryAction || !primaryActionId) return
    onPrimaryAction(primaryActionId, {
      label: busy ? 'กำลังเตรียมรูป...' : 'ยืนยันรูปนี้',
      disabled: busy || !previewUrl,
      onClick: () => confirmRef.current()
    })
  }, [inline, onPrimaryAction, primaryActionId, busy, previewUrl])

  const setCover = async () => {
    if (!onSetCover || !workingSource || !current) return
    setBusy(true)
    const output = renderImageCrop(workingSource, current.crop, OUTPUT_SIZE)
    try {
      await onSetCover(output)
    } catch (coverError) {
      setError(coverError.message || 'ตั้งภาพหลักไม่สำเร็จ')
    } finally {
      output.width = 0
      output.height = 0
      setBusy(false)
    }
  }

  const editorContent = (
    <div className="image-crop-editor">
        <div
          ref={stageRef}
          className="image-crop-stage"
          tabIndex={0}
          role="application"
          aria-label="กรอบปรับภาพ ใช้ปุ่มลูกศรขยับภาพ ปุ่มบวกและลบปรับซูม Enter ยืนยัน Escape ยกเลิก"
          onKeyDown={onStageKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          {previewUrl && <img src={previewUrl} alt="ตัวอย่างภาพสินค้าที่ปรับแล้ว" width="500" height="500" draggable="false" />}
          <span className="image-crop-guide image-crop-guide--vertical" aria-hidden="true" />
          <span className="image-crop-guide image-crop-guide--horizontal" aria-hidden="true" />
        </div>
        {current?.zoom > 100 && <p className="image-crop-warning" role="status">ซูมเกิน 100% ภาพอาจไม่คมชัดขึ้น</p>}
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="image-crop-actions">
          <button type="button" className="btn btn-secondary" onClick={() => applyMode('auto')} disabled={!workingSource}>ตัดขอบอัตโนมัติ</button>
          <button type="button" className="btn btn-secondary" onClick={() => applyMode('fit')} disabled={!workingSource}>พอดี</button>
          <button type="button" className="btn btn-secondary" onClick={() => applyMode('fill')} disabled={!workingSource}>เต็มกรอบ</button>
          <button type="button" className="btn btn-secondary" onClick={() => current && pushHistory(moveImage(current, 500 - current.crop.destRect.x - current.crop.destRect.width / 2, 500 - current.crop.destRect.y - current.crop.destRect.height / 2))} disabled={!current}>จัดกึ่งกลาง</button>
          <button type="button" className="btn btn-secondary" onClick={rotate} disabled={!workingSource} aria-label="หมุนภาพ 90 องศา"><Icon name="rotate" size={16} /> หมุน 90°</button>
          <button type="button" className="btn btn-secondary" onClick={reset} disabled={!current}>รีเซ็ต</button>
          <button type="button" className="btn btn-secondary" onClick={() => { if (historyIndex > 0) { setHistoryIndex((index) => index - 1); setDraft(null) } }} disabled={historyIndex <= 0}>เลิกทำ</button>
          <button type="button" className="btn btn-secondary" onClick={() => { if (historyIndex < history.length - 1) { setHistoryIndex((index) => index + 1); setDraft(null) } }} disabled={historyIndex >= history.length - 1}>ทำซ้ำ</button>
        </div>
        {current && (
          <>
            <label className="image-crop-slider">
              <span>ซูม {Math.round(current.zoom)}%</span>
              <input type="range" min={MIN_ZOOM} max={MAX_ZOOM} value={current.zoom} onChange={(event) => updateZoom(Number(event.target.value))} onPointerUp={commitDraft} onBlur={commitDraft} aria-label="ปรับระดับซูม" />
            </label>
            <label className="image-crop-slider">
              <span>ขอบภาพ {current.padding}%</span>
              <input
                type="range"
                min="0"
                max="10"
                value={current.padding}
                onChange={(event) => setDraft(setPadding(current, Number(event.target.value)))}
                onPointerUp={commitDraft}
                onBlur={commitDraft}
                aria-label="ปรับขอบภาพ"
              />
            </label>
          </>
        )}
        {previewUrl && (
          <div className="image-crop-previews" aria-label="ตัวอย่างการแสดงภาพสินค้า">
            <div><span>การ์ดสินค้า</span><img src={previewUrl} alt="ตัวอย่างบนการ์ดสินค้า" width="96" height="96" /></div>
            <div><span>กรอบใน modal</span><img src={previewUrl} alt="ตัวอย่างในกรอบ modal สินค้า" width="120" height="120" /></div>
          </div>
        )}
    </div>
  )
  const footer = (
    <div className={`image-crop-footer ${inline ? 'image-crop-inline-footer' : ''}`}>
      {onSetCover && !isCover && <button type="button" className="btn btn-secondary" onClick={setCover} disabled={busy}><Icon name="star" size={16} /> ตั้งเป็นภาพหลัก</button>}
      <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>ยกเลิก</button>
      {(!inline || !onPrimaryAction) && (
        <button type="button" className="btn btn-primary" onClick={confirm} disabled={busy || !previewUrl}>
          {busy ? 'กำลังเตรียมรูป...' : 'ยืนยันรูปนี้'}
        </button>
      )}
    </div>
  )

  if (inline) {
    return (
      <section className="image-crop-inline" aria-label={title}>
        <div className="image-crop-inline-header">
          <div>
            <h3 ref={inlineHeadingRef} tabIndex={-1}>{title}</h3>
            <p>ลากเพื่อจัดตำแหน่ง · ใช้สองนิ้ว ล้อเมาส์ หรือแถบซูม</p>
          </div>
          <button type="button" className="icon-btn" onClick={onCancel} disabled={busy} aria-label="ยกเลิกการแก้ไขภาพ">
            <Icon name="close" />
          </button>
        </div>
        {editorContent}
        {footer}
      </section>
    )
  }

  return (
    <PopupLayer
      title={title}
      description="ลากเพื่อจัดตำแหน่ง · ใช้สองนิ้ว ล้อเมาส์ หรือแถบซูม"
      onClose={busy ? undefined : onCancel}
      className="image-crop-popup"
      footer={footer}
    >
      {editorContent}
    </PopupLayer>
  )
}
