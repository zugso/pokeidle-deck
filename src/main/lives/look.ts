import { net, session } from "electron"

export type Answer = { status: number; /** Para onde o site mandou, se mandou. */ location: string | null; body: string }
const LIMIT = 15_000

/** Consulta pública: sem login, sem cookie e sem seguir redirecionamento, que aqui já é a resposta. */
export const look = (url: string): Promise<Answer> =>
  new Promise((done, fail) => {
    const ask = net.request({ url, session: session.fromPartition("lives-sem-login"), useSessionCookies: false, credentials: "omit", redirect: "manual", cache: "no-store" })
    const limit = setTimeout(() => (ask.abort(), fail(new Error("demorou demais"))), LIMIT)
    const end = (answer: Answer) => (clearTimeout(limit), done(answer))
    const stop = (error: Error) => (clearTimeout(limit), fail(error))
    ask.on("redirect", (status, _method, location) => {
      end({ status, location, body: "" })
      ask.abort()
    })
    ask.on("response", (answer) => {
      const parts: Buffer[] = []
      answer.on("data", (part) => parts.push(part))
      answer.on("end", () => end({ status: answer.statusCode, location: null, body: Buffer.concat(parts).toString("utf8") }))
      answer.on("error", stop)
    })
    ask.on("error", stop)
    ask.end()
  })
