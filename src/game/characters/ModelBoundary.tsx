'use client'

import { Component, type ReactNode } from 'react'
import { useGLTF } from '@react-three/drei'
import { modelUrl } from './modelUrl'

type Props = { file: string | readonly string[]; children: ReactNode }

// Avatars using the same URL receive the same cached error. Only the first
// retry should evict it, so later retries can share the new request.
const cleared = new WeakSet<Error>()

// A few quick retries ride out a dropped request. After that the model is either
// offline or broken, so retry when the browser comes back online and otherwise
// only once a minute, which keeps a broken file from flooding the console.
const QUICK_RETRIES = 6
const SLOW_RETRY_MS = 60_000

export class ModelBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }
  private retryTimer?: ReturnType<typeof setTimeout>
  private retryDelay = 500
  private failures = 0
  private error?: Error

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    this.error = error
    this.failures += 1
    const delay = this.failures <= QUICK_RETRIES ? this.retryDelay : SLOW_RETRY_MS
    this.retryDelay = Math.min(2 * this.retryDelay, 8000)
    clearTimeout(this.retryTimer)
    this.retryTimer = setTimeout(this.retry, delay)
    window.addEventListener('online', this.retry)
  }

  private retry = () => {
    clearTimeout(this.retryTimer)
    window.removeEventListener('online', this.retry)
    const error = this.error
    if (error && !cleared.has(error)) {
      const { file } = this.props
      const urls = (typeof file === 'string' ? [file] : file).map(modelUrl)
      const failed = urls.find((url) => error.message.startsWith(`Could not load ${url}:`))
      for (const url of failed ? [failed] : urls) useGLTF.clear(url)
      cleared.add(error)
    }
    this.setState({ failed: false })
  }

  componentWillUnmount() {
    clearTimeout(this.retryTimer)
    window.removeEventListener('online', this.retry)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}
