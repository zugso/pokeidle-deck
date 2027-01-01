import type { Usage } from "../shared/types"

type Metric = { pid: number; memory: { workingSetSize: number; privateBytes?: number }; cpu?: { cumulativeCPUUsage?: number } }

/** A memória só daquele processo, em KB. O Windows reserva mais do que ocupa e divide partes entre processos: vale o menor dos dois. */
const own = ({ memory }: Metric) => Math.min(memory.workingSetSize, memory.privateBytes ?? Infinity)
const megabytes = (list: Metric[]) => Math.round(list.reduce((sum, one) => sum + own(one), 0) / 1024)

/** Quantos MB cada conta ocupa. O total inclui o que é de todas: a interface, a rede e o vídeo. */
export function measure(metrics: Metric[], accounts: Map<string, number[]>, lives = new Map<string, number[]>()): Omit<Usage, "processor"> {
  const each = (owners: Map<string, number[]>) => Object.fromEntries([...owners].map(([id, pids]) => [id, megabytes(metrics.filter((one) => pids.includes(one.pid)))]))
  return {
    accounts: each(accounts),
    lives: each(lives),
    total: megabytes(metrics),
  }
}

/** Quanto do processador o app usou desde a última medida, de 0 a 100. A primeira não tem com o que comparar. */
export class Processor {
  #last = new Map<number, number>()
  #at = 0

  constructor(private readonly cores: number) {}

  measure(metrics: Metric[], now: number): number | null {
    const next = new Map(metrics.map((one) => [one.pid, one.cpu?.cumulativeCPUUsage ?? 0]))
    const spent = [...next].reduce((sum, [pid, seconds]) => sum + Math.max(0, seconds - (this.#last.get(pid) ?? seconds)), 0)
    const elapsed = (now - this.#at) / 1000
    const first = this.#last.size === 0
    this.#last = next
    this.#at = now
    return first || elapsed <= 0 ? null : Math.min(100, (spent / elapsed / this.cores) * 100)
  }
}
