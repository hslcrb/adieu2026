import { MailOpen } from 'lucide-react'
import { Button } from './Button'

// PublicShell mounts the same dialog for setup, locked and unlocked accounts.
export function MeshInboxButton() {
  return (
    <Button variant="pill" data-mesh-open="" aria-haspopup="dialog">
      <MailOpen aria-hidden="true" /> 통합 편지함
    </Button>
  )
}
