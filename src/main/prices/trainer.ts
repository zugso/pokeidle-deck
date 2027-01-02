import os from "node:os"
import { train } from "./model"
import type { Sale } from "../../shared/types"

// Um processo à parte, que nasce para um treino e acaba. Em baixa prioridade, para não disputar com os jogos.
os.setPriority(os.constants.priority.PRIORITY_LOW)
process.parentPort.once("message", ({ data }: { data: Sale[] }) => {
  try {
    const { sales: _sales, ...learned } = train(data)
    process.parentPort.postMessage({ ok: true, learned })
  } catch (error) {
    process.parentPort.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) })
  }
})
