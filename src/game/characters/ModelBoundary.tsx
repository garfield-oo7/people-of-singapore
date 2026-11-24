'use client'

import { Component, type ReactNode } from 'react'
import { useGLTF } from '@react-three/drei'
import { modelUrl } from './modelUrl'

type Props = { file: string; children: ReactNode }

// Avatars using the same URL receive the same cached error. Only the first
// retry should evict it, so later retries can share the new request.
const cleared = new WeakSet<Error>()

export class ModelBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }
  private retryTimer?: ReturnType<typeof setTimeout>
  private retryDelay = 500

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    this.retryTimer = setTimeout(() => {
      if (!cleared.has(error)) {
        useGLTF.clear(modelUrl(this.props.file))
        cleared.add(error)
      }
      this.setState({ failed: false })
    }, this.retryDelay)
    this.retryDelay = Math.min(2 * this.retryDelay, 8000)
  }

  componentWillUnmount() {
    clearTimeout(this.retryTimer)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}
