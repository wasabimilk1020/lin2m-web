import { useEffect, useRef, useState } from 'react'
import type { ReactNode, PointerEvent, MouseEvent } from 'react'
import type { Command, Group, Pc, Snapshot } from './types'
import { isRunning } from './commands'

export function RoutineButton({label, disabled, running, onRun, onMenu, title}: {
  label: string; disabled?: boolean; running?: boolean; onRun: () => void; onMenu: () => void; title?: string
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const origin = useRef<{x: number; y: number} | null>(null)
  const suppress = useRef(false)
  const pointerType = useRef("")
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  function down(e: PointerEvent<HTMLButtonElement>) {
    suppress.current = false
    pointerType.current = e.pointerType
    if (e.button !== 0 || disabled || running) return
    origin.current = {x: e.clientX, y: e.clientY}
    clear()
    timer.current = setTimeout(() => {
      suppress.current = true
      origin.current = null
      // 메뉴가 열린 직후 손을 떼면 버튼이 아닌 새 메뉴에 click이 전달될 수 있다.
      // 현재 제스처의 잔여 click만 차단하고 다음 별도 터치는 허용한다.
      const cleanup = () => {
        document.removeEventListener('click', blockClick, true)
        document.removeEventListener('pointerdown', cleanup, true)
        clearTimeout(expiry)
      }
      const blockClick = (event: globalThis.MouseEvent) => {
        event.preventDefault()
        event.stopImmediatePropagation()
        cleanup()
      }
      document.addEventListener('click', blockClick, true)
      document.addEventListener('pointerdown', cleanup, true)
      const expiry = setTimeout(cleanup, 4000)
      onMenu()
    }, 1000)
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (origin.current && Math.hypot(origin.current.x - e.clientX, origin.current.y - e.clientY) > 12) {
      suppress.current = true; clear(); origin.current = null
    }
  }
  function end() { clear(); origin.current = null }
  function context(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault()
    // 모바일 브라우저의 기본 길게 누르기는 취소하고 자체 1초 타이머를 유지한다.
    if (pointerType.current === 'touch') return
    clear(); suppress.current = true
    if (e.button === 2 && !disabled && !running) onMenu()
  }
  return <button type="button" className={'routine-button' + (running ? ' running' : '')}
    title={title || '클릭: 현재 PC · 우클릭 또는 1초 터치: 메뉴'}
    disabled={disabled || running} onPointerDown={down} onPointerMove={move}
    onPointerUp={end} onPointerLeave={end} onPointerCancel={() => {suppress.current = true; end()}}
    onContextMenu={context} onKeyDown={e => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {e.preventDefault(); onMenu()} }}
    onClick={e => {if (!suppress.current || e.detail === 0) onRun(); suppress.current = false}}>
    {running && <span className="running-dot" />}{label}
  </button>
}

export function Panel({title, action, children, className = ''}: {title: string; action?: ReactNode; children: ReactNode; className?: string}) {
  return <section className={'panel ' + className}><header className="panel-heading"><h2>{title}</h2>{action}</header>{children}</section>
}
export function Toggle({enabled, label, onClick, disabled}: {enabled: boolean; label: string; onClick: () => void; disabled?: boolean}) {
  return <button type="button" className={'toggle ' + (enabled ? 'on' : 'off')} aria-pressed={enabled} disabled={disabled} onClick={onClick}>
    <span>{label}</span><strong>{enabled ? 'ON' : 'OFF'}</strong>
  </button>
}
export function PcTabs({state, pc, choose}: {state: Snapshot; pc: Pc; choose: (id: string) => void}) {
  return <div className="pc-tabs" role="tablist" aria-label="PC 선택">{state.pcs.map(p => {
    const error = state.errors.some(r => r[1] === p.id)
    return <button type="button" role="tab" aria-selected={pc.id === p.id} key={p.id} onClick={() => choose(p.id)}
      className={'pc-tab' + (pc.id === p.id ? ' active' : '') + (error ? ' error' : '')}>
      <span className={'dot ' + (p.online ? 'online' : 'offline')} title={p.online ? '접속' : '미접속'}/>
      <span>{p.id}</span>{p.status && <span className="status-check" title="상태 확인 ON">✓</span>}
    </button>
  })}</div>
}

type Entry = {key: string; cmd?: Command; off?: Command; subgroup?: string; items?: Command[]}
function entries(group: Group): Entry[] {
  const output: Entry[] = []
  const seen = new Set<string>()
  for (const cmd of group.buttons) {
    if (seen.has(cmd.name)) continue
    if (cmd.subgroup) {
      const items = group.buttons.filter(c => c.subgroup === cmd.subgroup)
      items.forEach(c => seen.add(c.name))
      output.push({key: cmd.subgroup, subgroup: cmd.subgroup, items})
      continue
    }
    const on = cmd.name.endsWith('ON') ? cmd : group.buttons.find(c => cmd.name.endsWith('OFF') && c.name === cmd.name.slice(0, -3) + 'ON')
    const off = on && group.buttons.find(c => c.name === on.name.slice(0, -2) + 'OFF' && !c.subgroup)
    if (on && off) {
      seen.add(on.name); seen.add(off.name)
      output.push({key: on.name, cmd: on, off})
    } else {seen.add(cmd.name); output.push({key: cmd.name, cmd})}
  }
  return output
}
function ToggleCommand({on, off, pc, disabled, run, menu}: {
  on: Command; off: Command; pc: Pc; disabled: boolean; run: (cmd: Command) => void; menu: (cmd: Command) => void
}) {
  const [enabled, setEnabled] = useState(true)
  const cmd = enabled ? on : off
  return <div className="toggle-command">
    <RoutineButton label={on.name.slice(0, -2)} title={cmd.name} disabled={disabled} running={isRunning(pc, cmd)} onRun={() => run(cmd)} onMenu={() => menu(cmd)} />
    <div className="toggle-choices" role="group" aria-label={on.name.slice(0, -2)}>
      <button type="button" disabled={disabled || isRunning(pc, cmd)} className={enabled ? 'selected on' : ''} onClick={() => setEnabled(true)}>ON</button>
      <button type="button" disabled={disabled || isRunning(pc, cmd)} className={!enabled ? 'selected off' : ''} onClick={() => setEnabled(false)}>OFF</button>
    </div>
  </div>
}
export function CommandGroups({pc, disabled, run, menu, subgroup}: {
  pc: Pc; disabled: boolean; run: (cmd: Command) => void; menu: (cmd: Command) => void; subgroup: (name: string, items: Command[]) => void
}) {
  return <>{[...pc.groups].sort((a,b) => ['묶음','루틴','던전','세팅'].indexOf(a.name) - ['묶음','루틴','던전','세팅'].indexOf(b.name)).filter(g => g.buttons.length).map(group =>
    <Panel title={group.name} key={group.name} className="commands">
      <div className="command-grid">{entries(group).map(entry => entry.subgroup ?
        <button type="button" className="routine-button subgroup" key={entry.key} disabled={disabled}
          onClick={() => subgroup(entry.subgroup!, entry.items!)}>{entry.subgroup}<span aria-hidden="true">⌄</span>{entry.items?.some(c => isRunning(pc,c)) && <span className="running-dot"/>}</button> :
        entry.off && entry.cmd ? <ToggleCommand key={entry.key} pc={pc} on={entry.cmd} off={entry.off} disabled={disabled} run={run} menu={menu}/> :
        entry.cmd && <RoutineButton key={entry.key} label={entry.cmd.label} title={entry.cmd.members?.join(' → ')} disabled={disabled} running={isRunning(pc,entry.cmd)} onRun={() => run(entry.cmd!)} onMenu={() => menu(entry.cmd!)} />)}</div>
    </Panel>)}</>
}
export function Sheet({title, subtitle, children, close}: {title: string; subtitle?: string; children: ReactNode; close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => {node?.close()}
  }, [])
  return <dialog className="sheet" ref={dialog} onCancel={e => {e.preventDefault(); close()}}>
    <header className="sheet-header"><button type="button" className="back" onClick={close} aria-label="뒤로">←</button><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button type="button" className="close" onClick={close} aria-label="닫기">×</button></header>
    <div className="sheet-body">{children}</div>
  </dialog>
}
