/**
 * Takes one photo. A label over a hidden file input, which is what opens the
 * phone's own camera from the web; on a desktop the same input is a file
 * picker. `library` asks for an existing photo instead of the camera.
 */
import type { ReactNode } from 'react'
import { ghostButtonClass } from './ui'

export default function ScanButton({
  onPhoto,
  library = false,
  className = ghostButtonClass,
  children,
}: {
  onPhoto: (photo: Blob) => void
  library?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <label
      className={`${className} focus-within:border-accent focus-within:text-accent cursor-pointer`}
    >
      {children}
      <input
        type="file"
        accept="image/*"
        capture={library ? undefined : 'environment'}
        className="sr-only"
        onChange={(e) => {
          const photo = e.target.files?.[0]
          // Cleared so picking the same photo again still fires a change.
          e.target.value = ''
          if (photo) onPhoto(photo)
        }}
      />
    </label>
  )
}
