import { useRef, useState } from "react"

/** Campo do nome. Enter ou sair do campo guarda, Esc desiste. Vazio volta ao nome automático. */
export function NameField({ start, done }: { start: string; done(name: string | null): void }) {
  const [name, setName] = useState(start)
  const over = useRef(false)
  /** Só a primeira saída vale: depois do Esc, sair do campo não pode guardar. */
  const finish = (value: string | null) => {
    if (over.current) return
    over.current = true
    done(value === start ? null : value)
  }
  return (
    <form
      className="naming"
      onSubmit={(event) => {
        event.preventDefault()
        finish(name)
      }}
    >
      <input
        autoFocus
        value={name}
        maxLength={40}
        aria-label="Nome da conta"
        placeholder="Usar o nick do jogo"
        title="Enter salva, Esc cancela. Deixe vazio para usar o nick do jogo."
        onFocus={(event) => event.target.select()}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => finish(name)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return
          event.stopPropagation()
          finish(null)
        }}
      />
    </form>
  )
}
