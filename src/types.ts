export interface VideoEntry {
  url: string
  targetEpisode?: number
  title?: string
  upName?: string
}

export interface UpEntry {
  uid: string
  name: string
}

export interface UpInfo {
  uid: string
  name: string
}

export interface PageScene {
  type: string
  label: string
  url: string
  supportMark: boolean
  isMatch?: (loc: Location) => boolean
}
