import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useModalSurface } from './modalFocus'

function Announcement({ message }: { message: string }) {
  const [text, setText] = useState('')
  // Mount the empty live region before updating its content, also when moving
  // between modal surfaces. It announces without taking focus or adding chrome.
  useEffect(() => { setText(message) }, [message])
  return <span className="visually-hidden" role="status">{text}</span>
}

export function Toast({ message }: { message: string }) {
  const surface = useModalSurface()
  const announcement = <Announcement message={message} />
  return <>
    {message && <div className="toast" aria-hidden="true">{message}</div>}
    {surface ? createPortal(announcement, surface) : announcement}
  </>
}
