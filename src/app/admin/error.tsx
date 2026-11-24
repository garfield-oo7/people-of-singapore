'use client' // error boundaries are client components (node_modules/next/dist/docs/01-app/01-getting-started/10-error-handling.md)

import { useEffect } from 'react'

// One bad row must never leave the reviewers with a blank page (security audit 2026-11-24, g01): if the review
// page throws while rendering, say so and offer a retry instead.
export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error('[admin] render failed', error)
  }, [error])

  return (
    <div style={{ padding: 32, fontFamily: 'system-ui, sans-serif', color: '#fff6e5', background: '#15161a', minHeight: '100vh' }}>
      <h2>The review page hit an error.</h2>
      <p>One row may hold data it can’t show. Details are in the browser console.</p>
      <button onClick={() => retry()}>Try again</button>
    </div>
  )
}
