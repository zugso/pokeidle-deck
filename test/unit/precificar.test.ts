import { describe, expect, it } from "vitest"
import { especiePorNome, LISTA_FICHA, NOMES_ESPECIES } from "../../src/shared/catalogo"
import { lerFicha } from "../../src/shared/precificar/ficha"
import {
  arquivoDaEspecie,
  faixaDePreco,
  linhaDaVenda,
  precoPeloMercado,
  quantilArray,
  vendaDaLinha,
  type VendaMercado,
} from "../../src/shared/precificar/mercado"
import { notaDePokemon, notaPokemon } from "../../src/shared/precificar/nota"
import { comAncestrais, ehMega, finaisDe, potencialDoPokemon } from "../../src/shared/precificar/potencial"
import { gemasDaNef, precoShiny } from "../../src/shared/precificar/tabela-shiny"

const IVS = { hp: 19, atk: 19, def: 30, spAtk: 25, spDef: 16, speed: 32 }
const BASES_CHARIZARD = { hp: 78, atk: 84, def: 78, spAtk: 109, spDef: 85, speed: 100 }
const ESPECIE_CHARIZARD = { baseHp: 78, baseAtk: 84, baseDef: 78, baseSpAtk: 109, baseSpDef: 85, baseSpeed: 100 }
const PK_MEGA = { ivs: IVS, qualidade: 1.8, potencia: 3, shiny: true }

describe("nota do Pokémon", () => {
  it("bate com a conta do jogo", () => {
    const one = notaPokemon({ ivs: IVS, qualidade: 1.8, potencia: 3, shiny: true, bases: BASES_CHARIZARD })
    expect(one.nota).toBe(7.773)
    expect(one.soma).toBe(4446)
    expect(one.limites).toEqual({ min: 0.0344, max: 1 })
    expect(one.score).toBeCloseTo(0.785, 6)
    expect(one.eixos.iv).toBeCloseTo(0.17631290451612674, 8)
    expect(one.eixos.qualidade).toBeCloseTo(0.3019378553707584, 8)
    expect(one.eixos.potencia).toBeCloseTo(0.04163286813737497, 8)
    expect(one.eixos.shiny).toBeCloseTo(0.48011637197573986, 8)
  })

  it("calcula pelo total de IVs e pelos extremos", () => {
    expect(notaPokemon({ iv: 90, qualidade: 1.2, potencia: 2, shiny: false, bases: BASES_CHARIZARD }).nota).toBe(2.241)
    expect(notaPokemon({ iv: 192, qualidade: 1.8, potencia: 5, shiny: true, bases: BASES_CHARIZARD }).nota).toBe(10)
    expect(notaPokemon({ iv: 6, qualidade: 0.8, potencia: 1, shiny: false, bases: BASES_CHARIZARD }).nota).toBe(0)
  })

  it("aplica o piso de cada ancestral, sem nunca baixar a nota", () => {
    const fraco = notaPokemon({
      ivs: IVS,
      qualidade: 1.8,
      potencia: 3,
      shiny: true,
      bases: BASES_CHARIZARD,
      basesAncestrais: [{ bases: { hp: 44, atk: 49, def: 33, spAtk: 56, spDef: 33, speed: 56 }, passos: 2 }],
    })
    expect(fraco.nota).toBe(7.773)
    const igual = notaPokemon({
      ivs: IVS,
      qualidade: 1.8,
      potencia: 3,
      shiny: true,
      bases: BASES_CHARIZARD,
      basesAncestrais: [{ bases: BASES_CHARIZARD, passos: 2 }],
    })
    expect(igual.nota).toBe(7.973)
  })

  it("a nota de um Pokémon usa o refino só nas bases, sem mexer nos limites", () => {
    expect(notaDePokemon({ ivs: IVS, quality: 1.8, potencia: 3, shiny: true }, ESPECIE_CHARIZARD)).toBe(7.773)
    expect(notaDePokemon({ ivs: IVS, quality: 1.8, potencia: 3, shiny: true }, { ...ESPECIE_CHARIZARD })).toBe(7.773)
    expect(notaDePokemon({ ivs: IVS, quality: 1.8, potencia: 3, shiny: true, refino: { atk: 10 } }, ESPECIE_CHARIZARD)).toBeGreaterThan(7.773)
    expect(notaDePokemon({ ivs: IVS, quality: 1.8, potencia: 3, shiny: true, refino: {} }, ESPECIE_CHARIZARD)).toBe(7.773)
  })
})

describe("potencial e NEF", () => {
  it("Mega Charizard Y: nota 8,042, NEF 8.042 e forma própria", () => {
    const mega = especiePorNome("Mega Charizard Y")!
    expect(mega).toBeDefined()
    expect(ehMega(mega)).toBe(true)
    const p = potencialDoPokemon(mega, PK_MEGA)
    expect(p.notaAtual).toBe(8.042)
    expect(p.notaFinal).toBe(8.042)
    expect(p.nef).toBe(8042)
    expect(p.forma).toBe("Mega Charizard Y")
    expect(p.estagiosAbaixo).toBe(0)
    expect(p.mega).toBe(true)
    expect(p.opcoes).toEqual([{ nome: "Mega Charizard Y", passos: 0, nota: 8.042 }])
  })

  it("Charizard escolhe a mega de maior nota e lista todas", () => {
    const charizard = especiePorNome("Charizard")!
    expect(ehMega(charizard)).toBe(false)
    const p = potencialDoPokemon(charizard, PK_MEGA)
    expect(p).toMatchObject({ notaAtual: 7.773, notaFinal: 8.044, nef: 8044, forma: "Mega Charizard X", estagiosAbaixo: 0, mega: false })
    expect(p.opcoes.map((o) => [o.nome, o.nota])).toEqual([
      ["Charizard", 7.773],
      ["Mega Charizard Y", 8.042],
      ["Mega Charizard X", 8.044],
    ])
  })

  it("Pikachu e Eevee olham os finais e as megas deles", () => {
    const pikachu = potencialDoPokemon(especiePorNome("Pikachu")!, PK_MEGA)
    expect(pikachu).toMatchObject({ notaAtual: 7.348, notaFinal: 7.915, nef: 7915, forma: "Mega Raichu Y", estagiosAbaixo: 1 })
    expect(pikachu.opcoes.map((o) => o.nome)).toEqual(["Raichu", "Mega Raichu Y", "Mega Raichu X", "Alolan Raichu"])

    const eevee = potencialDoPokemon(especiePorNome("Eevee")!, { ...PK_MEGA, shiny: false })
    expect(eevee).toMatchObject({ notaAtual: 3.499, notaFinal: 4.044, nef: 4044, forma: "Vaporeon", estagiosAbaixo: 1 })
    expect(eevee.opcoes.map((o) => o.nome)).toEqual(["Vaporeon", "Jolteon", "Flareon", "Espeon", "Umbreon", "Leafeon", "Glaceon", "Sylveon"])
  })

  it("sem IVs não inventa nota", () => {
    const p = potencialDoPokemon(especiePorNome("Charizard")!, {})
    expect(p.notaAtual).toBeNull()
    expect(p.notaFinal).toBeNull()
    expect(p.nef).toBeNull()
  })

  it("monta as bases das formas anteriores", () => {
    const one = comAncestrais(especiePorNome("Mega Charizard Y")!)
    expect("notaAncestrais" in one).toBe(true)
    expect(one.notaAncestrais?.length).toBeGreaterThan(0)
    expect(finaisDe(especiePorNome("Mega Charizard Y")!).map((f) => f.especie.nome)).toEqual(["Mega Charizard Y"])
  })
})

describe("tabela Shiny", () => {
  it("faixas da NEF", () => {
    const casos: [number, number][] = [[5499, 3000], [5500, 4000], [5999, 4000], [6000, 8000], [6500, 13000], [7199, 13000], [7200, 20000], [7500, 26000], [8042, 36000]]
    for (const [nef, gemas] of casos) expect(gemasDaNef(nef)).toBe(gemas)
  })

  it("soma todas as linhas e usa a maior flutuação", () => {
    const one = precoShiny({ nef: 8042, ivs: IVS, nivel: 1200, mega: true, estagiosAbaixo: 1, meta: true, raro: 5000 })
    expect(one.total).toBe(59600)
    expect(one.flutuacao).toBe(5000)
    expect(one.faixa).toEqual({ min: 54600, max: 64600 })
    expect(one.linhas).toEqual([
      { rotulo: "Shiny", detalhe: "preço base", gemas: 2000 },
      { rotulo: "Nota na evolução final", detalhe: "NEF 8042", gemas: 36000 },
      { rotulo: "IV de Def", detalhe: "30 (acima de 28)", gemas: 3000 },
      { rotulo: "IV de Speed", detalhe: "32 (acima de 30)", gemas: 2000 },
      { rotulo: "IV perfeito (32)", detalhe: "Speed", gemas: 3000 },
      { rotulo: "Pokémon meta", detalhe: "marcado por quem calcula", gemas: 5000 },
      { rotulo: "Nível", detalhe: "200 níveis acima de 1000", gemas: 600 },
      { rotulo: "Mega", detalhe: "já é a mega", gemas: 4000 },
      { rotulo: "Ainda evolui", detalhe: "1 estágio abaixo do final", gemas: -1000 },
      { rotulo: "Raro ou top 5 do servidor", detalhe: "bônus digitado", gemas: 5000 },
    ])
  })

  it("sem IVs, nível ou extras fica só o base e a NEF", () => {
    const one = precoShiny({ nef: 5000, ivs: null, nivel: 50 })
    expect(one).toEqual({
      linhas: [
        { rotulo: "Shiny", detalhe: "preço base", gemas: 2000 },
        { rotulo: "Nota na evolução final", detalhe: "NEF 5000", gemas: 3000 },
      ],
      total: 5000,
      flutuacao: 5000,
      faixa: { min: 0, max: 10000 },
    })
  })
})

describe("Mercado", () => {
  const vendas: VendaMercado[] = Array.from({ length: 30 }, (_, i) => ({
    nivel: 100 + i * 5,
    nota: 4 + (i % 5) * 0.5,
    potencia: 1 + (i % 3),
    iv: 60 + i * 2,
    qualidade: 1 + (i % 4) * 0.2,
    unit: 1000 + i * 250,
    moeda: i % 3 === 0 ? "gema" : "ouro",
    em: 1700000000000 + i * 60000,
  }))

  it("nome do arquivo da espécie", () => {
    const casos: [string, string][] = [["Mr. Mime", "mr-mime"], ["Farfetch'd", "farfetch-d"], ["Nidoran♀", "nidoran-f"], ["Nidoran♂", "nidoran-m"], ["✨ Shiny Charizard", "shiny-charizard"], ["Mega Charizard Y", "mega-charizard-y"]]
    for (const [nome, arquivo] of casos) expect(arquivoDaEspecie(nome)).toBe(arquivo)
  })

  it("linha e venda vão e voltam", () => {
    const linha = linhaDaVenda(vendas[0])
    expect(linha).toEqual([100, 4, 1, 60, 1, 1000, "g", 28333333])
    expect(vendaDaLinha(linha)).toEqual({ ...vendas[0], em: 1699999980000 })
  })

  it("quantil", () => {
    expect(quantilArray([], 0.5)).toBeNull()
    expect(quantilArray([5], 0.5)).toBe(5)
    expect(quantilArray([1, 2, 3, 4], 0.25)).toBe(1.75)
    expect(quantilArray([1, 2, 3, 4], 0.75)).toBe(3.25)
  })

  it("faixa com quartis e sem fora da curva", () => {
    const f = faixaDePreco(vendas)
    expect(f).toEqual({ n: 30, nOutliers: 0, faixa: [2812.5, 6437.5], mediana: 4625, media: 4625, min: 1000, max: 8250, outliers: [] })
  })

  it("tira os preços absurdos da conta e os lista à parte", () => {
    const f = faixaDePreco([...vendas, { ...vendas[0], unit: 999999 }])
    expect(f.n).toBe(31)
    expect(f.nOutliers).toBe(1)
    expect((f.outliers ?? []).map((o) => o.unit)).toEqual([999999])
    expect(f.mediana).toBe(4625)
  })

  it("escolhe o modo de comparação e calcula cada moeda", () => {
    const um = precoPeloMercado(vendas, { nota: 5.2, nivel: 150 })
    expect(um).toMatchObject({ modo: "nota", janela: 0.08, faixaNivel: [100, 200], vendasEspecie: 30, notaMedianaEspecie: 5 })
    expect(um.comparaveis.length).toBe(8)
    expect(um.moeda.ouro).toEqual({ n: 5, nOutliers: 0, faixa: [2750, 4250], mediana: 3000, media: 3350, min: 1500, max: 5250, outliers: [] })
    expect(um.moeda.gema).toEqual({ n: 3, nOutliers: 0, faixa: [1750, 5500], mediana: 4000, media: 3750, min: 1750, max: 5500, outliers: [] })

    const dois = precoPeloMercado(vendas, { potencia: 2, qualidade: 1.2, iv: 80, nivel: 180 })
    expect(dois).toMatchObject({ modo: "caracteristicas", janela: 0.25, faixaNivel: [90, 360] })
    expect(dois.moeda.ouro.mediana).toBe(4625)
    expect(dois.moeda.gema.n).toBe(0)

    const tres = precoPeloMercado(vendas, { nivel: 180 })
    expect(tres).toMatchObject({ modo: "nivel", janela: null, faixaNivel: [130, 230] })
    expect(tres.comparaveis.length).toBe(21)
    expect(tres.moeda.ouro.mediana).toBe(5125)
    expect(tres.moeda.gema.mediana).toBe(4750)

    const quatro = precoPeloMercado(vendas, {})
    expect(quatro).toMatchObject({ modo: "especie", janela: null, faixaNivel: null, vendasEspecie: 30 })
    expect(quatro.comparaveis.length).toBe(30)
    expect(quatro.moeda.ouro.mediana).toBe(4750)
    expect(quatro.moeda.gema.mediana).toBe(4375)
  })

  it("sem nada parecido, cai para a espécie inteira", () => {
    const r = precoPeloMercado(vendas, { nota: 9.9, nivel: 5 })
    expect(r.modo).toBe("especie")
    expect(r.comparaveis.length).toBe(30)
  })
})

describe("leitura da ficha", () => {
  const especies = [{ pokeId: 6, nome: "Charizard", tipos: ["FIRE", "FLYING"] }, { pokeId: 3, nome: "Venusaur", tipos: ["GRASS", "POISON"] }]
  const pagina = [
    "✨ Shiny Charizard +12",
    "Nv 1.234",
    "FIRE",
    "FLYING",
    "FIRE",
    "Shiny",
    "Potência",
    "P3",
    "Qualidade",
    "1,8",
    "HP", "4.500", "IV 19",
    "ATK", "5.100", "IV 19",
    "DEF", "3.900", "IV 30",
    "SP.ATK", "6.200", "IV 25",
    "SP.DEF", "4.000", "IV 16",
    "SPD", "5.300", "IV 32",
    "Stats-base da espécie",
  ].join("\n")
  const gpt = [
    "- Espécie: Charizard (#6) — FIRE/FLYING",
    "- Shiny: sim",
    "- Nível: 1200",
    "- Potência: P3",
    "- Qualidade: 1.8",
    "",
    "| Stat | IV | Atual |",
    "|---|---|---|",
    "| HP | 19 | 4,500 |",
    "| ATK | 19 | 5,100 |",
    "| DEF | 30 | 3,900 |",
    "| SP.ATK | 25 | 6,200 |",
    "| SP.DEF | 16 | 4,000 |",
    "| SPD | 32 | 5,300 |",
  ].join("\n")

  it("lê o texto da tela da ficha", () => {
    expect(lerFicha(pagina, especies)).toEqual({
      ok: true,
      formato: "pagina",
      especie: especies[0],
      nome: "Charizard",
      nivel: 1234,
      tipos: ["FIRE", "FLYING"],
      shiny: true,
      tmElemental: "FIRE",
      tmAoe: false,
      potencia: 3,
      qualidade: 1.8,
      ivs: IVS,
      stats: { hp: 4500, atk: 5100, def: 3900, spAtk: 6200, spDef: 4000, speed: 5300 },
      refinoTotal: 12,
      avisos: [],
    })
  })

  it("lê a cópia para ChatGPT", () => {
    expect(lerFicha(gpt, especies)).toEqual({
      ok: true,
      formato: "gpt",
      especie: especies[0],
      nome: "Charizard",
      nivel: 1200,
      tipos: ["FIRE", "FLYING"],
      shiny: true,
      tmElemental: null,
      tmAoe: false,
      potencia: 3,
      qualidade: 1.8,
      ivs: IVS,
      stats: { hp: 4500, atk: 5100, def: 3900, spAtk: 6200, spDef: 4000, speed: 5300 },
      refinoTotal: 0,
      avisos: [],
    })
  })

  it("explica quando não dá para ler", () => {
    expect(lerFicha("", especies)).toEqual({ ok: false, erro: "Cole o texto da ficha." })
    expect(lerFicha("Nv 10\nPotência\nP1", especies)).toMatchObject({ ok: false })
    expect(lerFicha("Mewtwo\nNv 100\nPotência\nP1", especies)).toMatchObject({ ok: false })
  })

  it("o catálogo do app tem as espécies e as formas especiais", () => {
    expect(LISTA_FICHA.length).toBeGreaterThan(1000)
    expect(NOMES_ESPECIES).toContain("Mega Charizard Y")
    expect(especiePorNome("charizard")?.pokeId).toBe(6)
  })
})
