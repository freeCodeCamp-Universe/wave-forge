import '@testing-library/jest-dom'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

Object.defineProperty(navigator, 'mediaDevices', {
  value: {
    getUserMedia: vi.fn(),
    enumerateDevices: vi.fn().mockResolvedValue([]),
  },
  writable: true,
})

beforeEach(() => {
  sessionStorage.setItem('waveforge-startup-project-modal-complete', 'true')
})

afterEach(() => {
  cleanup()
})
