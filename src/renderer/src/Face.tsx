import { useState } from "react"
import type { Channel } from "../../shared/types"

/** A foto do canal, ou a primeira letra dele. Em cinza, está fora do ar. */
export const Face = ({ one, little, off }: { one: Channel; little?: boolean; off?: boolean }) => {
  const [broken, setBroken] = useState(false)
  return (
    <span className={`face${little ? " little" : ""}${off ? " off" : ""}`} aria-hidden="true">
      {one.photo && !broken ? <img src={one.photo} alt="" draggable={false} onError={() => setBroken(true)} /> : one.title[0]?.toUpperCase()}
    </span>
  )
}
