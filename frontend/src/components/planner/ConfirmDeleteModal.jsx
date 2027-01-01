import { useState } from 'react'
import { Alert, Button, Modal } from '../ui'
import { errorText } from '../../utils/studyPlanner.js'

function ConfirmDeleteModal({ title, text, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')

  const confirm = async () => {
    setBusy(true)
    setFailure('')
    try {
      await onConfirm()
    } catch (error) {
      setFailure(errorText(error))
      setBusy(false)
    }
  }

  return (
    <Modal
      isOpen
      size="sm"
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={confirm}>Delete</Button>
        </>
      }
    >
      <p>{text}</p>
      <Alert>{failure}</Alert>
    </Modal>
  )
}

export default ConfirmDeleteModal
