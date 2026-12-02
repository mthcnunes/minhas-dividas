// =====================================================================
// Nuvem: guarda as contas no Firebase para duas (ou mais) pessoas
// verem e editarem a mesma coisa, cada uma no seu celular.
//
// Sem login, o app continua funcionando só no aparelho (como antes).
// Com login, as contas ficam numa "casa" no banco (Firestore):
//   casas/{id}      → { membros: [uid...], contas: {id: conta}, pagamentos: {chave: pagamento} }
//   usuarios/{uid}  → { casaId }           (em qual casa a pessoa está)
//   convites/{cod}  → { casaId, criadoPor, expiraEm }
// =====================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, setDoc, updateDoc, onSnapshot, arrayUnion, deleteField, FieldPath, Timestamp,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyAAfgEOn1Xg277JFv4IjSV6zgz1CpMy_-Q",
  // Endereço que o Google aceita para o login (é o que vem configurado no projeto)
  authDomain: "minhas-dividas-7k2q.firebaseapp.com",
  projectId: "minhas-dividas-7k2q",
  storageBucket: "minhas-dividas-7k2q.firebasestorage.app",
  messagingSenderId: "28404100526",
  appId: "1:28404100526:web:f0e908efe4e8b33268ac3f",
});

const auth = getAuth(app);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }), // funciona sem internet
});

const CHAVE_CONVITE = "dividas.convitePendente";
let usuario = null;
let casaRef = null;
let membros = [];
let pararDeOuvir = null;

// ---------------------------------------------------------------------
// Conversão entre o formato do app (lista) e o do banco (mapa por id)
// ---------------------------------------------------------------------
const porId = (lista) => Object.fromEntries(lista.map((item) => [item.id, limpar(item)]));
const emLista = (mapa) => Object.values(mapa || {}).sort((a, b) => (a.criadaEm || "").localeCompare(b.criadaEm || ""));

function paraNuvem(dados) {
  return {
    contas: porId(dados.contas),
    pagamentos: dados.pagamentos,
    entradas: porId(dados.entradas || []),
    recebimentos: dados.recebimentos || {},
  };
}

function daNuvem(casa) {
  return {
    versao: 2,
    contas: emLista(casa.contas),
    pagamentos: casa.pagamentos || {},
    entradas: emLista(casa.entradas),
    recebimentos: casa.recebimentos || {},
  };
}

// O banco não aceita campos "undefined"
function limpar(objeto) {
  return Object.fromEntries(Object.entries(objeto).filter(([, v]) => v !== undefined));
}

// ---------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------
async function entrar() {
  const provedor = new GoogleAuthProvider();
  provedor.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provedor);
  } catch (erro) {
    // Alguns celulares bloqueiam a janelinha; aí abre o login na mesma tela
    if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/cancelled-popup-request"].includes(erro.code)) {
      await signInWithRedirect(auth, provedor);
    } else if (erro.code !== "auth/popup-closed-by-user") {
      throw erro;
    }
  }
}

async function sair() {
  if (!confirm("Sair da conta? As contas continuam salvas neste celular, mas param de sincronizar.")) return;
  await signOut(auth);
}

getRedirectResult(auth).catch((e) => avisarErro("Não foi possível entrar", e));

onAuthStateChanged(auth, async (u) => {
  usuario = u;
  if (pararDeOuvir) pararDeOuvir();
  pararDeOuvir = null;
  casaRef = null;
  membros = [];

  if (u) {
    try {
      const convite = localStorage.getItem(CHAVE_CONVITE);
      if (convite) await aceitarConvite(convite);
      const perfil = await getDoc(doc(db, "usuarios", u.uid));
      if (perfil.exists() && perfil.data().casaId) ouvirCasa(perfil.data().casaId);
    } catch (e) {
      avisarErro("Erro ao conectar", e);
    }
  }
  atualizarTela();
});

// ---------------------------------------------------------------------
// Casa compartilhada
// ---------------------------------------------------------------------
function ouvirCasa(casaId) {
  casaRef = doc(db, "casas", casaId);
  pararDeOuvir = onSnapshot(casaRef, (foto) => {
    if (!foto.exists()) return;
    membros = foto.data().membros || [];
    window.App.receber(daNuvem(foto.data()));
    atualizarTela();
  }, (e) => avisarErro("Erro ao sincronizar", e));
}

// Primeira vez: cria a casa com as contas que já estão neste celular
async function criarCasa() {
  const ref = doc(db, "casas", gerarCodigo(20));
  await setDoc(ref, { membros: [usuario.uid], criadaEm: Timestamp.now(), ...paraNuvem(window.App.dados()) });
  await setDoc(doc(db, "usuarios", usuario.uid), { casaId: ref.id });
  ouvirCasa(ref.id);
}

async function aceitarConvite(codigo) {
  const convite = await getDoc(doc(db, "convites", codigo));
  localStorage.removeItem(CHAVE_CONVITE);
  if (!convite.exists() || convite.data().expiraEm.toMillis() < Date.now()) {
    alert("Esse convite não vale mais. Peça um novo para quem te mandou.");
    return;
  }
  const casaId = convite.data().casaId;
  const temContasAqui = window.App.dados().contas.length > 0;
  if (temContasAqui && !confirm("Ao entrar, este celular passa a mostrar as contas compartilhadas no lugar das que estão aqui. Continuar?")) return;

  await updateDoc(doc(db, "casas", casaId), { membros: arrayUnion(usuario.uid), conviteUsado: codigo });
  await setDoc(doc(db, "usuarios", usuario.uid), { casaId });
  window.App.aviso("Pronto! Agora vocês veem as mesmas contas.");
}

async function compartilhar() {
  if (!usuario) await entrar();
  if (!usuario) return; // desistiu do login
  if (!casaRef) await criarCasa();

  const codigo = gerarCodigo(12);
  await setDoc(doc(db, "convites", codigo), {
    casaId: casaRef.id,
    criadoPor: usuario.uid,
    expiraEm: Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000), // vale 7 dias
  });

  const link = `${location.origin}${location.pathname}?convite=${codigo}`;
  const texto = "Te convidei para ver e marcar nossas contas no Minhas Dívidas:";
  if (navigator.share) {
    try {
      await navigator.share({ title: "Minhas Dívidas", text: texto, url: link });
      return;
    } catch (e) {
      if (e.name === "AbortError") return;
    }
  }
  window.App.mostrarConvite(link, `${texto} ${link}`);
}

// Envia para o banco só o que mudou (assim um não apaga a mudança do outro)
function enviar(alteracoes) {
  if (!casaRef) return;
  const dados = window.App.dados();
  let promessa;
  if (alteracoes === "tudo") {
    promessa = updateDoc(casaRef, paraNuvem(dados));
  } else {
    const args = [];
    for (const [campo, chave] of alteracoes) {
      // "contas"/"entradas" são listas (procura pelo id); "pagamentos"/"recebimentos" são mapas
      const parte = dados[campo];
      const valor = Array.isArray(parte) ? parte.find((c) => c.id === chave) : parte[chave];
      args.push(new FieldPath(campo, chave), valor ? limpar(valor) : deleteField());
    }
    if (!args.length) return;
    promessa = updateDoc(casaRef, ...args);
  }
  promessa.catch((e) => avisarErro("Não foi possível salvar na nuvem", e));
}

// ---------------------------------------------------------------------
// Ajudantes
// ---------------------------------------------------------------------
function gerarCodigo(tamanho) {
  const letras = "abcdefghijkmnpqrstuvwxyz23456789";
  const aleatorio = crypto.getRandomValues(new Uint8Array(tamanho));
  return Array.from(aleatorio, (n) => letras[n % letras.length]).join("");
}

function avisarErro(titulo, erro) {
  console.error(titulo, erro);
  window.App.aviso(`${titulo}. Tente de novo.`);
}

function primeiroNome() {
  return usuario?.displayName?.split(" ")[0] || usuario?.email?.split("@")[0] || "";
}

function atualizarTela() {
  window.App.estadoNuvem({
    logado: !!usuario,
    nome: primeiroNome(),
    email: usuario?.email || "",
    sincronizando: !!casaRef,
    pessoas: membros.length,
  });
}

// Chegou por um link de convite? Guarda o código até a pessoa entrar
const conviteNoLink = new URLSearchParams(location.search).get("convite");
if (conviteNoLink) {
  localStorage.setItem(CHAVE_CONVITE, conviteNoLink);
  history.replaceState(null, "", location.pathname);
}

window.Nuvem = {
  entrar: () => entrar().catch((e) => avisarErro("Não foi possível entrar", e)),
  sair,
  compartilhar: () => compartilhar().catch((e) => avisarErro("Não foi possível criar o convite", e)),
  enviar,
  nome: primeiroNome,
  convitePendente: () => !!localStorage.getItem(CHAVE_CONVITE),
};
atualizarTela();
