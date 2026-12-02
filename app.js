// =====================================================================
// Minhas Dívidas — anote o que deve, para quem e quando vence.
// Os dados ficam salvos no próprio celular (localStorage).
//
// Como os dados são organizados:
//   contas      → o cadastro (aba "Contas"). Ex.: "Luz, R$ 180, todo dia 10".
//   pagamentos  → o que já foi pago em cada mês. Chave: "idDaConta|AAAA-MM".
//   entradas    → o que você recebe ou tem (aba "Carteira"). Ex.: "Salário, todo dia 5".
//   recebimentos→ o que já entrou em cada mês. Mesmo formato dos pagamentos.
// A aba "Resumo" mostra cada conta do mês e o status dela.
// A aba "Carteira" compara as entradas do mês com as contas do mês.
// =====================================================================

const CHAVE = "dividas.v2";
const CHAVE_ANTIGA = "dividas.v1";

// Uma conta é assim:
// { id, descricao, credor, valorCentavos,
//   tipo: "mensal" | "unica",
//   dia: 1..31, inicio: "AAAA-MM", parcelas: número | null   ← para "mensal"
//   vencimento: "AAAA-MM-DD"                                 ← para "unica"
//   criadaEm }
// Uma entrada tem o mesmo formato de uma conta ("credor" aqui é de quem vem o dinheiro).
// Um pagamento (ou recebimento) é assim: { pagoEm: "AAAA-MM-DD", valorCentavos, pagoPor? }

let dados = carregar();
let telaAtual = "resumo";
let mesVisto = mesDeHoje();
let editandoId = null;
let editandoTipo = "conta"; // o formulário está editando uma "conta" ou uma "entrada"?
let desfazer = null;
let timerToast = null;

// ---------------------------------------------------------------------
// Guardar e carregar
// ---------------------------------------------------------------------
function carregar() {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE));
    if (salvo && Array.isArray(salvo.contas)) return completar(salvo);
  } catch {}
  // Primeira vez nesta versão: traz os dados da versão antiga, se houver
  try {
    const antigo = JSON.parse(localStorage.getItem(CHAVE_ANTIGA));
    if (Array.isArray(antigo) && antigo.length) {
      const convertido = completar(converterVersaoAntiga(antigo));
      localStorage.setItem(CHAVE, JSON.stringify(convertido));
      return convertido;
    }
  } catch {}
  return completar({ versao: 2 });
}

// Garante que todas as partes existem (dados antigos não tinham "entradas")
function completar(d) {
  return {
    ...d,
    contas: Array.isArray(d.contas) ? d.contas : [],
    pagamentos: d.pagamentos || {},
    entradas: Array.isArray(d.entradas) ? d.entradas : [],
    recebimentos: d.recebimentos || {},
  };
}

// Onde ficam os itens e os status de cada tipo
const LISTA = { conta: "contas", entrada: "entradas" };
const STATUS_MAPA = { conta: "pagamentos", entrada: "recebimentos" };

// Salva no celular e, se estiver compartilhando, manda para a nuvem.
// "alteracoes" diz o que mudou: [["contas", id], ["pagamentos", chave]] ou "tudo".
function salvar(alteracoes = []) {
  localStorage.setItem(CHAVE, JSON.stringify(dados));
  if (window.Nuvem) window.Nuvem.enviar(alteracoes);
}

// Versão 1 era uma lista de dívidas soltas. Contas "mensais" que foram pagas
// geravam uma cópia para o mês seguinte; aqui juntamos essas cópias numa conta só.
function converterVersaoAntiga(lista) {
  const novo = { versao: 2, contas: [], pagamentos: {} };
  const mensais = new Map();

  for (const d of lista) {
    const venc = d.vencimento || hojeISO();
    if (d.mensal) {
      const chave = `${d.descricao}|${d.credor || ""}`;
      if (!mensais.has(chave)) mensais.set(chave, []);
      mensais.get(chave).push({ ...d, vencimento: venc });
    } else {
      const conta = {
        id: d.id, descricao: d.descricao, credor: d.credor || "", valorCentavos: d.valorCentavos,
        tipo: "unica", vencimento: venc, criadaEm: d.criadaEm || new Date().toISOString(),
      };
      novo.contas.push(conta);
      if (d.paga) novo.pagamentos[`${conta.id}|${venc.slice(0, 7)}`] = { pagoEm: d.pagaEm || venc, valorCentavos: d.valorCentavos };
    }
  }

  for (const grupo of mensais.values()) {
    grupo.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const primeira = grupo[0];
    const ultima = grupo[grupo.length - 1];
    const conta = {
      id: primeira.id, descricao: primeira.descricao, credor: primeira.credor || "",
      valorCentavos: ultima.valorCentavos, tipo: "mensal",
      dia: Number(primeira.vencimento.slice(8, 10)), inicio: primeira.vencimento.slice(0, 7), parcelas: null,
      criadaEm: primeira.criadaEm || new Date().toISOString(),
    };
    novo.contas.push(conta);
    for (const d of grupo) {
      if (d.paga) novo.pagamentos[`${conta.id}|${d.vencimento.slice(0, 7)}`] = { pagoEm: d.pagaEm || d.vencimento, valorCentavos: d.valorCentavos };
    }
  }
  return novo;
}

// ---------------------------------------------------------------------
// Ajudantes de dinheiro e data
// ---------------------------------------------------------------------
const formatoReal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const emReais = (centavos) => formatoReal.format(centavos / 100);

// Aceita "1.234,56", "1234,56", "3.000" (três mil), "1234.56", "R$ 50"
function lerValor(texto) {
  let t = String(texto).replace(/[R$\s]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ""); // ponto separando milhares
  const numero = Number(t);
  if (!t || !Number.isFinite(numero) || numero <= 0) return null;
  return Math.round(numero * 100);
}

function doisDigitos(n) {
  return String(n).padStart(2, "0");
}

function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
}

function mesDeHoje() {
  return hojeISO().slice(0, 7);
}

// "2026-11" + 2 → "2027-01"
function somarMeses(mes, quantidade) {
  const [a, m] = mes.split("-").map(Number);
  const total = a * 12 + (m - 1) + quantidade;
  return `${Math.floor(total / 12)}-${doisDigitos((total % 12) + 1)}`;
}

// Quantos meses de "de" até "ate" (ex.: 2026-11 → 2027-01 = 2)
function mesesEntre(de, ate) {
  const [a1, m1] = de.split("-").map(Number);
  const [a2, m2] = ate.split("-").map(Number);
  return (a2 * 12 + m2) - (a1 * 12 + m1);
}

// Dia de vencimento dentro do mês (dia 31 em fevereiro vira 28/29)
function vencimentoNoMes(mes, dia) {
  const [a, m] = mes.split("-").map(Number);
  const ultimoDia = new Date(a, m, 0).getDate();
  return `${mes}-${doisDigitos(Math.min(dia, ultimoDia))}`;
}

// Quantos dias faltam (negativo = já venceu)
function diasAte(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  const [ha, hm, hd] = hojeISO().split("-").map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(ha, hm - 1, hd)) / 86400000);
}

function dataCurta(iso) {
  const [a, m, d] = iso.split("-");
  return a === String(new Date().getFullYear()) ? `${d}/${m}` : `${d}/${m}/${a}`;
}

const NOMES_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho",
  "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function nomeDoMes(mes) {
  const [a, m] = mes.split("-").map(Number);
  return `${NOMES_MESES[m - 1]} ${a}`;
}

const mesCurto = (mes) => `${mes.slice(5, 7)}/${mes.slice(0, 4)}`;

function novoId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// ---------------------------------------------------------------------
// Regras: quais contas vencem em cada mês e qual o status
// ---------------------------------------------------------------------
function ultimoMesDaConta(conta) {
  return conta.parcelas ? somarMeses(conta.inicio, conta.parcelas - 1) : null;
}

// A conta tem vencimento neste mês? Devolve a "ocorrência" ou null.
function ocorrencia(conta, mes) {
  if (conta.tipo === "unica") {
    if (conta.vencimento.slice(0, 7) !== mes) return null;
    return { conta, mes, vencimento: conta.vencimento, parcela: null };
  }
  if (mes < conta.inicio) return null;
  const fim = ultimoMesDaConta(conta);
  if (fim && mes > fim) return null;
  return {
    conta, mes,
    vencimento: vencimentoNoMes(mes, conta.dia),
    parcela: conta.parcelas ? { numero: mesesEntre(conta.inicio, mes) + 1, total: conta.parcelas } : null,
  };
}

const chavePagamento = (oc) => `${oc.conta.id}|${oc.mes}`;
const pagamentoDe = (oc) => dados.pagamentos[chavePagamento(oc)] || null;

function statusDe(oc) {
  if (pagamentoDe(oc)) return "paga";
  const dias = diasAte(oc.vencimento);
  if (dias < 0) return "atrasada";
  if (dias === 0) return "hoje";
  return "avencer";
}

// Valor: se já foi paga, o valor pago naquele mês; senão, o valor atual do cadastro
function valorDe(oc) {
  const pg = pagamentoDe(oc);
  return pg ? pg.valorCentavos : oc.conta.valorCentavos;
}

// Tudo o que aparece no Resumo de um mês.
// No mês atual, também entram as contas de meses anteriores que ficaram sem pagar
// (e as que estavam atrasadas e foram pagas neste mês).
function itensDoMes(mes) {
  const itens = [];
  for (const conta of dados.contas) {
    const oc = ocorrencia(conta, mes);
    if (oc) itens.push(oc);
  }
  if (mes === mesDeHoje()) {
    for (const conta of dados.contas) {
      const primeiro = conta.tipo === "unica" ? conta.vencimento.slice(0, 7) : conta.inicio;
      const desde = primeiro > somarMeses(mes, -24) ? primeiro : somarMeses(mes, -24); // olha até 2 anos atrás
      for (let m = desde; m < mes; m = somarMeses(m, 1)) {
        const oc = ocorrencia(conta, m);
        // Entra se ainda não foi paga, ou se foi paga agora, neste mês
        const pg = oc && pagamentoDe(oc);
        if (oc && (!pg || pg.pagoEm.slice(0, 7) === mes)) itens.push({ ...oc, anterior: true });
      }
    }
  }
  return itens.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}

// ----- Entradas (aba Carteira) -----
const recebimentoDe = (oc) => dados.recebimentos[chavePagamento(oc)] || null;

function statusEntrada(oc) {
  if (recebimentoDe(oc)) return "paga"; // mesma cor verde de "paga"
  const dias = diasAte(oc.vencimento);
  if (dias < 0) return "atrasada";
  if (dias === 0) return "hoje";
  return "avencer";
}

function valorEntrada(oc) {
  const rc = recebimentoDe(oc);
  return rc ? rc.valorCentavos : oc.conta.valorCentavos;
}

// As entradas que caem no mês (diferente das contas, as não recebidas não passam para o mês seguinte)
function entradasDoMes(mes) {
  return dados.entradas
    .map((e) => ocorrencia(e, mes))
    .filter(Boolean)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}

// Os números que comparam entradas e contas num mês
function balancoDoMes(mes) {
  const contas = itensDoMes(mes);
  const entradas = entradasDoMes(mes);
  const totalContas = contas.reduce((s, oc) => s + valorDe(oc), 0);
  const pago = contas.filter((oc) => statusDe(oc) === "paga").reduce((s, oc) => s + valorDe(oc), 0);
  const totalEntradas = entradas.reduce((s, oc) => s + valorEntrada(oc), 0);
  const recebido = entradas.filter((oc) => recebimentoDe(oc)).reduce((s, oc) => s + valorEntrada(oc), 0);
  return { contas, entradas, totalContas, pago, totalEntradas, recebido, sobra: totalEntradas - totalContas };
}

// ---------------------------------------------------------------------
// Ações (servem para contas e entradas)
// ---------------------------------------------------------------------
function marcar(oc, tipo) {
  const mapa = STATUS_MAPA[tipo];
  const chave = chavePagamento(oc);
  const registro = { pagoEm: hojeISO(), valorCentavos: oc.conta.valorCentavos };
  const quem = window.Nuvem && window.Nuvem.nome();
  if (quem) registro.pagoPor = quem;
  dados[mapa][chave] = registro;
  salvar([[mapa, chave]]);
  desenhar();
  mostrarAviso(`${tipo === "conta" ? "Paga" : "Recebida"}: ${oc.conta.descricao}`, () => {
    delete dados[mapa][chave];
    salvar([[mapa, chave]]);
    desenhar();
  });
}

function desmarcar(oc, tipo) {
  const mapa = STATUS_MAPA[tipo];
  const chave = chavePagamento(oc);
  const anterior = dados[mapa][chave];
  delete dados[mapa][chave];
  salvar([[mapa, chave]]);
  desenhar();
  mostrarAviso(`Voltou para não ${tipo === "conta" ? "paga" : "recebida"}: ${oc.conta.descricao}`, () => {
    dados[mapa][chave] = anterior;
    salvar([[mapa, chave]]);
    desenhar();
  });
}

const marcarComoPaga = (oc) => marcar(oc, "conta");
const desmarcarPagamento = (oc) => desmarcar(oc, "conta");

function excluir(tipo, id) {
  const lista = dados[LISTA[tipo]];
  const mapa = STATUS_MAPA[tipo];
  const posicao = lista.findIndex((c) => c.id === id);
  if (posicao === -1) return;
  const [removida] = lista.splice(posicao, 1);
  const removidos = {};
  for (const chave of Object.keys(dados[mapa])) {
    if (chave.startsWith(`${id}|`)) {
      removidos[chave] = dados[mapa][chave];
      delete dados[mapa][chave];
    }
  }
  const alteracoes = [[LISTA[tipo], id], ...Object.keys(removidos).map((k) => [mapa, k])];
  salvar(alteracoes);
  desenhar();
  mostrarAviso(`Excluída: ${removida.descricao}`, () => {
    lista.splice(posicao, 0, removida);
    Object.assign(dados[mapa], removidos);
    salvar(alteracoes);
    desenhar();
  });
}

// ---------------------------------------------------------------------
// Desenhar
// ---------------------------------------------------------------------
const $ = (seletor) => document.querySelector(seletor);

function criar(tag, classe, texto) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

function desenhar() {
  $("#tela-resumo").hidden = telaAtual !== "resumo";
  $("#tela-carteira").hidden = telaAtual !== "carteira";
  $("#tela-contas").hidden = telaAtual !== "contas";
  document.querySelectorAll(".nav-item").forEach((b) => {
    const ativo = b.dataset.tela === telaAtual;
    b.classList.toggle("ativo", ativo);
    b.setAttribute("aria-current", ativo ? "page" : "false");
  });
  if (telaAtual === "resumo") desenharResumo();
  else if (telaAtual === "carteira") desenharCarteira();
  else desenharContas();
}

// ----- Aba Resumo -----
const STATUS = {
  atrasada: { titulo: "Atrasadas", rotulo: "Atrasada", simbolo: "!" },
  hoje: { titulo: "Vence hoje", rotulo: "Vence hoje", simbolo: "●" },
  avencer: { titulo: "A vencer", rotulo: "A vencer", simbolo: "◷" },
  paga: { titulo: "Pagas", rotulo: "Paga", simbolo: "✓" },
};

function desenharResumo() {
  $("#mes-titulo").textContent = nomeDoMes(mesVisto);
  const itens = itensDoMes(mesVisto);

  const total = itens.reduce((s, oc) => s + valorDe(oc), 0);
  const pago = itens.filter((oc) => statusDe(oc) === "paga").reduce((s, oc) => s + valorDe(oc), 0);
  const porcentagem = total ? Math.round((pago / total) * 100) : 0;

  $("#falta").textContent = emReais(total - pago);
  $("#barra-pago").style.width = `${porcentagem}%`;
  document.querySelector(".barra").setAttribute("aria-valuenow", porcentagem);
  $("#barra-texto").textContent = total
    ? `${emReais(pago)} pagos de ${emReais(total)} (${porcentagem}%)`
    : "Nenhuma conta neste mês";

  // Comparação rápida com a Carteira (só aparece se tiver entradas cadastradas)
  const linhaEntradas = $("#resumo-entradas");
  const balanco = balancoDoMes(mesVisto);
  linhaEntradas.hidden = !dados.entradas.length;
  linhaEntradas.textContent = balanco.sobra >= 0
    ? `Entradas ${emReais(balanco.totalEntradas)} · sobra ${emReais(balanco.sobra)}`
    : `Entradas ${emReais(balanco.totalEntradas)} · faltam ${emReais(-balanco.sobra)}`;

  // Contadores coloridos
  const contadores = $("#contadores");
  contadores.replaceChildren();
  for (const chave of ["atrasada", "hoje", "avencer", "paga"]) {
    const qtd = itens.filter((oc) => statusDe(oc) === chave).length;
    if (!qtd && chave === "hoje") continue;
    const chip = criar("div", `contador ${chave}${qtd ? "" : " zero"}`);
    chip.append(criar("strong", "", String(qtd)), criar("span", "", STATUS[chave].titulo));
    contadores.append(chip);
  }

  // Lista agrupada por status
  const lista = $("#lista-resumo");
  lista.replaceChildren();

  if (!dados.contas.length) {
    const div = vazio("Nenhuma conta cadastrada", "Cadastre suas contas na aba Contas. Elas aparecem aqui todo mês.");
    const botao = criar("button", "primario", "Cadastrar primeira conta");
    botao.addEventListener("click", () => { telaAtual = "contas"; desenhar(); abrirFormulario(); });
    div.append(botao);
    lista.append(div);
    return;
  }
  if (!itens.length) {
    lista.append(vazio("Nada para pagar neste mês", "Use as setas lá em cima para ver outros meses."));
    return;
  }

  for (const chave of ["atrasada", "hoje", "avencer", "paga"]) {
    const doGrupo = itens.filter((oc) => statusDe(oc) === chave);
    if (!doGrupo.length) continue;
    lista.append(criar("h2", `grupo ${chave}`, STATUS[chave].titulo));
    doGrupo.forEach((oc) => lista.append(cartaoResumo(oc)));
  }
}

function cartaoResumo(oc) {
  const status = statusDe(oc);
  const el = criar("article", `cartao ${status}`);

  const info = criar("div", "cartao-info");
  const desc = criar("div", "cartao-desc", oc.conta.descricao);
  if (oc.parcela) desc.append(criar("span", "tag", `${oc.parcela.numero}/${oc.parcela.total}`));
  if (oc.anterior) desc.append(criar("span", "tag", `de ${NOMES_MESES[Number(oc.mes.slice(5, 7)) - 1].toLowerCase()}`));

  const meta = criar("div", "cartao-meta");
  const partes = [];
  if (oc.conta.credor) partes.push(oc.conta.credor);
  partes.push(textoQuando(oc, status));
  meta.textContent = partes.join(" · ");

  const linha = criar("div", "cartao-linha");
  linha.append(criar("span", "cartao-valor", emReais(valorDe(oc))), criar("span", `pill ${status}`, STATUS[status].rotulo));

  info.append(desc, meta, linha);

  const botao = criar("button", status === "paga" ? "btn-check marcado" : "btn-check");
  botao.textContent = "✓";
  botao.setAttribute("aria-label", status === "paga" ? `Desmarcar pagamento de ${oc.conta.descricao}` : `Marcar ${oc.conta.descricao} como paga`);
  botao.addEventListener("click", () => (status === "paga" ? desmarcarPagamento(oc) : marcarComoPaga(oc)));

  el.append(info, botao);
  return el;
}

function textoQuando(oc, status) {
  if (status === "paga") {
    const pg = pagamentoDe(oc);
    return `paga em ${dataCurta(pg.pagoEm)}${pg.pagoPor ? ` por ${pg.pagoPor}` : ""}`;
  }
  const dias = diasAte(oc.vencimento);
  const data = dataCurta(oc.vencimento);
  if (dias < 0) return `venceu ${data} (há ${-dias} dia${dias < -1 ? "s" : ""})`;
  if (dias === 0) return "vence hoje";
  if (dias === 1) return `vence amanhã (${data})`;
  if (dias <= 7) return `vence ${data} (em ${dias} dias)`;
  return `vence ${data}`;
}

// ----- Aba Carteira -----
const STATUS_ENTRADA = {
  atrasada: { titulo: "Ainda não recebidas", rotulo: "Não recebida" },
  hoje: { titulo: "Cai hoje", rotulo: "Cai hoje" },
  avencer: { titulo: "A receber", rotulo: "A receber" },
  paga: { titulo: "Recebidas", rotulo: "Recebida" },
};

function desenharCarteira() {
  $("#cart-titulo").textContent = nomeDoMes(mesVisto);
  const b = balancoDoMes(mesVisto);

  // Topo: quanto sobra (ou falta) e quanto das entradas vai para as contas
  const sobrando = b.sobra >= 0;
  $("#sobra-rotulo").textContent = sobrando ? "Sobra no mês" : "Falta no mês";
  $("#sobra").textContent = emReais(Math.abs(b.sobra));
  $("#sobra").classList.toggle("negativo", !sobrando);

  const usado = b.totalEntradas ? Math.round((b.totalContas / b.totalEntradas) * 100) : 0;
  const barra = $("#barra-gasto");
  barra.style.width = `${Math.min(usado, 100)}%`;
  barra.classList.toggle("estourou", usado > 100);
  barra.parentElement.setAttribute("aria-valuenow", Math.min(usado, 100));
  $("#gasto-texto").textContent = !b.totalEntradas
    ? "Cadastre suas entradas para comparar com as contas"
    : usado > 100
      ? `As contas passam ${usado - 100}% das entradas`
      : `As contas usam ${usado}% das entradas`;

  // Quadros
  $("#q-entradas").textContent = emReais(b.totalEntradas);
  $("#q-recebido").textContent = `${emReais(b.recebido)} já recebido`;
  $("#q-contas").textContent = emReais(b.totalContas);
  $("#q-pago").textContent = `${emReais(b.pago)} já pago`;
  const emMaos = b.recebido - b.pago;
  $("#q-maos").textContent = emReais(emMaos);
  $("#q-maos").classList.toggle("negativo", emMaos < 0);
  $("#quadro-maos").hidden = mesVisto !== mesDeHoje();

  // Lista de entradas do mês
  const lista = $("#lista-carteira");
  lista.replaceChildren();

  if (!dados.entradas.length) {
    lista.append(vazio("Nenhuma entrada cadastrada",
      "Toque no + para cadastrar o que você recebe ou tem. Ex.: Salário (todo mês), Saldo na conta (uma vez só)."));
    return;
  }
  if (!b.entradas.length) {
    lista.append(vazio("Nenhuma entrada neste mês", "Use as setas lá em cima para ver outros meses."));
  }

  for (const chave of ["atrasada", "hoje", "avencer", "paga"]) {
    const doGrupo = b.entradas.filter((oc) => statusEntrada(oc) === chave);
    if (!doGrupo.length) continue;
    lista.append(criar("h2", `grupo ${chave}`, STATUS_ENTRADA[chave].titulo));
    doGrupo.forEach((oc) => lista.append(cartaoEntrada(oc)));
  }

  // Todas as entradas cadastradas, para editar
  lista.append(criar("h2", "grupo", "Entradas cadastradas"));
  const ordenadas = [...dados.entradas].sort((x, y) =>
    (x.tipo === y.tipo ? 0 : x.tipo === "mensal" ? -1 : 1) || (x.dia || 0) - (y.dia || 0) || (x.vencimento || "").localeCompare(y.vencimento || ""));
  ordenadas.forEach((e) => lista.append(cartaoConta(e, false, "entrada")));
}

function cartaoEntrada(oc) {
  const status = statusEntrada(oc);
  const el = criar("article", `cartao ${status}`);

  const info = criar("div", "cartao-info");
  const desc = criar("div", "cartao-desc", oc.conta.descricao);
  if (oc.parcela) desc.append(criar("span", "tag", `${oc.parcela.numero}/${oc.parcela.total}`));

  const partes = [];
  if (oc.conta.credor) partes.push(oc.conta.credor);
  const rc = recebimentoDe(oc);
  if (rc) {
    partes.push(`recebida em ${dataCurta(rc.pagoEm)}${rc.pagoPor ? ` por ${rc.pagoPor}` : ""}`);
  } else {
    const dias = diasAte(oc.vencimento);
    const data = dataCurta(oc.vencimento);
    if (dias < 0) partes.push(`era para cair ${data}`);
    else if (dias === 0) partes.push("cai hoje");
    else if (dias === 1) partes.push(`cai amanhã (${data})`);
    else partes.push(`cai ${data}`);
  }
  const meta = criar("div", "cartao-meta", partes.join(" · "));

  const linha = criar("div", "cartao-linha");
  linha.append(criar("span", "cartao-valor valor-entrada", `+ ${emReais(valorEntrada(oc))}`), criar("span", `pill ${status}`, STATUS_ENTRADA[status].rotulo));
  info.append(desc, meta, linha);

  const botao = criar("button", rc ? "btn-check marcado" : "btn-check");
  botao.textContent = "✓";
  botao.setAttribute("aria-label", rc ? `Desmarcar recebimento de ${oc.conta.descricao}` : `Marcar ${oc.conta.descricao} como recebida`);
  botao.addEventListener("click", () => (rc ? desmarcar(oc, "entrada") : marcar(oc, "entrada")));

  el.append(info, botao);
  return el;
}

// ----- Aba Contas -----
function desenharContas() {
  const lista = $("#lista-contas");
  lista.replaceChildren();

  if (!dados.contas.length) {
    lista.append(vazio("Nenhuma conta ainda", "Toque no + para cadastrar. Ex.: cartão, luz, aluguel, empréstimo."));
    return;
  }

  const hoje = mesDeHoje();
  const ativa = (c) => (c.tipo === "unica" ? c.vencimento.slice(0, 7) >= hoje || !dados.pagamentos[`${c.id}|${c.vencimento.slice(0, 7)}`]
    : !ultimoMesDaConta(c) || ultimoMesDaConta(c) >= hoje);

  const mensais = dados.contas.filter((c) => c.tipo === "mensal" && ativa(c)).sort((a, b) => a.dia - b.dia);
  const unicas = dados.contas.filter((c) => c.tipo === "unica" && ativa(c)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const encerradas = dados.contas.filter((c) => !ativa(c));

  const totalMensal = mensais.reduce((s, c) => s + c.valorCentavos, 0);
  if (mensais.length) {
    lista.append(criar("h2", "grupo", `Todo mês · ${emReais(totalMensal)}`));
    mensais.forEach((c) => lista.append(cartaoConta(c)));
  }
  if (unicas.length) {
    lista.append(criar("h2", "grupo", "Uma vez só"));
    unicas.forEach((c) => lista.append(cartaoConta(c)));
  }
  if (encerradas.length) {
    lista.append(criar("h2", "grupo", "Encerradas"));
    encerradas.forEach((c) => lista.append(cartaoConta(c, true)));
  }
}

function cartaoConta(conta, encerrada = false, tipoRegistro = "conta") {
  const el = criar("button", `cartao cartao-conta${encerrada ? " encerrada" : ""}`);
  el.setAttribute("aria-label", `Editar ${conta.descricao}`);

  const info = criar("div", "cartao-info");
  info.append(criar("div", "cartao-desc", conta.descricao));

  const partes = [];
  if (conta.credor) partes.push(conta.credor);
  if (conta.tipo === "mensal") {
    partes.push(`dia ${conta.dia}`);
    if (conta.parcelas) {
      const atual = Math.min(Math.max(mesesEntre(conta.inicio, mesDeHoje()) + 1, 0), conta.parcelas);
      partes.push(encerrada ? `${conta.parcelas} parcelas · quitada` : `parcela ${atual} de ${conta.parcelas} · até ${mesCurto(ultimoMesDaConta(conta))}`);
    }
  } else {
    partes.push(`${tipoRegistro === "conta" ? "vence" : "em"} ${dataCurta(conta.vencimento)}`);
  }
  info.append(criar("div", "cartao-meta", partes.join(" · ")));

  const valor = tipoRegistro === "conta" ? emReais(conta.valorCentavos) : `+ ${emReais(conta.valorCentavos)}`;
  el.append(info, criar("span", `cartao-valor${tipoRegistro === "entrada" ? " valor-entrada" : ""}`, valor), criar("span", "seta", "›"));
  el.addEventListener("click", () => abrirFormulario(conta, tipoRegistro));
  return el;
}

function vazio(titulo, texto) {
  const div = criar("div", "vazio");
  div.append(criar("strong", "", titulo), criar("p", "", texto));
  return div;
}

// ---------------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------------
const dlgForm = $("#dlg-form");
const form = $("#form");

function tipoEscolhido() {
  return form.querySelector('input[name="tipo"]:checked').value;
}

function mostrarCamposDoTipo() {
  const mensal = tipoEscolhido() === "mensal";
  $("#campos-mensal").hidden = !mensal;
  $("#campos-unica").hidden = mensal;
}

form.querySelectorAll('input[name="tipo"]').forEach((r) => r.addEventListener("change", mostrarCamposDoTipo));

// O mesmo formulário serve para conta e entrada; só mudam os textos
const TEXTOS_FORM = {
  conta: {
    nova: "Nova conta", editar: "Editar conta", descricao: "O que é", credor: "Para quem",
    phDescricao: "Ex.: Cartão Nubank, aluguel", phCredor: "Ex.: Banco, João",
    dia: "Vence todo dia", vencimento: "Vence em", parcelas: "Parcelas",
    dicaParcelas: "(deixe vazio se não tem fim, ex.: luz, aluguel)",
    dicaInicio: "Se começou antes deste mês, os meses que já passaram contam como pagos.",
  },
  entrada: {
    nova: "Nova entrada", editar: "Editar entrada", descricao: "O que é", credor: "De onde vem",
    phDescricao: "Ex.: Salário, saldo na conta, freela", phCredor: "Ex.: Empresa, cliente",
    dia: "Cai todo dia", vencimento: "Data", parcelas: "Quantos meses",
    dicaParcelas: "(deixe vazio se não tem fim, ex.: salário)",
    dicaInicio: "Se começou antes deste mês, os meses que já passaram contam como recebidos.",
  },
};

function abrirFormulario(conta = null, tipoRegistro = "conta") {
  editandoId = conta ? conta.id : null;
  editandoTipo = tipoRegistro;
  const t = TEXTOS_FORM[tipoRegistro];
  form.reset();
  $("#form-erro").textContent = "";
  $("#form-titulo").textContent = conta ? t.editar : t.nova;
  $("#rot-descricao").textContent = t.descricao;
  $("#rot-credor").textContent = t.credor;
  form.descricao.placeholder = t.phDescricao;
  form.credor.placeholder = t.phCredor;
  $("#rot-dia").textContent = t.dia;
  $("#rot-vencimento").textContent = t.vencimento;
  $("#rot-parcelas").textContent = t.parcelas;
  $("#dica-parcelas").textContent = t.dicaParcelas;
  $("#dica-inicio").textContent = t.dicaInicio;
  $("#btn-excluir").hidden = !conta;
  form.inicio.value = mesDeHoje();

  if (conta) {
    form.descricao.value = conta.descricao;
    form.credor.value = conta.credor || "";
    form.valor.value = (conta.valorCentavos / 100).toFixed(2).replace(".", ",");
    form.querySelector(`input[name="tipo"][value="${conta.tipo}"]`).checked = true;
    if (conta.tipo === "mensal") {
      form.dia.value = conta.dia;
      form.inicio.value = conta.inicio;
      form.parcelas.value = conta.parcelas || "";
    } else {
      form.vencimento.value = conta.vencimento;
    }
  }
  mostrarCamposDoTipo();
  dlgForm.showModal();
  if (!conta) form.descricao.focus();
}

form.addEventListener("submit", (evento) => {
  evento.preventDefault();
  const descricao = form.descricao.value.trim();
  const valorCentavos = lerValor(form.valor.value);
  const tipo = tipoEscolhido();

  if (!descricao) return mostrarErro(editandoTipo === "conta" ? "Escreva o que é a conta." : "Escreva o que é a entrada.", form.descricao);
  if (valorCentavos === null) return mostrarErro("Digite um valor maior que zero, ex.: 150,90", form.valor);

  const conta = { descricao, credor: form.credor.value.trim(), valorCentavos, tipo };

  if (tipo === "mensal") {
    const dia = Number(form.dia.value);
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) return mostrarErro("Escolha o dia do mês (1 a 31).", form.dia);
    if (!/^\d{4}-\d{2}$/.test(form.inicio.value)) return mostrarErro("Escolha o mês em que começa.", form.inicio);
    const parcelas = form.parcelas.value ? Number(form.parcelas.value) : null;
    if (parcelas !== null && (!Number.isInteger(parcelas) || parcelas < 1)) return mostrarErro("Parcelas precisa ser um número inteiro, ex.: 10", form.parcelas);
    Object.assign(conta, { dia, inicio: form.inicio.value, parcelas, vencimento: undefined });
  } else {
    if (!form.vencimento.value) return mostrarErro(editandoTipo === "conta" ? "Escolha a data de vencimento." : "Escolha a data.", form.vencimento);
    Object.assign(conta, { vencimento: form.vencimento.value, dia: undefined, inicio: undefined, parcelas: undefined });
  }

  const lista = LISTA[editandoTipo];   // "contas" ou "entradas"
  const mapa = STATUS_MAPA[editandoTipo]; // "pagamentos" ou "recebimentos"
  const alteracoes = [];
  if (editandoId) {
    const existente = dados[lista].find((c) => c.id === editandoId);
    Object.assign(existente, conta);
    for (const k of Object.keys(existente)) if (existente[k] === undefined) delete existente[k];
    alteracoes.push([lista, existente.id]);
  } else {
    for (const k of Object.keys(conta)) if (conta[k] === undefined) delete conta[k];
    const nova = { id: novoId(), ...conta, criadaEm: new Date().toISOString() };
    dados[lista].push(nova);
    alteracoes.push([lista, nova.id]);
    // Começou antes deste mês (ex.: parcela 3 de 10): os meses que já passaram contam como pagos/recebidos
    if (nova.tipo === "mensal") {
      for (let m = nova.inicio; m < mesDeHoje(); m = somarMeses(m, 1)) {
        const oc = ocorrencia(nova, m);
        if (!oc) continue;
        dados[mapa][chavePagamento(oc)] = { pagoEm: oc.vencimento, valorCentavos: nova.valorCentavos };
        alteracoes.push([mapa, chavePagamento(oc)]);
      }
    }
  }
  salvar(alteracoes);
  dlgForm.close();
  desenhar();
  const nome = editandoTipo === "conta" ? "Conta" : "Entrada";
  mostrarAviso(editandoId ? `${nome} atualizada` : `${nome} cadastrada`, null);
});

function mostrarErro(texto, campo) {
  $("#form-erro").textContent = texto;
  campo.focus();
}

$("#btn-nova").addEventListener("click", () => abrirFormulario(null, "conta"));
$("#btn-nova-entrada").addEventListener("click", () => abrirFormulario(null, "entrada"));
$("#btn-cancelar").addEventListener("click", () => dlgForm.close());
$("#btn-excluir").addEventListener("click", () => {
  const item = dados[LISTA[editandoTipo]].find((c) => c.id === editandoId);
  const historico = editandoTipo === "conta" ? "pagamentos" : "recebimentos";
  if (!item || !confirm(`Excluir "${item.descricao}"? O histórico de ${historico} também some.`)) return;
  dlgForm.close();
  excluir(editandoTipo, item.id);
});

// Fechar a folha tocando fora dela
for (const dlg of document.querySelectorAll("dialog")) {
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
  });
}

// ---------------------------------------------------------------------
// Navegação: abas e meses
// ---------------------------------------------------------------------
document.querySelectorAll(".nav-item").forEach((botao) =>
  botao.addEventListener("click", () => {
    telaAtual = botao.dataset.tela;
    if (telaAtual !== "contas") mesVisto = mesDeHoje();
    desenhar();
    window.scrollTo(0, 0);
  })
);

$("#mes-anterior").addEventListener("click", () => { mesVisto = somarMeses(mesVisto, -1); desenhar(); });
$("#mes-proximo").addEventListener("click", () => { mesVisto = somarMeses(mesVisto, 1); desenhar(); });
$("#cart-anterior").addEventListener("click", () => { mesVisto = somarMeses(mesVisto, -1); desenhar(); });
$("#cart-proximo").addEventListener("click", () => { mesVisto = somarMeses(mesVisto, 1); desenhar(); });

// ---------------------------------------------------------------------
// Aviso com "Desfazer"
// ---------------------------------------------------------------------
function mostrarAviso(texto, acaoDesfazer) {
  desfazer = acaoDesfazer;
  $("#toast-texto").textContent = texto;
  $("#toast-desfazer").hidden = !acaoDesfazer;
  $("#toast").hidden = false;
  clearTimeout(timerToast);
  timerToast = setTimeout(esconderAviso, 5000);
}

function esconderAviso() {
  $("#toast").hidden = true;
  desfazer = null;
}

$("#toast-desfazer").addEventListener("click", () => {
  if (desfazer) desfazer();
  esconderAviso();
});

// ---------------------------------------------------------------------
// Menu: cópia de segurança
// ---------------------------------------------------------------------
const dlgMenu = $("#dlg-menu");
$("#btn-menu").addEventListener("click", () => dlgMenu.showModal());
$("#btn-fechar-menu").addEventListener("click", () => dlgMenu.close());

$("#btn-exportar").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `dividas-${hojeISO()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  dlgMenu.close();
});

$("#btn-importar").addEventListener("click", () => $("#arquivo").click());

$("#arquivo").addEventListener("change", async (evento) => {
  const arquivo = evento.target.files[0];
  evento.target.value = "";
  if (!arquivo) return;
  try {
    let lido = JSON.parse(await arquivo.text());
    if (Array.isArray(lido)) lido = converterVersaoAntiga(lido); // cópia da versão 1
    const valido = lido && Array.isArray(lido.contas) && typeof lido.pagamentos === "object" &&
      lido.contas.every((c) => c && c.id && c.descricao && Number.isFinite(c.valorCentavos));
    if (!valido) throw new Error("formato");
    lido = completar(lido);
    if (!confirm(`Substituir os dados atuais por ${lido.contas.length} conta(s) e ${lido.entradas.length} entrada(s) da cópia?`)) return;
    dados = lido;
    salvar("tudo");
    dlgMenu.close();
    desenhar();
    mostrarAviso("Cópia restaurada", null);
  } catch {
    alert("Esse arquivo não parece ser uma cópia do Minhas Dívidas.");
  }
});

// ---------------------------------------------------------------------
// Compartilhar (a parte da nuvem fica em nuvem.js)
// ---------------------------------------------------------------------
const dlgConvite = $("#dlg-convite");

// O que o nuvem.js pode chamar daqui
window.App = {
  dados: () => dados,
  // Chegou atualização da nuvem (deste ou de outro celular)
  receber(novos) {
    dados = completar(novos);
    localStorage.setItem(CHAVE, JSON.stringify(dados));
    desenhar();
  },
  aviso: (texto) => mostrarAviso(texto, null),
  estadoNuvem(estado) {
    let status = "Só neste celular";
    if (estado.logado && estado.sincronizando) {
      status = estado.pessoas > 1
        ? `☁ Compartilhado · ${estado.pessoas} pessoas · ${estado.email}`
        : `☁ Salvo na nuvem · ${estado.email}`;
    } else if (estado.logado) {
      status = `Conectado como ${estado.email}`;
    }
    $("#nuvem-status").textContent = status;
    $("#btn-compartilhar").textContent = estado.pessoas > 1 ? "Convidar mais alguém" : "Compartilhar com outra pessoa";
    $("#btn-entrar").hidden = estado.logado;
    $("#btn-sair").hidden = !estado.logado;
    $("#nota-dados").textContent = estado.sincronizando
      ? "As contas ficam salvas na nuvem e aparecem em todos os celulares de quem compartilha."
      : "Os dados ficam só neste aparelho. Faça uma cópia de vez em quando, e antes de trocar de celular.";

    const linha = $("#contas-nuvem");
    linha.hidden = !estado.sincronizando;
    linha.textContent = estado.pessoas > 1 ? `☁ Compartilhado entre ${estado.pessoas} pessoas` : "☁ Salvo na nuvem";

    $("#aviso-convite").hidden = estado.logado || !window.Nuvem.convitePendente();
  },
  mostrarConvite(link, mensagem) {
    $("#convite-link").value = link;
    $("#btn-whatsapp").href = `https://wa.me/?text=${encodeURIComponent(mensagem)}`;
    dlgMenu.close();
    dlgConvite.showModal();
  },
};

$("#btn-compartilhar").addEventListener("click", () => window.Nuvem && window.Nuvem.compartilhar());
$("#btn-entrar").addEventListener("click", () => window.Nuvem && window.Nuvem.entrar());
$("#btn-aceitar-convite").addEventListener("click", () => window.Nuvem && window.Nuvem.entrar());
$("#btn-sair").addEventListener("click", () => { dlgMenu.close(); window.Nuvem && window.Nuvem.sair(); });
$("#btn-fechar-convite").addEventListener("click", () => dlgConvite.close());
$("#btn-copiar").addEventListener("click", async () => {
  const campo = $("#convite-link");
  try {
    await navigator.clipboard.writeText(campo.value);
  } catch {
    campo.select();
    document.execCommand("copy");
  }
  mostrarAviso("Link copiado", null);
});

// ---------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------
desenhar();

// Atualiza os status quando o app volta a ficar visível (ex.: virou o dia)
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) desenhar();
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js");
}
