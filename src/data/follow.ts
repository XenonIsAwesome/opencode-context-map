/**
 * Keeps the panel open across session switches (R37). Call with the session on screen (undefined outside a
 * session) and the session the panel is open in (undefined when closed) whenever either changes.
 */
export function createFollower(host: { open: () => void }) {
  let wanted = false
  /** The session the panel was last seen open in while the user was on it. */
  let shownIn: string | undefined
  return (route: string | undefined, panel: string | undefined) => {
    if (route && panel === route) {
      wanted = true
      shownIn = route
      return
    }
    if (route && route === shownIn) {
      // Still on the same session and the panel is gone: the user closed it.
      if (!panel) {
        wanted = false
        shownIn = undefined
      }
      return
    }
    shownIn = undefined
    if (route && wanted) host.open()
  }
}
