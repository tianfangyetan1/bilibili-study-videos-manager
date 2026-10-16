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

export interface DayStat {
  /** 本地日期，'YYYY-MM-DD'。 */
  date: string
  /** 当日最后观看的集数（1-based）。 */
  episode: number
  /** 当日最后观看时在合集中的位置（秒）= 前序集时长和 + 当前 currentTime。 */
  positionSec: number
}

export interface VideoStats {
  /** 归一化 url 主键，与视频记录一致。 */
  url: string
  /** 缓存：合集总时长（秒），每次打开该视频时刷新，仅缓存一份。 */
  totalDuration: number
  /** 缓存：合集集数。 */
  episodeCount: number
  /** 每日位置快照，按 date 升序。 */
  days: DayStat[]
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
