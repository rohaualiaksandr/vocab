import { useEffect, useState } from 'react'

export function usePictureUrl(bytes: Uint8Array | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!bytes || bytes.byteLength === 0) {
      setUrl(null)
      return
    }
    const next = URL.createObjectURL(new Blob([Uint8Array.from(bytes)]))
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [bytes])
  return url
}

export function CardPhoto({
  bytes,
  alt,
  className,
}: {
  bytes: Uint8Array | null | undefined
  alt: string
  className: string
}) {
  const url = usePictureUrl(bytes)
  if (!url) return null
  return <img className={className} src={url} alt={alt} />
}
