import { useState } from "react"
import type { Channel } from "../../shared/types"

/** A foto do canal. Um anel marca quem está ao vivo. */
export const Face = ({ one, bare }: { one: Channel; /** Só a foto, sem sinais. */ bare?: boolean }) => {
  const [broken, setBroken] = useState(false)
  return (
    <span className={`face${one.live && !bare ? " live" : ""}${bare ? " bare-face" : ""}`} aria-hidden="true">
      {one.photo && !broken ? <img src={one.photo} alt="" draggable={false} onError={() => setBroken(true)} /> : one.title[0]?.toUpperCase()}
    </span>
  )
}
