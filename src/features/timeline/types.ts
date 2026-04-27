export type TimelineState = {
  currentTime: number
  isPlaying: boolean
  zoom: number
}

export const createDefaultTimelineState = (): TimelineState => ({
  currentTime: 0,
  isPlaying: false,
  zoom: 1,
})