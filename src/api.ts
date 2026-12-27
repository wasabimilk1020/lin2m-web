import { useCallback, useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import type { Ack, Payload, Snapshot } from './types'

export function useConnection(token: string) {
  const ref = useRef<Socket | null>(null)
  const [state, setState] = useState<Snapshot | null>(null)
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!token) return
    const socket = io({
      auth: { token }, transports: ['polling'], autoConnect: false,
      reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 5000,
    })
    ref.current = socket
    let pending = false
    let version = 0
    const refreshSnapshot = () => {
      if (!socket.connected || pending) return
      pending = true
      const requestedVersion = version
      socket.timeout(10000).emit('request', {action: 'snapshot'}, (err: Error | null, ack: Ack<Snapshot>) => {
        pending = false
        if (!socket.connected || requestedVersion !== version) return
        if (!err && ack?.ok) {
          setState(ack.data)
          setError('')
        } else setError('서버 상태를 불러오지 못했어. 다시 연결해 주세요.')
      })
    }
    const refreshOnReturn = () => {
      if (document.visibilityState !== 'visible') return
      if (socket.connected) refreshSnapshot()
      else socket.connect()
    }
    socket.on('connect', () => {
      setConnected(true)
      setError('')
      refreshSnapshot()
    })
    document.addEventListener('visibilitychange', refreshOnReturn)
    window.addEventListener('focus', refreshOnReturn)
    socket.on('state', (next: Snapshot) => { if (socket.connected) { version++; setState(next) } })
    socket.on('disconnect', () => { version++; pending = false; setConnected(false); setState(null) })
    socket.on('connect_error', (err: Error) => {
      setConnected(false)
      setState(null)
      setError(err.message === 'Connection rejected by server' ? '접속 키가 올바르지 않거나 접속 한도를 초과했어요.' : '서버에 연결할 수 없어요. 접속 키와 서버 상태를 확인해 주세요.')
    })
    socket.connect()
    return () => {
      document.removeEventListener('visibilitychange', refreshOnReturn)
      window.removeEventListener('focus', refreshOnReturn)
      socket.removeAllListeners()
      socket.disconnect()
      if (ref.current === socket) ref.current = null
    }
  }, [token])
  const request = useCallback(async <T,>(payload: Payload): Promise<T> => {
    const socket = ref.current
    if (!socket?.connected) throw new Error('서버에 연결되어 있지 않습니다. 명령을 전송하지 않았습니다.')
    let ack: Ack<T>
    try {
      // 연결이 끊기거나 응답이 늦어도 명령을 다시 보내지 않는다.
      ack = await socket.timeout(60000).emitWithAck('request', payload)
    } catch {
      throw new Error('응답을 확인하지 못했습니다. 명령을 재전송하지 말고 실행 상태를 확인하세요.')
    }
    if (!ack?.ok) throw new Error(ack?.error || '요청 실패')
    return ack.data
  }, [])
  const reconnect = useCallback(() => ref.current?.connect(), [])
  const logout = useCallback(() => {
    ref.current?.disconnect()
    setConnected(false)
    setState(null)
    setError('')
  }, [])
  return {state: token && connected ? state : null, connected: !!token && connected, error, request, reconnect, logout}
}
